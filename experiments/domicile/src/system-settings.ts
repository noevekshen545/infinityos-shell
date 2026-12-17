import { h, icon, replace } from "./dom";
import type { I18n } from "./i18n";
import type { ExtensionDef, Settings, SettingsStore, WidgetInstance } from "./core";
import type { PromptOptions } from "./modal";
import { ShellApi } from "./shell-api";
import type { ShellApiResult } from "./shell-api";
import {
  CATALOG_BADGE_LABELS,
  CATALOG_GRADIENT_IDS,
  EXTENSION_CATALOG,
  WIDGET_CATALOG,
  catalogExtensionInstallId,
  catalogWidgetEnabled,
  catalogWidgetInstalled,
  createBlankShellExtension,
  installCatalogExtension,
  installCatalogWidget,
  readExtensionMeta,
  setCatalogWidgetEnabled,
  setExtensionEnabled,
  type ExtensionCatalogEntry,
  type WidgetCatalogEntry,
} from "./customization";
import {
  nmcliFields,
  parseWifiList,
  wifiIsConnected,
  wifiNeedsPassword,
} from "./network";
import {
  displayCapability,
  displayVideoConfig,
  keyRepeatConfig,
  LOCKDOWN_KEYS,
  lockdownConfig,
  spellcheckConfig,
  type LockdownKey,
} from "./domicile-settings";
import "./sidebars.css";
import "./ai-settings.css";
import "./programs-settings.css";
import "./sharing-settings.css";
import "./expansions.css";
import "./system-settings-redesign.css";

type Tab =
  | "system"
  | "display"
  | "sharing"
  | "network"
  | "bluetooth"
  | "sound"
  | "power"
  | "privacy"
  | "printers"
  | "drivers"
  | "users"
  | "input"
  | "language"
  | "ai"
  | "backends"
  | "updates"
  | "models"
  | "peripherals"
  | "programs"
  | "expansions";

type Options = {
  host: HTMLElement;
  i18n: I18n;
  /** The shell's settings store; without it the rail falls back to localStorage. */
  settings?: SettingsStore;
  run: (argv: string[]) => Promise<string>;
  displays: () => readonly {
    name: string;
    width: number;
    height: number;
    scale?: number;
    x: number;
    y: number;
    modeWidth?: number;
    modeHeight?: number;
    refreshMhz?: number;
    adaptiveSync?: "unsupported" | "off" | "on";
    hdr?: "unsupported" | "off" | "on";
    peakLuminance?: number;
    sdrWhite?: number;
    transform?: string;
  }[];
  apps?: () => readonly { id: string; name: string }[];
  setColorTemperature?: (kelvin: number) => void;
  setVolume?: (value: number) => void;
  toggleMute?: () => void;
  getLanguage?: () => string;
  setLanguage?: (language: "ru" | "en") => void;
  showKeyboard?: () => void;
  getLayoutIndicator?: () => boolean;
  setLayoutIndicator?: (value: boolean) => void;
  prompt?: (options: PromptOptions) => Promise<string | null>;
  notify?: (message: string) => void;
  confirm?: (options: {
    title: string;
    message: string;
    detail?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  onClose?: () => void;
};

const TABS: readonly { id: Tab; icon: string }[] = [
  { id: "system", icon: "monitor" },
  { id: "programs", icon: "apps" },
  { id: "expansions", icon: "grid" },
  { id: "display", icon: "monitor" },
  { id: "sharing", icon: "globe" },
  { id: "network", icon: "wifi" },
  { id: "bluetooth", icon: "bluetooth" },
  { id: "sound", icon: "volume" },
  { id: "power", icon: "power" },
  { id: "privacy", icon: "lock" },
  { id: "printers", icon: "layers" },
  { id: "drivers", icon: "settings" },
  { id: "peripherals", icon: "pointer" },
  { id: "input", icon: "keyboard" },
  { id: "language", icon: "globe" },
  { id: "ai", icon: "info" },
  { id: "backends", icon: "spark" },
  { id: "updates", icon: "download" },
  { id: "models", icon: "layers" },
  { id: "users", icon: "user" },
];

/** Per-tab subtitle shown under the page title in both languages. */
const TAB_SUBTITLES: Record<Tab, { ru: string; en: string }> = {
  system: {
    ru: "Сведения о системе, дата и время, приложения по умолчанию",
    en: "System information, date & time and default apps",
  },
  programs: {
    ru: "Предустановленные приложения и пакеты, которые можно удалить",
    en: "Preinstalled apps and packages you can remove",
  },
  expansions: {
    ru: "Горячая загрузка · WASM sandbox · собственные панели, виджеты и даже новый функционал.",
    en: "Hot reload · WASM sandbox · custom panels, widgets and even new features.",
  },
  display: {
    ru: "Дисплеи, масштаб, ночной свет и цветовые профили",
    en: "Displays, scaling, Night Light and colour profiles",
  },
  sharing: {
    ru: "Доступ к приложениям и файлам из локальной сети",
    en: "Share apps and files over your local network",
  },
  network: {
    ru: "Интерфейсы, Wi-Fi, IPv4, VPN и прокси",
    en: "Interfaces, Wi-Fi, IPv4, VPN and proxies",
  },
  bluetooth: {
    ru: "Адаптер и подключённые устройства",
    en: "Adapter and paired devices",
  },
  sound: {
    ru: "Громкость, устройства вывода и микрофоны",
    en: "Volume, output devices and microphones",
  },
  power: {
    ru: "Батарея, профиль питания, таймеры и крышка ноутбука",
    en: "Battery, power mode, timers and laptop lid",
  },
  privacy: {
    ru: "Ограничения приложений и защита браузера",
    en: "App lockdown and browser protection",
  },
  printers: {
    ru: "Принтеры и очередь заданий печати",
    en: "Printers and print queue",
  },
  drivers: {
    ru: "Оборудование, драйверы и прошивки",
    en: "Hardware, drivers and firmware",
  },
  peripherals: {
    ru: "USB, PCI, камеры, сканеры, геймпады и ИБП",
    en: "USB, PCI, cameras, scanners, gamepads and UPS",
  },
  input: {
    ru: "Клавиатура, курсор, мышь и тачпад",
    en: "Keyboard, cursor, mouse and touchpad",
  },
  language: {
    ru: "Язык интерфейса, локаль, время и орфография",
    en: "Interface language, locale, time and spelling",
  },
  ai: {
    ru: "Провайдер, llama.cpp, речь и база знаний",
    en: "Provider, llama.cpp, speech and knowledge base",
  },
  backends: {
    ru: "Установка AI-компонентов в один клик",
    en: "One-click installation of AI components",
  },
  updates: {
    ru: "Системные пакеты, компоненты и журнал обновлений",
    en: "System packages, components and update log",
  },
  models: {
    ru: "Локальные модели, речь и распознавание",
    en: "Local models, speech and recognition",
  },
  users: {
    ru: "Учётная запись и активные сеансы",
    en: "Account and active sessions",
  },
};

type ChipTone = "muted" | "ok" | "warn" | "danger" | "info" | "accent";

const SHARING_MODULES: readonly { id: string; ru: string; en: string }[] = [
  { id: "media", ru: "Медиа", en: "Media" },
  { id: "books", ru: "Книги", en: "Books" },
  { id: "notes", ru: "Заметки", en: "Notes" },
  { id: "calendar", ru: "Календарь", en: "Calendar" },
  { id: "zim", ru: "ZIM-библиотека", en: "ZIM library" },
  { id: "kb", ru: "База знаний", en: "Knowledge base" },
  { id: "docker", ru: "Docker", en: "Docker" },
  { id: "files", ru: "Файлы", en: "Files" },
  { id: "store", ru: "Магазин приложений", en: "App Store" },
  { id: "screenshots", ru: "Скриншоты", en: "Screenshots" },
  { id: "snapshots", ru: "Снимки системы", en: "Snapshots" },
  { id: "portproton", ru: "PortProton", en: "PortProton" },
];

const shellQuote = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

// Optional backend payloads shipped on the ISO.  The one-click installer uses
// them before falling back to the package manager, so Qdrant/Whisper work on
// a live ISO too (the live root is a writable overlay).
const BACKEND_DIR = "/usr/share/infinityos/backends";
const QDRANT_PACKAGE = `${BACKEND_DIR}/qdrant-bin-1.20.0-1-x86_64.pkg.tar.zst`;
const QDRANT_SHA = "37b09d4760f0d9e7f65d40ecc2b65767ca8728106032d620d03b3635ca5ba153";
const WHISPER_PACKAGES = [
  {
    path: `${BACKEND_DIR}/ggml-0.29.0-2-x86_64.pkg.tar.zst`,
    sha: "8ea6fc110848d65ebff7934a2b8a1f80a150cbee435367f55e04f2ef523d9318",
  },
  {
    path: `${BACKEND_DIR}/whisper-cpp-1.9.5-2-x86_64.pkg.tar.zst`,
    sha: "52f0fc761a913d89418eebee0784eaac73569207f31597ae910cab2489b069af",
  },
] as const;
const PIPER_VOICE = "ru_RU-ruslan-medium";
const PIPER_VOICE_ID = "piper-ru-ruslan-medium";
const WHISPER_MODEL = "whisper-base";
const PORTPROTON_PACKAGE = `${BACKEND_DIR}/portproton-1.7.5-1-x86_64.pkg.tar.zst`;
const PORTPROTON_SHA = "c12f71b63ce2df708c60ec719ad68d7121b1d2cc3610c1ac035bc48bfcc4c4d8";

const formatBytes = (value: number): string => {
  const ru =
    typeof document !== "undefined" &&
    document.documentElement.lang.toLowerCase().startsWith("ru");
  const units = ru ? ["Б", "КБ", "МБ", "ГБ", "ТБ"] : ["B", "KB", "MB", "GB", "TB"];
  if (!Number.isFinite(value) || value <= 0) return `0 ${units[0]}`;
  let index = 0;
  let amount = value;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 100 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
};

/** Mirrors core.ts storage keys for the collapse fallback when no store is injected. */
const SETTINGS_STORAGE_KEY = "infinityos.domicile.settings.v2";
const LEGACY_SETTINGS_STORAGE_KEY = "infinityos.domicile.settings.v1";

const base64Utf8 = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asRecord = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};

const asText = (value: unknown): string =>
  typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);

const asNumber = (value: unknown, fallback: number): number => {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const asBool = (value: unknown, fallback: boolean): boolean => {
  if (value === undefined || value === null) return fallback;
  if (value === false || value === 0) return false;
  if (typeof value === "string") {
    const normalised = value.trim().toLowerCase();
    if (["false", "0", "no", "off", ""].includes(normalised)) return false;
  }
  return true;
};

const prettyValue = (value: unknown): string => {
  if (value === undefined || value === null) return "—";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** Engine descriptor returned by `/api/settings/speech` availability. */
type SpeechEngineInfo = {
  id: string;
  label: string;
  kind: string;
  available: boolean;
  reason: string;
  binary: string;
  model: string;
};

const parseSpeechEngines = (value: unknown): SpeechEngineInfo[] => {
  if (!Array.isArray(value)) return [];
  const engines: SpeechEngineInfo[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = asText(item.id);
    if (id === "") continue;
    engines.push({
      id,
      label: asText(item.label) || id,
      kind: asText(item.kind),
      available: item.available === true,
      reason: asText(item.reason),
      binary: asText(item.binary),
      model: asText(item.model),
    });
  }
  return engines;
};

const parseModelPaths = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const paths: string[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const path = asText(item.path);
    if (path !== "") paths.push(path);
  }
  return paths;
};

type PciDevice = {
  slot: string;
  kind: string;
  name: string;
  vendor: string;
  device: string;
  driver: string;
};

const parsePciDevices = (text: string): PciDevice[] => {
  const devices: PciDevice[] = [];
  let current: PciDevice | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    if (!/^\s/.test(line)) {
      const match = line.match(/^([0-9a-f:.]+)\s+([^:]+):\s*(.*)$/i);
      if (match === null) continue;
      const ids = line.match(/\[([0-9a-f]{4}):([0-9a-f]{4})\]/i);
      current = {
        slot: match[1] ?? "",
        kind: (match[2] ?? "").replace(/\s*\[[0-9a-f]{4}\]\s*$/i, "").trim(),
        name: (match[3] ?? "").trim(),
        vendor: (ids?.[1] ?? "").toLowerCase(),
        device: (ids?.[2] ?? "").toLowerCase(),
        driver: "",
      };
      devices.push(current);
      continue;
    }
    if (current === null) continue;
    const driver = line.match(/Kernel driver in use:\s*(.+)/i);
    if (driver !== null) current.driver = (driver[1] ?? "").trim();
  }
  return devices;
};

const isGraphics = (device: PciDevice): boolean =>
  /VGA compatible controller|3D controller|Display controller/i.test(device.kind);

const isNetwork = (device: PciDevice): boolean =>
  /Network controller|Ethernet controller/i.test(device.kind);

const recommendedDriverPackages = (devices: PciDevice[], kernel: string, machine: string): string[] => {
  const packages = new Set<string>();
  const vm = /hyper-v|vmware|virtualbox|qemu|kvm|bochs|parallels|virtual|microsoft corporation/i.test(machine);
  for (const device of devices) {
    if (isGraphics(device) && !vm) {
      if (device.vendor === "10de") {
        const modern = /RTX|GTX 16|Turing|Ampere|Ada|Blackwell|Quadro RTX/i.test(device.name);
        if (modern) {
          packages.add("nvidia-open-dkms");
          packages.add("nvidia-utils");
          packages.add("lib32-nvidia-utils");
          packages.add(kernel.includes("zen") ? "linux-zen-headers" : "linux-headers");
        } else {
          // Older NVIDIA cards are no longer covered by the official open
          // modules; stay on Mesa/nouveau instead of installing a package
          // that cannot bind to the GPU.
          packages.add("mesa");
        }
      } else if (device.vendor === "1002") {
        packages.add("mesa");
        packages.add("vulkan-radeon");
        packages.add("lib32-mesa");
        packages.add("lib32-vulkan-radeon");
      } else if (device.vendor === "8086") {
        packages.add("mesa");
        packages.add("vulkan-intel");
      }
    }
    if (isNetwork(device) && device.driver === "") {
      packages.add("linux-firmware");
    }
  }
  return [...packages].sort();
};

export class SystemSettings {
  private readonly host: HTMLElement;
  private readonly i18n: I18n;
  private readonly settings: SettingsStore | undefined;
  private readonly run: (argv: string[]) => Promise<string>;
  private readonly displays: Options["displays"];
  private readonly apps: Options["apps"];
  private readonly setColorTemperature: ((kelvin: number) => void) | undefined;
  private readonly setVolume: ((value: number) => void) | undefined;
  private readonly toggleMute: (() => void) | undefined;
  private readonly getLanguage: (() => string) | undefined;
  private readonly setLanguage: ((language: "ru" | "en") => void) | undefined;
  private readonly showKeyboard: (() => void) | undefined;
  private readonly getLayoutIndicator: (() => boolean) | undefined;
  private readonly setLayoutIndicator: ((value: boolean) => void) | undefined;
  private readonly prompt: Options["prompt"];
  private readonly confirm: Options["confirm"];
  private readonly notify: ((message: string) => void) | undefined;
  private updateResult = "";
  private wifiScanAt = 0;
  private programItems: Record<string, unknown>[] = [];
  private programGroups: Record<string, unknown>[] = [];
  private programSelected = new Set<string>();
  private programQuery = "";
  private programJob: Record<string, unknown> = {};
  private programsTimer: number | undefined;
  private programsNotice = "";
  private readonly onClose: (() => void) | undefined;
  private element: HTMLElement | null = null;
  private tab: Tab = "system";
  private body: HTMLElement | null = null;
  private shellApiInstance: ShellApi | null = null;
  private fallbackExpansions: { extensions: ExtensionDef[]; widgets: WidgetInstance[] } = {
    extensions: [],
    widgets: [],
  };

  constructor(options: Options) {
    this.host = options.host;
    this.i18n = options.i18n;
    this.settings = options.settings;
    this.run = options.run;
    this.displays = options.displays;
    this.apps = options.apps;
    this.setColorTemperature = options.setColorTemperature;
    this.setVolume = options.setVolume;
    this.toggleMute = options.toggleMute;
    this.getLanguage = options.getLanguage;
    this.setLanguage = options.setLanguage;
    this.showKeyboard = options.showKeyboard;
    this.getLayoutIndicator = options.getLayoutIndicator;
    this.setLayoutIndicator = options.setLayoutIndicator;
    this.prompt = options.prompt;
    this.confirm = options.confirm;
    this.notify = options.notify;
    this.onClose = options.onClose;
  }

  get isOpen(): boolean {
    return this.element !== null;
  }

  open(tab?: Tab): void {
    this.host.querySelectorAll(".system-settings").forEach((element) => element.remove());
    this.element = null;
    this.tab = tab ?? this.tab;
    this.render();
  }

  close(): void {
    if (this.programsTimer !== undefined) {
      window.clearInterval(this.programsTimer);
      this.programsTimer = undefined;
    }
    this.host.querySelectorAll(".system-settings").forEach((element) => element.remove());
    this.element = null;
    this.body = null;
    this.onClose?.();
  }

  private t(key: string, values?: Record<string, string | number>): string {
    return this.i18n.t(`system.${key}`, values);
  }

  /** Inline bilingual copy for shell chrome that has no i18n key yet. */
  private bi(ru: string, en: string): string {
    return (this.getLanguage?.() ?? "ru") === "ru" ? ru : en;
  }

  private sidebarToggleLabel(collapsed: boolean): string {
    return collapsed
      ? this.bi("Развернуть панель", "Expand sidebar")
      : this.bi("Свернуть панель", "Collapse sidebar");
  }

  private navCollapsed(): boolean {
    if (this.settings !== undefined) return this.settings.get().settingsNavCollapsed;
    try {
      const raw =
        localStorage.getItem(SETTINGS_STORAGE_KEY) ??
        localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY);
      if (raw === null) return false;
      const parsed = JSON.parse(raw) as unknown;
      return (
        parsed !== null &&
        typeof parsed === "object" &&
        (parsed as Record<string, unknown>).settingsNavCollapsed === true
      );
    } catch {
      return false;
    }
  }

  private saveNavCollapsed(collapsed: boolean): void {
    if (this.settings !== undefined) {
      this.settings.set({ settingsNavCollapsed: collapsed });
      return;
    }
    try {
      const key =
        localStorage.getItem(SETTINGS_STORAGE_KEY) !== null
          ? SETTINGS_STORAGE_KEY
          : LEGACY_SETTINGS_STORAGE_KEY;
      const raw = localStorage.getItem(key);
      const parsed = raw === null ? {} : (JSON.parse(raw) as unknown);
      const base =
        parsed !== null && typeof parsed === "object"
          ? (parsed as Record<string, unknown>)
          : {};
      localStorage.setItem(key, JSON.stringify({ ...base, settingsNavCollapsed: collapsed }));
    } catch {
      // Storage is optional; the rail still collapses for this session.
    }
  }

  private shellApi(): ShellApi {
    this.shellApiInstance ??= new ShellApi({ run: this.run });
    return this.shellApiInstance;
  }

  /** Domicile's `speechGlobal` setting, with the same localStorage fallback as the rail. */
  private speechGlobalEnabled(): boolean {
    if (this.settings !== undefined) return this.settings.get().speechGlobal;
    try {
      const raw =
        localStorage.getItem(SETTINGS_STORAGE_KEY) ??
        localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY);
      if (raw === null) return true;
      const parsed = JSON.parse(raw) as unknown;
      if (!isRecord(parsed)) return true;
      return parsed.speechGlobal !== false;
    } catch {
      return true;
    }
  }

  private setSpeechGlobalEnabled(enabled: boolean): void {
    if (this.settings !== undefined) {
      this.settings.set({ speechGlobal: enabled });
      return;
    }
    try {
      const key =
        localStorage.getItem(SETTINGS_STORAGE_KEY) !== null
          ? SETTINGS_STORAGE_KEY
          : LEGACY_SETTINGS_STORAGE_KEY;
      const raw = localStorage.getItem(key);
      const parsed = raw === null ? {} : (JSON.parse(raw) as unknown);
      const base = isRecord(parsed) ? parsed : {};
      localStorage.setItem(key, JSON.stringify({ ...base, speechGlobal: enabled }));
    } catch {
      // Without storage the checkbox still reflects the session state.
    }
  }

  /** Collapse or expand the tab rail without rebuilding the settings page. */
  private toggleSidebar(): void {
    const sidebar = this.element?.querySelector<HTMLElement>(".custom-sidebar");
    if (sidebar === null || sidebar === undefined) return;
    const collapsed = !sidebar.classList.contains("sidebar-collapsed");
    sidebar.classList.toggle("sidebar-collapsed", collapsed);
    this.saveNavCollapsed(collapsed);
    const button = sidebar.querySelector<HTMLButtonElement>(".custom-sidebar-toggle");
    if (button === null) return;
    const label = this.sidebarToggleLabel(collapsed);
    button.setAttribute("title", label);
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-expanded", String(!collapsed));
    replace(button, icon(collapsed ? "chevronRight" : "chevronLeft", 16));
  }

  private render(): void {
    this.host.querySelectorAll(".system-settings").forEach((element) => element.remove());
    this.element = null;
    const overlay = h("div", { class: "customization system-settings", attrs: { role: "dialog", "aria-modal": "true" } });
    const collapsed = this.navCollapsed();
    const sidebar = h("aside", {
      class: `custom-sidebar ${collapsed ? "sidebar-collapsed" : ""}`.trim(),
    });
    const toggle = h(
      "button",
      {
        class: "custom-sidebar-toggle",
        attrs: {
          type: "button",
          title: this.sidebarToggleLabel(collapsed),
          "aria-label": this.sidebarToggleLabel(collapsed),
          "aria-expanded": String(!collapsed),
        },
        on: {
          click: (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleSidebar();
          },
        },
      },
      icon(collapsed ? "chevronRight" : "chevronLeft", 16),
    );
    const installedCount = this.expansionExtensions().length;
    const search = h(
      "label",
      { class: "settings-search" },
      icon("search", 15),
      h("input", {
        attrs: {
          type: "search",
          placeholder: this.t("expansions.searchSettings"),
          "aria-label": this.t("expansions.searchSettings"),
          spellcheck: "false",
        },
      }),
      h("kbd", { text: "Ctrl K" }),
    );
    const searchInput = search.querySelector("input") as HTMLInputElement;
    const navItems: HTMLElement[] = [];
    const searchEmpty = h("p", {
      class: "settings-search-empty",
      text: this.bi("Ничего не найдено", "Nothing found"),
      attrs: { hidden: "hidden" },
    });
    searchInput.addEventListener("input", () => {
      const needle = searchInput.value.trim().toLowerCase();
      let visible = 0;
      for (const item of navItems) {
        const label = item.dataset.label ?? "";
        const matches = needle === "" || label.includes(needle);
        item.classList.toggle("nav-filtered-out", !matches);
        if (matches) visible += 1;
      }
      searchEmpty.hidden = visible > 0;
    });
    const nav = h("nav", { class: "custom-nav" });
    for (const tab of TABS) {
      const label = this.t(`tab.${tab.id}`);
      const item = h(
        "button",
        {
          class: `custom-nav-item ${tab.id === this.tab ? "active" : ""}`,
          dataset: { tab: tab.id, label: label.toLowerCase() },
          attrs: { title: label },
          on: {
            click: () => {
              this.tab = tab.id;
              this.render();
            },
          },
        },
        icon(tab.icon, 18),
        h("span", { text: label }),
        tab.id === "expansions" && installedCount > 0
          ? h("span", { class: "custom-nav-count", text: String(installedCount) })
          : null,
      );
      navItems.push(item);
      nav.append(item);
    }
    nav.append(searchEmpty);
    const footerLink = h(
      "button",
      {
        class: "settings-sidebar-link",
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            window.dispatchEvent(
              new CustomEvent("infinityos:open-catalog", { detail: { section: "widgets" } }),
            );
          },
        },
      },
      icon("layers", 15),
      h("span", { text: this.t("expansions.themeEditor") }),
    );
    sidebar.append(
      h(
        "div",
        { class: "settings-profile" },
        h("span", { class: "settings-avatar", attrs: { "aria-hidden": "true" } }, icon("infinity", 18)),
        h(
          "div",
          { class: "settings-profile-copy" },
          h("b", { text: "infinity" }),
          h("small", { text: this.t("expansions.profileSub") }),
        ),
        toggle,
      ),
      search,
      nav,
      h("div", { class: "settings-sidebar-footer" }, footerLink),
    );
    const content = h("main", { class: "custom-content" });
    const body = h("div", { class: "custom-body" });
    content.append(
      h(
        "header",
        { class: "custom-header" },
        h(
          "div",
          {},
          h("h1", { text: this.t(`tab.${this.tab}`) }),
          h("p", {
            text:
              this.tab === "expansions"
                ? this.t("expansions.subtitle")
                : this.bi(TAB_SUBTITLES[this.tab].ru, TAB_SUBTITLES[this.tab].en),
          }),
        ),
        h(
          "button",
          {
            class: "custom-close",
            attrs: { "aria-label": this.t("close") },
            html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
            on: {
              click: (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.close();
              },
            },
          },
        ),
      ),
      body,
    );
    overlay.append(sidebar, content);
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) this.close();
    });
    this.host.append(overlay);
    this.element = overlay;
    this.body = body;
    // Let the layer paint once at opacity 0 before transitioning in; a raw rAF
    // can still land in the same frame on a busy compositor.
    queueMicrotask(() => {
      requestAnimationFrame(() => {
        if (overlay.isConnected) overlay.classList.add("visible");
      });
    });
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.close();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    });
    overlay.setAttribute("tabindex", "-1");
    overlay.focus();
    void this.load(body);
  }

  private async load(body: HTMLElement): Promise<void> {
    this.stopProgramsTimer();
    const tab = this.tab;
    body.dataset.tab = tab;
    replace(
      body,
      h(
        "div",
        { class: "ss-loading", attrs: { role: "status", "aria-live": "polite" } },
        h("span", { class: "ss-spinner", attrs: { "aria-hidden": "true" } }),
        h("span", { text: this.i18n.t("common.loading") }),
      ),
    );
    try {
      switch (tab) {
      case "system":
        await this.loadSystem(body);
        break;
      case "display":
        await this.loadDisplay(body);
        break;
      case "sharing":
        await this.loadSharing(body);
        break;
      case "network":
        await this.loadNetwork(body);
        break;
      case "bluetooth":
        await this.loadBluetooth(body);
        break;
      case "sound":
        await this.loadSound(body);
        break;
      case "power":
        await this.loadPower(body);
        break;
      case "privacy":
        await this.loadPrivacy(body);
        break;
      case "printers":
        await this.loadPrinters(body);
        break;
      case "drivers":
        await this.loadDrivers(body);
        break;
      case "peripherals":
        await this.loadPeripherals(body);
        break;
      case "input":
        await this.loadInput(body);
        break;
      case "language":
        await this.loadLanguage(body);
        break;
      case "ai":
        await this.loadAi(body);
        break;
      case "backends":
        await this.loadBackends(body);
        break;
      case "updates":
        await this.loadUpdates(body);
        break;
      case "models":
        await this.loadModels(body);
        break;
      case "users":
        await this.loadUsers(body);
        break;
      case "programs":
        await this.loadPrograms(body);
        break;
      case "expansions":
        this.loadExpansions(body);
        break;
      }
    } catch (error) {
      // A failing backend call must not tear down the settings overlay.
      console.error("infinity-domicile: settings tab failed", tab, error);
      if (this.element === null) return;
      replace(
        body,
        this.errorState(
          this.bi("Не удалось загрузить раздел", "Could not load this section"),
          error instanceof Error ? error.message : String(error),
          () => void this.refreshCurrent(),
        ),
      );
    }
  }

  private card(title: string, ...children: (Node | string | null)[]): HTMLElement {
    return h("section", { class: "custom-card ss-card" }, h("h2", { text: title }), ...children);
  }

  /** Card with a tinted leading icon next to its heading. */
  private iconCard(iconName: string, title: string, ...children: (Node | string | null)[]): HTMLElement {
    return h(
      "section",
      { class: "custom-card ss-card" },
      h(
        "div",
        { class: "ss-card-head" },
        h("span", { class: "ss-card-icon", attrs: { "aria-hidden": "true" } }, icon(iconName, 16)),
        h("h2", { text: title }),
      ),
      ...children,
    );
  }

  private chip(text: string, tone: ChipTone = "muted"): HTMLElement {
    return h("span", { class: `ss-chip ss-chip--${tone}`, text });
  }

  private kvRow(label: string, value: Node | string, tone?: ChipTone): HTMLElement {
    const content =
      tone === undefined
        ? typeof value === "string"
          ? h("span", { text: value })
          : value
        : typeof value === "string"
          ? this.chip(value, tone)
          : value;
    return h(
      "div",
      { class: "ss-kv" },
      h("span", { class: "ss-kv-label", text: label }),
      h("div", { class: "ss-kv-value" }, content),
    );
  }

  private kvGrid(...rows: (HTMLElement | null)[]): HTMLElement {
    return h("div", { class: "ss-kv-grid" }, ...rows);
  }

  private emptyState(
    iconName: string,
    title: string,
    hint?: string,
    options: { compact?: boolean; action?: HTMLElement | null } = {},
  ): HTMLElement {
    const copy = h(
      "div",
      { class: "ss-empty-copy" },
      h("b", { text: title }),
      hint !== undefined && hint !== "" ? h("p", { text: hint }) : null,
    );
    return h(
      "div",
      { class: `ss-empty ${options.compact === true ? "ss-empty--compact" : ""}`.trim() },
      h("span", { class: "ss-empty-icon", attrs: { "aria-hidden": "true" } }, icon(iconName, 18)),
      options.compact === true
        ? copy
        : h("div", { class: "ss-empty-main" }, copy),
      options.action ?? null,
    );
  }

  /** Styled error panel used for failed loads instead of a bare line of text. */
  private errorState(title: string, detail: string, onRetry?: () => void): HTMLElement {
    const retry = h(
      "button",
      {
        class: "secondary-button",
        attrs: { type: "button" },
        on: { click: () => onRetry?.() },
      },
      icon("refresh", 14),
      h("span", { text: this.bi("Повторить", "Try again") }),
    );
    return h(
      "section",
      { class: "custom-card ss-card ss-state-card" },
      h(
        "div",
        { class: "ss-state" },
        h("span", { class: "ss-state-icon ss-state-icon--warn", attrs: { "aria-hidden": "true" } }, icon("warning", 24)),
        h("h2", { class: "ss-state-title", text: title }),
        h("p", { class: "ss-state-hint", text: this.humanizeApiError(detail) }),
        h("div", { class: "ss-state-actions" }, onRetry === undefined ? null : retry),
        detail.trim() === ""
          ? null
          : h(
              "details",
              { class: "ss-details ss-details--technical" },
              h("summary", { text: this.bi("Технические подробности", "Technical details") }),
              h("pre", { class: "system-output", text: detail }),
            ),
      ),
    );
  }

  /** Friendly localized text for common ShellApi failures. */
  private humanizeApiError(message: string): string {
    const value = message.trim();
    if (/token is not available|api token|shell server is running/i.test(value)) {
      return this.bi(
        "Сервер InfinityOS не запущен или токен API недоступен.",
        "The InfinityOS server is not running or its API token is unavailable.",
      );
    }
    return value === "" ? this.bi("Неизвестная ошибка", "Unknown error") : value;
  }

  /**
   * Full-section fallback when the Shell API is absent: a friendly message,
   * retry button, short feature overview and collapsible technical details.
   */
  private offlineState(
    body: HTMLElement,
    options: {
      icon: string;
      title: string;
      hint: string;
      features: readonly { icon: string; title: string; note: string }[];
      detail: string;
    },
  ): void {
    const retry = h(
      "button",
      {
        class: "primary-button",
        attrs: { type: "button" },
        on: { click: () => void this.refreshCurrent() },
      },
      icon("refresh", 14),
      h("span", { text: this.bi("Повторить", "Try again") }),
    );
    const features = h(
      "div",
      { class: "ss-feature-grid" },
      ...options.features.map((item) =>
        h(
          "div",
          { class: "ss-feature" },
          h("span", { class: "ss-feature-icon", attrs: { "aria-hidden": "true" } }, icon(item.icon, 16)),
          h("div", { class: "ss-feature-copy" }, h("b", { text: item.title }), h("span", { text: item.note })),
        ),
      ),
    );
    replace(
      body,
      h(
        "section",
        { class: "custom-card ss-card ss-state-card ss-offline-card" },
        h(
          "div",
          { class: "ss-state" },
          h("span", { class: "ss-state-icon", attrs: { "aria-hidden": "true" } }, icon(options.icon, 24)),
          this.chip(this.bi("API оболочки недоступно", "Shell API unavailable"), "warn"),
          h("h2", { class: "ss-state-title", text: options.title }),
          h("p", { class: "ss-state-hint", text: options.hint }),
          h("div", { class: "ss-state-actions" }, retry),
          features,
          h("p", {
            class: "ss-offline-footnote",
            text: this.bi(
              "Раздел заработает автоматически, когда сервер InfinityOS будет запущен в сеансе.",
              "This section will work automatically once the InfinityOS server is running in the session.",
            ),
          }),
          options.detail.trim() === ""
            ? null
            : h(
                "details",
                { class: "ss-details ss-details--technical" },
                h("summary", { text: this.bi("Технические подробности", "Technical details") }),
                h("pre", { class: "system-output", text: options.detail }),
              ),
        ),
      ),
    );
  }

  private output(text: string): HTMLElement {
    return h("pre", { class: "system-output", text: text.trim() });
  }

  private async command(argv: string[], seconds = 25): Promise<string> {
    // Empty stdout means no data, not a fake row named after the command.
    // NetworkManager/BlueZ reads get a real, killable `timeout`: a wedged
    // daemon must not freeze the settings window.  Other commands (pkexec
    // installs, GUI helpers) keep their normal lifetime.
    const script =
      argv[0] === "sh" && (argv[1] === "-c" || argv[1] === "-lc")
        ? argv.slice(2).join(" ")
        : argv.join(" ");
    const timed =
      ["nmcli", "bluetoothctl", "rfkill", "mmcli"].includes(argv[0] ?? "") ||
      /(^|\s)(nmcli|bluetoothctl|rfkill|mmcli)(\s|$)/.test(script);
    if (!timed) return this.run(argv);
    return this.run(["timeout", String(seconds), ...argv]);
  }

  /** A missing adapter or a failed command must not break a settings tab. */
  private async safeCommand(argv: string[]): Promise<string> {
    try {
      return await this.command(argv);
    } catch {
      return "";
    }
  }

  private async loadSystem(body: HTMLElement): Promise<void> {
    const [host, os, kernel, session, time, autostart, updatesRaw] = await Promise.all([
      this.command(["hostnamectl"]),
      this.command(["sh", "-c", ". /etc/os-release && printf '%s %s' \"$NAME\" \"$VERSION_ID\""]),
      this.command(["uname", "-a"]),
      this.command(["sh", "-c", "printf 'user=%s shell=%s desktop=%s' \"$USER\" \"$SHELL\" \"$XDG_CURRENT_DESKTOP\""]),
      this.command(["timedatectl"]),
      this.command([
        "sh",
        "-c",
        'for f in "$HOME"/.config/autostart/*.desktop /etc/xdg/autostart/*.desktop; do [ -f "$f" ] || continue; n=$(sed -n "s/^Name=//p" "$f" | head -1); h=$(sed -n "s/^Hidden=//p" "$f" | head -1); printf "%s\\t%s\\t%s\\n" "$f" "${n:-$(basename "$f")}" "${h:-false}"; done',
      ]),
      this.run(["sh", "-c", "pacman -Qu 2>/dev/null || true"]),
    ]);
    const updateLines = updatesRaw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const readerActive = (await this.run(["pgrep", "-x", "orca"])).trim() !== "";
    const [
      browserDefault,
      filesDefault,
      mailDefault,
      videoDefault,
      audioDefault,
      imageDefault,
      textDefault,
    ] = await Promise.all([
      this.run(["xdg-settings", "get", "default-web-browser"]),
      this.run(["xdg-mime", "query", "default", "inode/directory"]),
      this.run(["xdg-mime", "query", "default", "x-scheme-handler/mailto"]),
      this.run(["xdg-mime", "query", "default", "video/mp4"]),
      this.run(["xdg-mime", "query", "default", "audio/mpeg"]),
      this.run(["xdg-mime", "query", "default", "image/png"]),
      this.run(["xdg-mime", "query", "default", "text/plain"]),
    ]);
    const appList = this.apps?.() ?? [];
    const normaliseAppId = (value: string): string => value.trim().replace(/\.desktop$/i, "");
    const appPicker = (current: string): HTMLSelectElement => {
      const select = h("select", { class: "select" }) as HTMLSelectElement;
      const currentKey = normaliseAppId(current);
      const seen = new Set<string>();
      for (const app of appList) {
        const key = normaliseAppId(app.id);
        if (key === "" || seen.has(key)) continue;
        seen.add(key);
        select.append(h("option", { text: app.name, attrs: { value: app.id } }));
      }
      if (currentKey !== "" && !seen.has(currentKey)) {
        select.append(h("option", { text: current.trim(), attrs: { value: current.trim() } }));
      }
      const match = appList.find((app) => normaliseAppId(app.id) === currentKey);
      select.value = match?.id ?? (current.trim() !== "" ? current.trim() : (appList[0]?.id ?? ""));
      return select;
    };
    const browserPicker = appPicker(browserDefault);
    const filesPicker = appPicker(filesDefault);
    const mailPicker = appPicker(mailDefault);
    const videoPicker = appPicker(videoDefault);
    const audioPicker = appPicker(audioDefault);
    const imagePicker = appPicker(imageDefault);
    const textPicker = appPicker(textDefault);
    const applyDefaults = h("button", {
      class: "primary-button",
      text: this.t("applyDefaults"),
      on: {
        click: async () => {
          const commands: string[][] = [
            ["xdg-settings", "set", "default-web-browser", browserPicker.value],
            ["xdg-mime", "default", filesPicker.value, "inode/directory"],
            ["xdg-mime", "default", mailPicker.value, "x-scheme-handler/mailto"],
            ["xdg-mime", "default", videoPicker.value, "video/mp4"],
            ["xdg-mime", "default", audioPicker.value, "audio/mpeg"],
            ["xdg-mime", "default", imagePicker.value, "image/png"],
            ["xdg-mime", "default", textPicker.value, "text/plain"],
          ];
          for (const argv of commands) {
            if ((argv[3] ?? "") === "") continue;
            await this.run(argv);
          }
          await this.refreshCurrent();
        },
      },
    });
    const timezone = this.field("", this.t("timezonePlaceholder"));
    const applyTimezone = h("button", {
      class: "secondary-button",
      text: this.t("apply"),
      on: {
        click: async () => {
          const value = timezone.value.trim();
          if (value === "") return;
          const result = await this.command(["pkexec", "timedatectl", "set-timezone", value]);
          if (this.body !== null) this.body.prepend(this.card(this.t("result"), this.output(result)));
          await this.refreshCurrent();
        },
      },
    });
    const autostartRows = autostart
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .map((line) => {
        const [path = "", name = "", hidden = "false"] = line.split("\t");
        if (path === "") return null;
        const enabled = hidden.trim() !== "true" && hidden.trim() !== "1";
        return h(
          "div",
          { class: "system-row ss-autostart-row" },
          h("span", { class: "ss-row-icon", attrs: { "aria-hidden": "true" } }, icon("apps", 16)),
          h(
            "div",
            { class: "ss-row-copy" },
            h("b", { text: name || path }),
            h("span", { text: path }),
          ),
          this.chip(
            enabled ? this.bi("Включено", "Enabled") : this.bi("Отключено", "Disabled"),
            enabled ? "ok" : "muted",
          ),
          h(
            "button",
            {
              class: "secondary-button",
              attrs: { type: "button" },
              on: {
                click: async () => {
                  const userFile = path.includes("/.config/autostart/");
                  const target = userFile
                    ? path
                    : `$HOME/.config/autostart/${path.split("/").pop() ?? "autostart.desktop"}`;
                  const body = enabled
                    ? `printf 'Hidden=true\\n' >> "$f"`
                    : `printf 'X-GNOME-Autostart-enabled=true\\n' >> "$f"`;
                  const command = userFile
                    ? `f=${shellQuote(path)}; sed -i '/^Hidden=/d;/^X-GNOME-Autostart-enabled=/d' "$f"; ${body}`
                    : `d="$HOME/.config/autostart"; mkdir -p "$d"; f="${target}"; [ -f "$f" ] || cp ${shellQuote(path)} "$f"; sed -i '/^Hidden=/d;/^X-GNOME-Autostart-enabled=/d' "$f"; ${body}`;
                  await this.command(["sh", "-c", command]);
                  await this.refreshCurrent();
                },
              },
            },
            h("span", { text: enabled ? this.t("disable") : this.t("enable") }),
          ),
        );
      })
      .filter((row): row is HTMLElement => row !== null);

    const parseColonMap = (text: string): Map<string, string> => {
      const map = new Map<string, string>();
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (line === "") continue;
        const index = line.indexOf(":");
        if (index <= 0) continue;
        map.set(line.slice(0, index).trim().toLowerCase(), line.slice(index + 1).trim());
      }
      return map;
    };
    const hostMap = parseColonMap(host);
    const timeMap = parseColonMap(time);
    const hostText = host.trim();
    const osText = os.trim();
    const kernelText = kernel.trim();
    const sessionText = session.trim().replace(/domicile/gi, "Infinity");
    const hasHost = hostText !== "";
    const hasOs = osText !== "";
    const hasKernel = kernelText !== "";
    const hasSession = sessionText !== "";
    const missingCore = [hasHost, hasOs, hasKernel, hasSession].filter((value) => !value).length;
    const hostname = hostMap.get("static hostname") || hostMap.get("hostname") || "infinity";
    const hardwareModel = hostMap.get("hardware model") || hostMap.get("chassis") || "";
    const osDisplay = osText !== "" ? osText : "InfinityOS";
    const kernelRelease =
      /^Linux\s+\S+\s+(\S+)/.exec(kernelText)?.[1] ?? hostMap.get("kernel") ?? "";
    const kernelArch =
      /\b(x86_64|aarch64|arm64|riscv64|i686)\b/.exec(kernelText)?.[1] ?? hostMap.get("architecture") ?? "";
    const sessionValues = new Map<string, string>();
    for (const part of sessionText.split(/\s+/)) {
      const index = part.indexOf("=");
      if (index > 0) {
        sessionValues.set(part.slice(0, index), part.slice(index + 1));
      }
    }
    const sessionUser = sessionValues.get("user") || "infinity";
    const sessionShell = sessionValues.get("shell") || "";
    const sessionDesktop = sessionValues.get("desktop") || "Infinity";
    const demoMode = missingCore === 4;
    const statusChip = demoMode
      ? this.chip(this.bi("Демо-режим", "Preview mode"), "info")
      : missingCore > 0
        ? this.chip(this.bi("Часть данных недоступна", "Partial data"), "warn")
        : this.chip(this.bi("Система доступна", "System online"), "ok");
    const infoTile = (
      iconName: string,
      label: string,
      value: string,
      sub: string,
      fallback: boolean,
    ): HTMLElement =>
      h(
        "div",
        { class: "ss-info-tile" },
        h("span", { class: "ss-info-icon", attrs: { "aria-hidden": "true" } }, icon(iconName, 17)),
        h(
          "div",
          { class: "ss-info-copy" },
          h("span", { class: "ss-info-label", text: label }),
          h("b", { class: "ss-info-value", text: value }),
          h("span", { class: "ss-info-sub", text: sub }),
          fallback ? this.chip(this.bi("по умолчанию", "default"), "muted") : null,
        ),
      );
    const rawSystemDump = [
      hostText,
      osText,
      kernelText,
      sessionText,
    ].filter((value) => value !== "").join("\n\n");
    const systemCard = h(
      "section",
      { class: "custom-card ss-card ss-hero" },
      h(
        "div",
        { class: "ss-hero-main" },
        h("span", { class: "ss-hero-icon", attrs: { "aria-hidden": "true" } }, icon("infinity", 26)),
        h(
          "div",
          { class: "ss-hero-copy" },
          h("h2", { text: osText !== "" ? osDisplay : "InfinityOS" }),
          h("p", {
            text: `${hostname} · ${this.bi("Оболочка Domicile", "Domicile shell")}`,
          }),
        ),
        h("div", { class: "ss-hero-badges" }, statusChip),
      ),
      h(
        "div",
        { class: "ss-info-grid" },
        infoTile(
          "monitor",
          this.t("host"),
          hostname,
          hardwareModel !== "" ? hardwareModel : this.bi("Рабочая станция", "Workstation"),
          !hasHost,
        ),
        infoTile(
          "layers",
          this.t("os"),
          osDisplay,
          this.bi("InfinityOS · Domicile", "InfinityOS · Domicile"),
          !hasOs,
        ),
        infoTile(
          "chip",
          this.t("kernel"),
          kernelRelease !== "" ? `Linux ${kernelRelease}` : "Linux",
          kernelArch !== "" ? kernelArch : this.bi("Ядро системы", "System kernel"),
          !hasKernel,
        ),
        infoTile(
          "user",
          this.t("session"),
          `${sessionUser} · ${sessionDesktop}`,
          sessionShell !== ""
            ? `${this.bi("Оболочка", "Shell")}: ${sessionShell}`
            : this.bi("Графический сеанс", "Graphical session"),
          !hasSession,
        ),
      ),
      missingCore > 0
        ? h("p", {
            class: "ss-hero-note",
            text: demoMode
              ? this.bi(
                  "Системные утилиты не ответили — показаны безопасные значения по умолчанию. Подробности появятся после запуска службы.",
                  "System utilities did not respond — safe defaults are shown. Live details appear once the service is available.",
                )
              : this.bi(
                  "Часть системных сведений недоступна — отсутствующие поля заполнены значениями по умолчанию.",
                  "Some system details are unavailable — missing fields show safe defaults.",
                ),
          })
        : null,
      rawSystemDump === ""
        ? null
        : h(
            "details",
            { class: "ss-details" },
            h("summary", { text: this.bi("Системные сведения", "System details") }),
            h("pre", { class: "system-output", text: rawSystemDump }),
          ),
    );

    const now = new Date();
    const localFallback = `${now.toLocaleDateString()} ${now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
    let browserTimezone = "UTC";
    try {
      browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      browserTimezone = "UTC";
    }
    const timeZoneValue = timeMap.get("time zone") ?? browserTimezone;
    const localTimeValue = timeMap.get("local time") ?? localFallback;
    const ntpService = timeMap.get("ntp service") ?? "";
    const synchronized = timeMap.get("system clock synchronized") ?? "";
    const syncChip =
      synchronized === "yes"
        ? this.chip(this.bi("Синхронизировано", "Synchronised"), "ok")
        : synchronized === "no"
          ? this.chip(this.bi("Не синхронизировано", "Not synchronised"), "warn")
          : ntpService === "active"
            ? this.chip(this.bi("NTP активен", "NTP active"), "ok")
            : ntpService !== ""
              ? this.chip(`NTP: ${ntpService}`, "muted")
              : this.chip(this.bi("Нет данных", "No data"), "muted");
    const dateTimeCard = this.iconCard(
      "clock",
      this.t("dateTime"),
      this.kvGrid(
        this.kvRow(this.bi("Местное время", "Local time"), localTimeValue),
        this.kvRow(this.bi("Часовой пояс", "Time zone"), timeZoneValue),
        timeMap.get("universal time") !== undefined
          ? this.kvRow(this.bi("UTC", "UTC"), timeMap.get("universal time") ?? "")
          : null,
        this.kvRow(this.bi("Синхронизация времени", "Time sync"), syncChip),
      ),
      time.trim() === ""
        ? h("p", {
            class: "settings-note",
            text: this.bi(
              "Служба времени недоступна — показано локальное время браузера.",
              "The time service is unavailable — showing the local browser clock.",
            ),
          })
        : null,
      this.row(this.t("timezone"), timezone),
      h(
        "div",
        { class: "system-actions ss-action-row" },
        applyTimezone,
        this.action(this.t("ntpOn"), ["pkexec", "timedatectl", "set-ntp", "true"], () => void this.refreshCurrent(), "refresh"),
        this.action(this.t("ntpOff"), ["pkexec", "timedatectl", "set-ntp", "false"], () => void this.refreshCurrent()),
      ),
    );

    const autostartCard = this.iconCard(
      "power",
      this.t("autostart"),
      h("p", { class: "settings-note", text: this.t("autostartNote") }),
      ...(autostartRows.length === 0
        ? [
            this.emptyState(
              "power",
              this.t("autostartEmpty"),
              this.bi(
                "При входе в систему дополнительные программы не запускаются.",
                "No extra applications start automatically when you sign in.",
              ),
              { compact: true },
            ),
          ]
        : autostartRows),
    );

    const updatesCard = this.iconCard(
      "download",
      this.t("updates"),
      ...(updateLines.length === 0
        ? [h("div", { class: "ss-inline-status" }, this.chip(this.t("updatesNone"), "ok"))]
        : [
            h("p", {
              class: "settings-note",
              text: this.t("updatesAvailable", { count: updateLines.length }),
            }),
            h(
              "div",
              { class: "ss-package-list" },
              ...updateLines.slice(0, 8).map((line) =>
                h(
                  "div",
                  { class: "ss-package-row" },
                  h("span", { class: "ss-package-dot", attrs: { "aria-hidden": "true" } }),
                  h("span", { text: line }),
                ),
              ),
            ),
          ]),
      h(
        "div",
        { class: "system-actions" },
        h(
          "button",
          {
            class: "secondary-button",
            attrs: { type: "button" },
            on: { click: () => void this.refreshCurrent() },
          },
          icon("refresh", 14),
          h("span", { text: this.t("checkUpdates") }),
        ),
        h(
          "button",
          {
            class: "primary-button",
            text: this.t("updateNow"),
            attrs: { type: "button" },
            on: {
              click: () => {
                this.tab = "updates";
                void this.refreshCurrent();
              },
            },
          },
        ),
      ),
    );

    const defaultAppsCard = this.iconCard(
      "apps",
      this.t("defaultApps"),
      h(
        "div",
        { class: "ss-row-stack" },
        this.row(this.t("defaultBrowser"), browserPicker),
        this.row(this.t("defaultFileManager"), filesPicker),
        this.row(this.t("defaultMail"), mailPicker),
        this.row(this.t("defaultVideo"), videoPicker),
        this.row(this.t("defaultAudio"), audioPicker),
        this.row(this.t("defaultImage"), imagePicker),
        this.row(this.t("defaultText"), textPicker),
      ),
      h("div", { class: "system-actions" }, applyDefaults),
    );

    const accessibilityCard = this.iconCard(
      "user",
      this.t("accessibility"),
      h(
        "div",
        { class: "system-actions ss-action-row" },
        h(
          "button",
          {
            class: "secondary-button",
            attrs: { type: "button" },
            on: {
              click: async () => {
                if (readerActive) await this.run(["pkill", "-x", "orca"]);
                else await this.run(["sh", "-c", "nohup orca --replace >/dev/null 2>&1 &"]);
                await this.refreshCurrent();
              },
            },
          },
          icon("volume", 14),
          h("span", { text: readerActive ? this.t("stopScreenReader") : this.t("screenReader") }),
        ),
        this.action(this.t("snapshots"), ["timeshift-launcher"], undefined, "clock"),
        this.action(this.t("installer"), ["infinityos-launch-installer"], undefined, "download"),
        this.action(this.t("flatpakPermissions"), ["foot", "-e", "flatpak", "permissions"], undefined, "shield"),
      ),
    );

    const splashCard = await this.splashCard();
    replace(
      body,
      systemCard,
      dateTimeCard,
      autostartCard,
      updatesCard,
      defaultAppsCard,
      accessibilityCard,
      splashCard,
      h(
        "div",
        { class: "custom-inline-actions ss-footer-actions" },
        this.action(this.t("openTerminal"), ["foot"], undefined, "terminal"),
      ),
    );
  }

  private async splashCard(): Promise<HTMLElement> {
    const helper = "/usr/local/bin/infinityos-splash";
    const readStatus = async (): Promise<Record<string, unknown>> => {
      const raw = await this.run(["sudo", "-n", helper, "status"]);
      try {
        const parsed = JSON.parse(raw.trim().split("\n").pop() ?? "{}") as unknown;
        return parsed !== null && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
      } catch {
        return {};
      }
    };
    const status = await readStatus();
    const themes = Array.isArray(status.themes)
      ? status.themes.filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
      : [];
    if (themes.length === 0) {
      return this.iconCard(
        "sun",
        this.bi("Загрузочный экран", "Boot splash"),
        this.emptyState(
          "sun",
          this.bi("Темы Plymouth не найдены или helper недоступен.", "Plymouth themes were not found or the helper is unavailable."),
          this.bi(
            "Темы загрузки устанавливаются вместе с образом InfinityOS; здесь можно выбрать одну из доступных.",
            "Boot themes ship with the InfinityOS image; when available you can pick one here.",
          ),
          { compact: true },
        ),
      );
    }
    const live = status.live === true;
    const canApply = status.can_apply === true && !live;
    let selected = String(status.selected ?? status.current ?? "infinityos");
    const preview = h("img", {
      class: "bootsplash-preview",
      attrs: { alt: "", src: "" },
    }) as HTMLImageElement;
    const detail = h("p", { class: "settings-note", text: "" });
    const result = h("pre", { class: "system-output", text: "" });
    const apply = h("button", {
      class: "primary-button",
      text: this.bi("Применить и пересобрать initramfs", "Apply and rebuild initramfs"),
      attrs: { type: "button", ...(canApply ? {} : { disabled: "disabled" }) },
    }) as HTMLButtonElement;
    const reset = h("button", {
      class: "secondary-button",
      text: this.bi("Вернуть Infinity Ring", "Reset to Infinity Ring"),
      attrs: { type: "button", ...(canApply ? {} : { disabled: "disabled" }) },
    }) as HTMLButtonElement;
    const gallery = h("div", { class: "bootsplash-grid" });

    const show = (item: Record<string, unknown>): void => {
      selected = String(item.id ?? "");
      const src = String(item.preview ?? "");
      preview.src = src.startsWith("/bootsplash-preview/") ? src : "";
      detail.textContent = String(item.description ?? "");
      for (const button of gallery.querySelectorAll<HTMLButtonElement>("button[data-theme]")) {
        button.classList.toggle("selected", button.dataset.theme === selected);
      }
    };

    for (const item of themes) {
      const id = String(item.id ?? "");
      const button = h("button", {
        class: "bootsplash-card",
        attrs: { type: "button", "data-theme": id },
        on: { click: () => show(item) },
      },
      h("img", { attrs: { alt: "", src: String(item.preview ?? "") } }),
      h("b", { text: String(item.name ?? id) }),
      h("span", { class: "settings-note", text: String(item.description ?? "") }),
      ) as HTMLButtonElement;
      gallery.append(button);
    }

    const poll = async (): Promise<void> => {
      const next = await readStatus();
      const job = next.job !== null && typeof next.job === "object" ? next.job as Record<string, unknown> : {};
      const active = job.active === true;
      if (active) {
        result.textContent = String(job.phase ?? this.bi("Пересобираю initramfs…", "Rebuilding initramfs…"));
        window.setTimeout(() => void poll(), 2000);
      } else if (job.ok === true) {
        result.textContent = this.bi(
          "Тема применена. Перезагрузите систему, чтобы увидеть её.",
          "Theme applied. Reboot to see it.",
        );
        if (canApply) {
          apply.disabled = false;
          reset.disabled = false;
        }
      } else if (job.ok === false) {
        result.textContent = `${this.bi("Ошибка", "Error")}: ${String(job.error ?? "")}`;
        if (canApply) {
          apply.disabled = false;
          reset.disabled = false;
        }
      }
    };

    const runApply = async (theme: string): Promise<void> => {
      apply.disabled = true;
      reset.disabled = true;
      const confirmed = this.confirm === undefined
        ? window.confirm(
            this.bi(
              `Пересобрать initramfs для всех ядер и включить тему «${theme}»?`,
              `Rebuild initramfs for every kernel and enable "${theme}"?`,
            ),
          )
        : await this.confirm({
            title: this.bi("Применить загрузочный экран?", "Apply boot splash?"),
            message: this.bi(
              `Пересобрать initramfs для всех ядер и включить тему «${theme}»?`,
              `Rebuild initramfs for every kernel and enable "${theme}"?`,
            ),
            confirmText: this.bi("Применить", "Apply"),
            cancelText: this.i18n.t("common.cancel"),
          });
      if (!confirmed) {
        apply.disabled = false;
        reset.disabled = false;
        return;
      }
      const response = await this.run(["sudo", "-n", helper, "apply", theme, "--confirm"]);
      result.textContent = response.trim() || this.bi("Пересборка запущена…", "Rebuild started…");
      window.setTimeout(() => void poll(), 1500);
    };

    apply.addEventListener("click", () => void runApply(selected));
    reset.addEventListener("click", () => void runApply("infinityos"));

    const initial = themes.find((item) => String(item.id) === selected) ?? themes[0];
    if (initial !== undefined) show(initial);
    return this.iconCard(
      "sun",
      this.bi("Загрузочный экран", "Boot splash"),
      h("p", { class: "settings-note", text: this.bi(
        "Тема Plymouth до входа в систему. Это системная настройка: применение пересобирает initramfs для всех установленных ядер.",
        "The Plymouth theme before login. This is a system setting: applying it rebuilds initramfs for every installed kernel.",
      ) }),
      live
        ? h("p", { class: "settings-note", text: this.bi(
            "Live-сессия: тему можно посмотреть, но применить её можно только после установки. Plymouth загружается из read-only ISO.",
            "Live session: preview only. Applying is available after installation; Plymouth loads from the read-only ISO.",
          ) })
        : null,
      gallery,
      preview,
      detail,
      h("div", { class: "system-actions" }, apply, reset),
      result,
    );
  }

  private async loadUpdates(body: HTMLElement): Promise<void> {
    const api = this.shellApi();
    const [result, systemResult, keyringResult] = await Promise.all([
      api.get<Record<string, unknown>>("/api/updates/status"),
      api.get<Record<string, unknown>>("/api/updates/system/status"),
      api.get<Record<string, unknown>>("/api/updates/keyring"),
    ]);
    if (!result.ok || result.value === null) {
      this.offlineState(body, {
        icon: "download",
        title: this.bi("Обновления недоступны", "Updates are unavailable"),
        hint: this.bi(
          "Не удалось связаться с сервером обновлений InfinityOS. Проверьте, что сервер оболочки запущен, и повторите попытку.",
          "Could not reach the InfinityOS update server. Make sure the shell server is running and try again.",
        ),
        features: [
          {
            icon: "download",
            title: this.bi("Компоненты", "Components"),
            note: this.bi(
              "Hermes, llama.cpp и Domicile обновляются с резервной копией настроек.",
              "Hermes, llama.cpp and Domicile update with settings backups.",
            ),
          },
          {
            icon: "shield",
            title: this.bi("Снапшот Timeshift", "Timeshift snapshot"),
            note: this.bi(
              "Перед системным обновлением создаётся точка восстановления.",
              "A restore point is created before system updates.",
            ),
          },
          {
            icon: "refresh",
            title: this.bi("Откат", "Rollback"),
            note: this.bi(
              "При ошибке можно вернуться к предыдущей версии.",
              "Roll back to the previous version if something fails.",
            ),
          },
        ],
        detail: `${this.t("updatesError")}: ${result.error || this.t("updatesNoSource")}`,
      });
      return;
    }
    const data = asRecord(result.value);
    const system = asRecord(systemResult.value);
    const keyring = asRecord(keyringResult.value);
    const systemPending = Array.isArray(system.pending) ? (system.pending as unknown[]).map(asRecord) : [];
    const components = asRecord(data.components);
    const busy = data.busy === true || system.busy === true;
    const output = this.output(this.updateResult);
    const manifest = this.field(
      asText(asRecord(components.hermes).manifest_url),
      "https://…/manifest.json",
    );

    const run = async (component: string, action: "check" | "apply" | "rollback"): Promise<void> => {
      if (action !== "check") {
        const message = action === "apply"
          ? this.t("updatesConfirm")
          : this.t("updatesRollbackConfirm");
        const confirmed =
          this.confirm === undefined
            ? window.confirm(message)
            : await this.confirm({
                title: this.t("updatesTitle"),
                message,
                confirmText: action === "apply" ? this.t("updatesApply") : this.t("updatesRollback"),
                cancelText: this.i18n.t("common.cancel"),
                danger: action === "rollback",
              });
        if (!confirmed) return;
      }
      output.textContent = this.i18n.t("common.loading");
      const response = await api.post<Record<string, unknown>>(`/api/updates/${action}`, {
        component,
        url: component === "hermes" ? manifest.value.trim() : "",
      }, { timeoutSeconds: action === "check" ? 180 : 1900 });
      this.updateResult = response.ok
        ? prettyValue(response.value)
        : `${this.t("updatesError")}: ${response.error}`;
      output.textContent = this.updateResult;
      await this.refreshCurrent();
    };

    const waitSystemJob = async (): Promise<void> => {
      for (;;) {
        if (this.element === null) return;
        const job = await api.get<Record<string, unknown>>("/api/updates/system/job");
        if (!job.ok) {
          this.updateResult = `${this.t("updatesError")}: ${job.error}`;
          output.textContent = this.updateResult;
          return;
        }
        const payload = asRecord(job.value);
        const active = payload.active === true;
        const phase = asText(payload.phase);
        const percent = Math.max(0, Math.min(100, asNumber(payload.percent, 0)));
        output.textContent = `${phase || this.t("updatesTitle")} · ${Math.round(percent)}%`;
        if (active) {
          await new Promise((resolve) => window.setTimeout(resolve, 1500));
          continue;
        }
        const result = asRecord(payload.result);
        this.updateResult = Object.keys(result).length > 0
          ? prettyValue(result)
          : asText(payload.error) || this.t("updatesTitle");
        output.textContent = this.updateResult;
        await this.refreshCurrent();
        return;
      }
    };
    const runSystem = async (action: "check" | "apply" | "rollback" | "cancel"): Promise<void> => {
      if (action === "cancel") {
        const response = await api.post<Record<string, unknown>>("/api/updates/system/cancel", {});
        this.updateResult = response.ok ? this.bi("Отмена запрошена", "Cancellation requested") : `${this.t("updatesError")}: ${response.error}`;
        output.textContent = this.updateResult;
        return;
      }
      if (action !== "check") {
        const message = action === "apply"
          ? this.bi("Создать снапшот и обновить системные пакеты?", "Create a snapshot and update system packages?")
          : this.bi("Откатить систему к последнему снапшоту?", "Roll the system back to the last snapshot?");
        const confirmed = this.confirm === undefined
          ? window.confirm(message)
          : await this.confirm({
              title: this.bi("Системные обновления", "System updates"),
              message,
              confirmText: action === "apply" ? this.bi("Обновить", "Update") : this.bi("Откатить", "Roll back"),
              cancelText: this.i18n.t("common.cancel"),
              danger: action !== "apply",
            });
        if (!confirmed) return;
      }
      output.textContent = this.t("updatesTitle");
      const response = await api.post<Record<string, unknown>>(`/api/updates/system/${action}`, {},
        { timeoutSeconds: action === "check" ? 600 : 3700 });
      if (action === "apply" && response.ok) {
        await waitSystemJob();
        return;
      }
      this.updateResult = response.ok
        ? prettyValue(response.value)
        : `${this.t("updatesError")}: ${response.error}`;
      output.textContent = this.updateResult;
      await this.refreshCurrent();
    };

    const pendingCount = asNumber(system.pending_count, systemPending.length);
    const systemCard = this.iconCard(
      "layers",
      this.bi("Системные пакеты", "System packages"),
      h("p", { class: "settings-note", text: this.bi(
        "Обновление выполняется только после снапшота Timeshift. Если Timeshift не настроен, обновление отменяется.",
        "The update runs only after a Timeshift snapshot. If Timeshift is not configured, the update is cancelled.",
      ) }),
      h("div", { class: "ss-kv-grid ss-kv-grid--rows" },
        this.row(this.bi("Ожидает обновления", "Pending"), this.chip(String(pendingCount), pendingCount > 0 ? "warn" : "ok")),
        this.row(this.bi("Timeshift", "Timeshift"), this.chip(system.timeshift === true ? this.bi("готов", "ready") : this.bi("нет", "missing"), system.timeshift === true ? "ok" : "warn")),
        this.row(this.bi("Ключи pacman", "pacman keyring"), this.chip(keyring.ok === true ? `${asNumber(keyring.keys, 0)} ${this.bi("ключей", "keys")}` : this.bi("недоступны", "unavailable"), keyring.ok === true ? "ok" : "muted")),
        this.row(this.bi("Live-сеанс", "Live session"), this.chip(system.live === true ? this.bi("да", "yes") : this.bi("нет", "no"), system.live === true ? "warn" : "muted")),
      ),
      system.live === true
        ? h("p", { class: "settings-note", text: this.bi("В live-сеансе обновление системы отключено.", "System updates are disabled in the live session.") })
        : null,
      systemPending.length === 0
        ? h("p", { class: "settings-note", text: this.bi("Нет данных о пакетах. Нажмите «Проверить».", "No package data. Press Check.") })
        : h("div", { class: "model-list" }, ...systemPending.slice(0, 10).map((item) =>
            h("div", { class: "model-row" },
              h("div", { class: "model-copy" }, h("b", { text: asText(item.name) }), h("small", { text: asText(item.detail) }))))),
      h("div", { class: "custom-inline-actions" },
        h("button", {
          class: "secondary-button",
          text: this.t("updatesCheck"),
          attrs: { type: "button", ...(busy || system.live === true ? { disabled: "disabled" } : {}) },
          on: { click: () => void runSystem("check") },
        }),
        h("button", {
          class: "primary-button",
          text: this.bi("Обновить систему", "Update system"),
          attrs: { type: "button", ...(busy || system.live === true ? { disabled: "disabled" } : {}) },
          on: { click: () => void runSystem("apply") },
        }),
        h("button", {
          class: "secondary-button",
          text: this.t("updatesRollback"),
          attrs: { type: "button", ...(busy ? { disabled: "disabled" } : {}) },
          on: { click: () => void runSystem("rollback") },
        }),
        busy
          ? h("button", {
              class: "secondary-button",
              text: this.bi("Отменить", "Cancel"),
              attrs: { type: "button" },
              on: { click: () => void runSystem("cancel") },
            })
          : null,
        h("button", {
          class: "secondary-button",
          text: this.bi("Восстановить ключи", "Repair keyring"),
          attrs: { type: "button", ...(busy ? { disabled: "disabled" } : {}) },
          on: {
            click: () => {
              void api.post<Record<string, unknown>>("/api/updates/keyring", { action: "repair" }, { timeoutSeconds: 2400 })
                .then((response) => {
                  this.updateResult = response.ok ? prettyValue(response.value) : `${this.t("updatesError")}: ${response.error}`;
                  output.textContent = this.updateResult;
                  void this.refreshCurrent();
                });
            },
          },
        })),
      system.needs_reboot === true
        ? h("p", { class: "settings-note", text: this.bi("Требуется перезагрузка.", "A reboot is required.") })
        : null,
    );

    const buttons = (component: string): HTMLElement =>
      h(
        "div",
        { class: "custom-inline-actions" },
        h("button", {
          class: "secondary-button",
          text: this.t("updatesCheck"),
          attrs: { type: "button", ...(busy ? { disabled: "disabled" } : {}) },
          on: { click: () => void run(component, "check") },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("updatesApply"),
          attrs: { type: "button", ...(busy ? { disabled: "disabled" } : {}) },
          on: { click: () => void run(component, "apply") },
        }),
        h("button", {
          class: "secondary-button",
          text: this.t("updatesRollback"),
          attrs: { type: "button", ...(busy ? { disabled: "disabled" } : {}) },
          on: { click: () => void run(component, "rollback") },
        }),
      );

    const componentCard = (
      iconName: string,
      title: string,
      component: string,
      extra: (Node | string | null)[] = [],
    ): HTMLElement => {
      const info = asRecord(components[component]);
      const current = asText(info.current);
      const latest = asText(info.latest);
      const status = info.error
        ? h("p", { class: "settings-note ss-warn-note", text: `${this.t("updatesError")}: ${asText(info.error)}` })
        : null;
      return this.iconCard(
        iconName,
        title,
        h(
          "div",
          { class: "ss-kv-grid" },
          this.kvRow(this.t("updatesCurrent"), this.chip(current || "—", current !== "" ? "ok" : "muted")),
          this.kvRow(
            this.t("updatesLatest"),
            this.chip(latest || "—", latest !== "" && latest !== current ? "info" : "muted"),
          ),
        ),
        ...extra,
        status,
        buttons(component),
      );
    };

    replace(
      body,
      this.iconCard(
        "download",
        this.t("updatesTitle"),
        h("p", { class: "settings-note", text: this.t("updatesNote") }),
      ),
      componentCard("spark", this.t("updatesHermes"), "hermes", [
        this.row(this.t("updatesManifest"), manifest),
        h("div", { class: "ss-inline-status" },
          this.chip(
            `${this.bi("Служба", "Service")}: ${
              asRecord(components.hermes).running === true ? this.bi("запущена", "running") : this.bi("остановлена", "stopped")
            }`,
            asRecord(components.hermes).running === true ? "ok" : "muted",
          ),
          this.chip(
            `${this.t("updatesBackups")}: ${Array.isArray(asRecord(components.hermes).backups) ? (asRecord(components.hermes).backups as unknown[]).length : 0}`,
            "muted",
          ),
        ),
      ]),
      componentCard("chip", this.t("updatesLlama"), "llama", [
        h("div", { class: "ss-inline-status" },
          this.chip(
            `${this.bi("Служба", "Service")}: ${
              asRecord(components.llama).running === true ? this.bi("запущена", "running") : this.bi("остановлена", "stopped")
            }`,
            asRecord(components.llama).running === true ? "ok" : "muted",
          ),
        ),
      ]),
      componentCard("layers", this.t("updatesDomicile"), "domicile", [
        h("p", { class: "settings-note", text: this.t("updatesNeedsLogout") }),
      ]),
      systemCard,
      this.iconCard(
        "file",
        this.t("updatesLog"),
        this.updateResult === ""
          ? this.emptyState(
              "file",
              this.bi("Журнал пока пуст", "The log is empty"),
              this.bi(
                "Результаты проверок и обновлений появятся здесь.",
                "Results of checks and updates will appear here.",
              ),
              { compact: true },
            )
          : output,
      ),
    );
  }

  private async loadModels(body: HTMLElement): Promise<void> {
    const api = this.shellApi();
    const result = await api.get<Record<string, unknown>>("/api/models/status");
    if (!result.ok || result.value === null) {
      this.offlineState(body, {
        icon: "database",
        title: this.bi("Каталог моделей недоступен", "Model catalogue is unavailable"),
        hint: this.bi(
          "Сервер InfinityOS не вернул список моделей. Локальные файлы .gguf при этом остаются на диске.",
          "The InfinityOS server did not return the model catalogue. Local .gguf files stay on disk.",
        ),
        features: [
          {
            icon: "database",
            title: this.bi("Каталог моделей", "Model catalogue"),
            note: this.bi(
              "Языковые модели для llama.cpp и Hermes с описанием и размером.",
              "Language models for llama.cpp and Hermes with notes and sizes.",
            ),
          },
          {
            icon: "cloud",
            title: this.bi("Загрузка с SHA256", "SHA256-checked downloads"),
            note: this.bi(
              "Модели скачиваются в ~/Models с проверкой контрольной суммы.",
              "Models download into ~/Models with checksum verification.",
            ),
          },
          {
            icon: "mic",
            title: this.bi("Речь и распознавание", "Speech and recognition"),
            note: this.bi(
              "Голоса Piper и модели Whisper для локальной озвучки и диктовки.",
              "Piper voices and Whisper models for local speech and dictation.",
            ),
          },
        ],
        detail: result.error,
      });
      return;
    }
    const data = asRecord(result.value);
    const list = (value: unknown): Record<string, unknown>[] =>
      Array.isArray(value) ? (value as unknown[]).map(asRecord) : [];
    const catalog = list(data.catalog);
    const local = list(data.local);
    const speech = asRecord(data.speech);
    const speechModels = list(speech.models);
    const size = (bytes: number): string => {
      if (bytes <= 0) return "—";
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
      if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(0)} MB`;
      return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
    };
    const delay = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));
    const wait = async (kind: "gguf" | "speech", id: string): Promise<void> => {
      for (let attempt = 0; attempt < 240; attempt += 1) {
        await delay(900);
        const response = kind === "gguf"
          ? await api.get<Record<string, unknown>>(`/api/models/progress?id=${encodeURIComponent(id)}`)
          : await api.get<Record<string, unknown>>(`/api/speech/models/progress?id=${encodeURIComponent(id)}`);
        if (!response.ok) return;
        const value = asRecord(response.value);
        const job = kind === "gguf" ? asRecord(value.job) : asRecord(value.progress);
        const state = asText(job.state);
        if (state === "done" || state === "error" || state === "idle") return;
      }
    };
    const download = async (kind: "gguf" | "speech", id: string): Promise<void> => {
      const response = await api.post(
        kind === "gguf" ? "/api/models/download" : "/api/speech/models/download",
        { id },
      );
      if (!response.ok) { this.updateResult = `${this.bi("Ошибка", "Error")}: ${response.error}`; await this.refreshCurrent(); return; }
      await wait(kind, id);
      await this.refreshCurrent();
    };
    const apply = async (kind: "gguf" | "speech", id: string): Promise<void> => {
      const response = await api.post(
        kind === "gguf" ? "/api/models/apply" : "/api/speech/models/apply",
        { id },
      );
      this.updateResult = response.ok
        ? this.bi("Модель выбрана", "Model selected")
        : `${this.bi("Ошибка", "Error")}: ${response.error}`;
      await this.refreshCurrent();
    };
    const remove = async (id: string, title: string): Promise<void> => {
      if (this.confirm === undefined) return;
      const confirmed = await this.confirm({
        title: this.bi("Удалить модель?", "Delete model?"),
        message: this.bi(`Удалить «${title}»?`, `Delete “${title}”?`),
        confirmText: this.bi("Удалить", "Delete"),
        cancelText: this.bi("Отмена", "Cancel"),
        danger: true,
      });
      if (!confirmed) return;
      const response = await api.post("/api/models/delete", { id });
      if (!response.ok) { this.updateResult = response.error; await this.refreshCurrent(); return; }
      await this.refreshCurrent();
    };
    const progress = (job: Record<string, unknown>): HTMLElement | null => {
      const state = asText(job.state);
      if (state === "" || state === "idle") return null;
      const percent = Math.max(0, Math.min(100, asNumber(job.percent, 0)));
      return h("div", { class: "model-progress" },
        h("span", { style: { width: `${percent}%` } }),
        h("small", { text: state === "error" ? asText(job.error) : `${state} · ${percent}%` }));
    };
    const modelRow = (kind: "gguf" | "speech", entry: Record<string, unknown>): HTMLElement => {
      const id = asText(entry.id);
      const installed = entry.installed === true;
      const selected = entry.selected === true;
      const isTool = asText(entry.kind) === "tool";
      const job = asRecord(entry.job);
      return h("div", { class: "model-row" },
        h("div", { class: "model-copy" },
          h("b", { text: asText(entry.title) || id }),
          h("span", { text: asText(entry.note) || "" }),
          h("small", { text: `${size(asNumber(entry.size, 0))}${installed ? ` · ${this.bi("установлена", "installed")}` : ""}${selected ? ` · ${this.bi("выбрана", "selected")}` : ""}` }),
          progress(job)),
        h("div", { class: "model-actions" },
          installed
            ? (isTool
                ? h("span", { class: "settings-note", text: this.bi("готово", "ready") })
                : h("button", {
                    class: "secondary-button",
                    text: selected ? this.bi("Выбрана", "Selected") : this.bi("Выбрать", "Select"),
                    attrs: { type: "button", ...(selected ? { disabled: "disabled" } : {}) },
                    on: { click: () => void apply(kind, id) },
                  }))
            : h("button", {
                class: "primary-button",
                text: this.bi("Скачать", "Download"),
                attrs: { type: "button", ...(asText(job.state) === "downloading" ? { disabled: "disabled" } : {}) },
                on: { click: () => void download(kind, id) },
              }),
          kind === "gguf" && installed
            ? h("button", {
                class: "ghost-button",
                text: this.bi("Удалить", "Delete"),
                attrs: { type: "button" },
                on: { click: () => void remove(id, asText(entry.title) || id) },
              })
            : null),
      );
    };
    replace(
      body,
      this.iconCard(
        "database",
        this.bi("Каталог моделей AI", "AI model catalogue"),
        h("p", { class: "settings-note", text: this.bi(
          "Модели скачиваются с проверкой SHA256 в ~/Models. Выбранная модель используется llama.cpp и Hermes.",
          "Models are downloaded with SHA256 verification into ~/Models. The selected model is used by llama.cpp and Hermes.",
        ) }),
      ),
      this.iconCard(
        "spark",
        this.bi("Языковые модели", "Language models"),
        ...(catalog.length === 0
          ? [
              this.emptyState(
                "database",
                this.bi("Каталог моделей пуст", "The model catalogue is empty"),
                this.bi(
                  "Сервер не вернул доступные языковые модели. Попробуйте обновить позже.",
                  "The server returned no language models. Try refreshing later.",
                ),
                { compact: true },
              ),
            ]
          : catalog.map((entry) => modelRow("gguf", entry))),
      ),
      this.iconCard(
        "mic",
        this.bi("Голос и распознавание", "Speech and recognition"),
        h("p", { class: "settings-note", text: `${this.bi("Piper", "Piper")}: ${
          asText(speech.piper_bin) || this.bi("не установлен — скачайте ядро Piper", "not installed — download the Piper core")
        }` }),
        ...(speechModels.length === 0
          ? [
              this.emptyState(
                "mic",
                this.bi("Модели речи не найдены", "No speech models found"),
                this.bi(
                  "Установите Piper или Whisper в разделе AI-бекенды.",
                  "Install Piper or Whisper in the AI backends section.",
                ),
                { compact: true },
              ),
            ]
          : speechModels.map((entry) => modelRow("speech", entry))),
      ),
      this.iconCard(
        "folder",
        this.bi("Локальные файлы", "Local files"),
        local.length === 0
          ? this.emptyState(
              "folder",
              this.bi("В ~/Models пока нет .gguf", "No .gguf in ~/Models yet"),
              this.bi(
                "Скачанные или скопированные модели появятся в этом списке.",
                "Downloaded or copied models will appear in this list.",
              ),
              { compact: true },
            )
          : h("div", { class: "model-list" }, ...local.map((item) =>
              h("div", { class: "model-row" },
                h("div", { class: "model-copy" },
                  h("b", { text: asText(item.name) }),
                  h("small", { text: asText(item.path) })),
                this.chip(size(asNumber(item.size, 0)), "muted")))),
      ),
      this.updateResult === ""
        ? null
        : h("pre", { class: "system-output ss-result-toast", text: this.updateResult }),
    );
  }

  private async loadDisplay(body: HTMLElement): Promise<void> {
    const list = this.displays().filter((display) => display !== null && display !== undefined);
    const [systemText, userText] = await Promise.all([
      this.run(["sh", "-c", "cat /etc/infinityos/domicile.json 2>/dev/null || true"]),
      this.run(["sh", "-c", "cat ~/.config/infinityos/domicile/config.json 2>/dev/null || true"]),
    ]);
    let base: Record<string, unknown> = {};
    for (const text of [systemText, userText]) {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (parsed !== null && typeof parsed === "object") {
          base = { ...base, ...(parsed as Record<string, unknown>) };
        }
      } catch {
        // Keep the other config.
      }
    }
    const output = (
      base.output !== null && typeof base.output === "object" ? base.output : {}
    ) as Record<string, unknown>;
    const profiles = Array.isArray(output.profiles) ? output.profiles : [];
    const profile = profiles.find(
      (item): item is Record<string, unknown> =>
        item !== null &&
        typeof item === "object" &&
        Array.isArray((item as Record<string, unknown>).displays),
    );
    const rawPlacements = profile === undefined ? [] : (profile.displays as unknown[]);
    const placements = new Map<string, Record<string, unknown>>();
    for (const raw of rawPlacements) {
      if (raw === null || typeof raw !== "object") continue;
      const placement = raw as Record<string, unknown>;
      if (typeof placement.display === "string") placements.set(placement.display, placement);
    }
    const bindings: {
      name: string;
      enabled: HTMLInputElement;
      scale: HTMLSelectElement;
      rotation: HTMLSelectElement;
      x: HTMLInputElement;
      y: HTMLInputElement;
      hdr: HTMLInputElement | null;
      adaptive: HTMLInputElement | null;
      sdrWhite: HTMLInputElement | null;
    }[] = [];
    const rows = list.map((display) => {
      const placement = placements.get(display.name) ?? {};
      const position = Array.isArray(placement.position) ? placement.position : [];
      const positionX = typeof position[0] === "number" ? position[0] : display.x;
      const positionY = typeof position[1] === "number" ? position[1] : display.y;
      const enabled = this.toggleInput(
        this.t("displayEnabled"),
        placement.enabled !== false,
        () => undefined,
      );
      const scale = this.selectInput(
        [
          ["1", "1x"],
          ["1.25", "1.25x"],
          ["1.5", "1.5x"],
          ["1.75", "1.75x"],
          ["2", "2x"],
          ["2.5", "2.5x"],
          ["3", "3x"],
        ],
        String(placement.scale ?? display.scale ?? 1),
        () => undefined,
      );
      const rotation = this.selectInput(
        [
          ["normal", this.t("displayNormal")],
          ["rotate-90", "90°"],
          ["rotate-180", "180°"],
          ["rotate-270", "270°"],
        ],
        String(placement.transform ?? "normal"),
        () => undefined,
      );
      const x = this.field(String(positionX), "0");
      const y = this.field(String(positionY), "0");
      const hdrCapability = displayCapability(display.hdr);
      const adaptiveCapability = displayCapability(display.adaptiveSync);
      const hdr = hdrCapability === "unsupported"
        ? null
        : this.toggleInput(
            this.bi("HDR", "HDR"),
            placement.hdr === true,
            () => undefined,
          );
      const hdrBox = hdr === null
        ? null
        : hdr.querySelector("input") as HTMLInputElement | null;
      const adaptive = adaptiveCapability === "unsupported"
        ? null
        : this.toggleInput(
            this.bi("Adaptive Sync", "Adaptive sync"),
            placement.adaptive_sync === true,
            () => undefined,
          );
      const adaptiveBox = adaptive === null
        ? null
        : adaptive.querySelector("input") as HTMLInputElement | null;
      const sdrWhite = hdr === null
        ? null
        : this.field(
            String(
              typeof placement.sdr_white === "number"
                ? placement.sdr_white
                : display.sdrWhite ?? 203,
            ),
            "203",
          );
      if (sdrWhite !== null) {
        sdrWhite.type = "number";
        sdrWhite.min = "1";
        sdrWhite.max = "10000";
        sdrWhite.step = "1";
      }
      const syncSdrWhite = (): void => {
        if (sdrWhite !== null && hdrBox !== null) sdrWhite.disabled = !hdrBox.checked;
      };
      if (hdrBox !== null) hdrBox.addEventListener("change", syncSdrWhite);
      syncSdrWhite();
      const physical =
        display.modeWidth !== undefined &&
        display.modeHeight !== undefined &&
        display.modeWidth > 0 &&
        display.modeHeight > 0
          ? `${display.modeWidth}×${display.modeHeight}`
          : "—";
      const refresh =
        display.refreshMhz !== undefined && display.refreshMhz > 0
          ? ` @ ${(display.refreshMhz / 1000).toFixed(display.refreshMhz % 1000 === 0 ? 0 : 2)} Hz`
          : "";
      const baseWidth =
        display.modeWidth !== undefined && display.modeWidth > 0
          ? display.modeWidth
          : display.width * (display.scale ?? 1);
      const baseHeight =
        display.modeHeight !== undefined && display.modeHeight > 0
          ? display.modeHeight
          : display.height * (display.scale ?? 1);
      const logicalFor = (value: number): string =>
        `${Math.max(1, Math.round(baseWidth / value))}×${Math.max(1, Math.round(baseHeight / value))}`;
      const logical = h("span", {
        class: "custom-value",
        text: logicalFor(Number(scale.value) || 1),
      });
      scale.addEventListener("change", () => {
        logical.textContent = logicalFor(Number(scale.value) || 1);
      });
      bindings.push({
        name: display.name,
        enabled: enabled.querySelector("input") as HTMLInputElement,
        scale,
        rotation,
        x,
        y,
        hdr: hdrBox,
        adaptive: adaptiveBox,
        sdrWhite,
      });
      const enabledState = placement.enabled !== false;
      return h(
        "div",
        { class: "display-card" },
        h(
          "div",
          { class: "display-head" },
          h("span", { class: "ss-row-icon", attrs: { "aria-hidden": "true" } }, icon("monitor", 18)),
          h(
            "div",
            { class: "ss-row-copy" },
            h("b", { text: display.name }),
            h("span", {
              text: `${display.width}×${display.height}${display.scale !== undefined ? ` @ ${display.scale}x` : ""}${refresh} (${display.x}, ${display.y})`,
            }),
          ),
          this.chip(
            enabledState ? this.bi("Включён", "Enabled") : this.bi("Отключён", "Disabled"),
            enabledState ? "ok" : "muted",
          ),
        ),
        h(
          "div",
          { class: "display-grid" },
          this.row(this.t("displayPhysical"), h("span", { class: "ss-value-strong", text: physical })),
          this.row(this.t("displayLogical"), logical),
          this.row(this.t("displayScale"), scale),
          this.row(this.t("displayRotation"), rotation),
          this.row(`${this.t("displayPosition")} X`, x),
          this.row(`${this.t("displayPosition")} Y`, y),
          enabled,
          this.row(
            this.bi("HDR", "HDR"),
            hdr ??
              this.chip(this.bi("Не поддерживается", "Not supported"), "muted"),
          ),
          sdrWhite === null
            ? null
            : this.row(this.bi("SDR-белый, нит", "SDR white, nits"), sdrWhite),
          this.row(
            this.bi("Adaptive Sync", "Adaptive sync"),
            adaptive ??
              this.chip(this.bi("Не поддерживается", "Not supported"), "muted"),
          ),
        ),
      );
    });
    const result = h("pre", { class: "system-output", text: "" });
    const save = h("button", {
      class: "primary-button",
      text: this.t("displaySave"),
      on: {
        click: async () => {
          await this.saveDomicileProfiles(
            bindings.map((binding) => ({
              display: binding.name,
              enabled: binding.enabled.checked,
              scale: Number(binding.scale.value) || 1,
              transform: binding.rotation.value,
              position: [Number(binding.x.value) || 0, Number(binding.y.value) || 0],
              ...displayVideoConfig(
                binding.hdr === null ? undefined : binding.hdr.checked,
                binding.sdrWhite === null ? undefined : Number(binding.sdrWhite.value),
                binding.adaptive === null ? undefined : binding.adaptive.checked,
              ),
            })),
          );
          result.textContent = this.t("displayApplyNote");
        },
      },
    }) as HTMLButtonElement;
    const reset = h("button", {
      class: "secondary-button",
      text: this.t("displayReset"),
      on: {
        click: async () => {
          await this.saveDomicileProfiles(null);
          result.textContent = this.t("displayApplyNote");
        },
      },
    }) as HTMLButtonElement;
    if (rows.length === 0) {
      save.disabled = true;
      reset.disabled = true;
    }
    const range = h("input", {
      class: "slider",
      attrs: { type: "range", min: "1000", max: "6500", step: "100", value: "6500" },
    }) as HTMLInputElement;
    const value = h("span", { class: "custom-value", text: "6500K" });
    range.addEventListener("input", () => {
      value.textContent = `${range.value}K`;
      this.setColorTemperature?.(Number(range.value));
    });
    const colorDevices = await this.run([
      "sh",
      "-c",
      "colormgr get-devices 2>/dev/null | head -60 || true",
    ]);
    const displaysCard = this.iconCard(
      "monitor",
      this.bi("Подключённые дисплеи", "Connected displays"),
      ...(rows.length === 0
        ? [
            this.emptyState(
              "monitor",
              this.t("noMonitors"),
              this.bi(
                "Подключите монитор или проверьте, что графический сеанс Wayland запущен.",
                "Connect a display or check that the Wayland graphical session is running.",
              ),
            ),
          ]
        : rows),
      h("div", { class: "system-actions ss-action-row" }, save, reset),
      result,
      h("div", { class: "ss-note-stack" },
        h("p", { class: "settings-note", text: this.t("displayFixed") }),
        h("p", { class: "settings-note", text: this.t("displayApplyNote") }),
      ),
    );
    replace(
      body,
      displaysCard,
      this.iconCard(
        "moon",
        this.t("nightLight"),
        h(
          "div",
          { class: "system-slider ss-slider-row" },
          h("span", { class: "ss-slider-icon", attrs: { "aria-hidden": "true" } }, icon("sun", 16)),
          range,
          value,
        ),
        h("p", { class: "settings-note", text: this.t("displayNote") }),
      ),
      this.iconCard(
        "eye",
        this.t("colorProfiles"),
        colorDevices.trim() === ""
          ? this.emptyState(
              "thermometer",
              this.t("noDevices"),
              this.bi(
                "Утилита colormgr не вернула цветовые устройства. Профиль можно откалибровать вручную.",
                "The colormgr utility returned no colour devices. You can still calibrate a profile manually.",
              ),
              { compact: true },
            )
          : this.output(colorDevices),
        h(
          "div",
          { class: "system-actions" },
          this.action(this.t("calibrate"), ["gcm-calibrate"], undefined, "thermometer"),
          this.action(this.t("colorViewer"), ["gcm-viewer"], undefined, "eye"),
        ),
      ),
    );
  }

  private async saveDomicileProfiles(
    displays: Record<string, unknown>[] | null,
  ): Promise<void> {
    const systemText = await this.run([
      "sh",
      "-c",
      "cat /etc/infinityos/domicile.json 2>/dev/null || true",
    ]);
    const userText = await this.run([
      "sh",
      "-c",
      "cat ~/.config/infinityos/domicile/config.json 2>/dev/null || true",
    ]);
    let base: Record<string, unknown> = {};
    for (const text of [systemText, userText]) {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (parsed !== null && typeof parsed === "object") {
          base = { ...base, ...(parsed as Record<string, unknown>) };
        }
      } catch {
        // Keep the other config.
      }
    }
    const output = (
      base.output !== null && typeof base.output === "object" ? base.output : {}
    ) as Record<string, unknown>;
    const oldProfiles = Array.isArray(output.profiles)
      ? output.profiles.filter(
          (item): item is Record<string, unknown> => item !== null && typeof item === "object",
        )
      : [];
    if (displays === null || displays.length === 0) {
      // Reset only the profile this panel owns; a dock/portrait profile must
      // survive pressing Reset on the desk monitor.
      const remaining = oldProfiles.filter((item) => item.name !== "infinityos-settings");
      if (remaining.length > 0) output.profiles = remaining;
      else delete output.profiles;
    } else {
      const names = displays
        .map((display) => String(display.display))
        .sort()
        .join("|");
      const profileIndex = oldProfiles.findIndex((item) => {
        const list = Array.isArray(item.displays) ? item.displays : [];
        const itemNames = list
          .map((raw) =>
            raw !== null && typeof raw === "object"
              ? String((raw as Record<string, unknown>).display ?? "")
              : "",
          )
          .filter((name) => name !== "")
          .sort()
          .join("|");
        return itemNames === names;
      });
      const oldProfile = profileIndex >= 0 ? oldProfiles[profileIndex] : undefined;
      const oldDisplays = Array.isArray(oldProfile?.displays) ? oldProfile.displays : [];
      const preserved = new Map<string, Record<string, unknown>>();
      for (const raw of oldDisplays) {
        if (raw === null || typeof raw !== "object") continue;
        const placement = raw as Record<string, unknown>;
        if (typeof placement.display === "string") preserved.set(placement.display, placement);
      }
      const updated: Record<string, unknown> = {
        name: oldProfile?.name ?? "infinityos-settings",
        displays: displays.map((display) => ({
          ...preserved.get(String(display.display)),
          ...display,
        })),
      };
      if (profileIndex >= 0) oldProfiles[profileIndex] = updated;
      else oldProfiles.unshift(updated);
      output.profiles = oldProfiles;
    }
    base.output = output;
    const encoded = base64Utf8(JSON.stringify(base, null, 2));
    await this.run([
      "sh",
      "-c",
      `mkdir -p ~/.config/infinityos/domicile && printf %s ${shellQuote(encoded)} | base64 -d > ~/.config/infinityos/domicile/config.json`,
    ]);
  }

  private async loadSharing(body: HTMLElement): Promise<void> {
    const api = this.shellApi();
    const result = await api.get<Record<string, unknown>>("/api/sharing/status");
    if (!result.ok || result.value === null) {
      this.offlineState(body, {
        icon: "globe",
        title: this.bi("Общий доступ недоступен", "Sharing is unavailable"),
        hint: this.bi(
          "Не удалось получить состояние общего доступа от сервера InfinityOS. Локальный API при этом остаётся на 127.0.0.1.",
          "Could not read the sharing state from the InfinityOS server. The local API stays on 127.0.0.1.",
        ),
        features: [
          {
            icon: "globe",
            title: this.bi("Доступ по локальной сети", "LAN access"),
            note: this.bi(
              "Отдельный порт с адресами для подключения из браузера.",
              "A separate port with addresses for browser access.",
            ),
          },
          {
            icon: "lock",
            title: this.bi("Код доступа", "Access code"),
            note: this.bi(
              "Новый код можно сгенерировать в один клик.",
              "Generate a fresh access code in one click.",
            ),
          },
          {
            icon: "layers",
            title: this.bi("Модули приложений", "App modules"),
            note: this.bi(
              "Выбор приложений, доступных с других устройств.",
              "Choose which apps are reachable from other devices.",
            ),
          },
        ],
        detail: result.error || this.bi("Не удалось загрузить общий доступ.", "Could not load sharing."),
      });
      return;
    }
    const status = result.value;
    const enabled = status.enabled === true;
    const wholeShell = status.whole_shell === true;
    const running = status.running === true;
    const port = asNumber(status.port, 8788);
    const token = asText(status.token);
    const selected = new Set(
      Array.isArray(status.modules) ? status.modules.map((item) => asText(item)) : [],
    );
    const urls = Array.isArray(status.urls) ? status.urls.map((item) => asText(item)) : [];
    const error = asText(status.error);
    const portInput = this.field(String(port), "8788");
    portInput.type = "number";
    portInput.min = "1024";
    portInput.max = "65535";
    const enabledToggle = this.toggleInput(
      this.bi("Включить общий доступ", "Enable sharing"),
      enabled,
      () => undefined,
    );
    const wholeToggle = this.toggleInput(
      this.bi("Вся оболочка — полный доступ", "Whole shell — full access"),
      wholeShell,
      () => undefined,
    );
    const allBox = h("input", { class: "checkbox ss-checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
    allBox.checked = selected.has("all");
    const moduleRows = SHARING_MODULES.map((module) => {
      const box = h("input", { class: "checkbox ss-checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
      box.checked = allBox.checked || selected.has(module.id);
      return { module, box };
    });
    allBox.addEventListener("change", () => {
      for (const row of moduleRows) row.box.checked = allBox.checked;
    });
    for (const row of moduleRows) {
      row.box.addEventListener("change", () => {
        // "All" is a shortcut, not a sticky override: unchecking one module
        // must actually remove it from the saved list.
        allBox.checked = moduleRows.every((item) => item.box.checked);
      });
    }
    const checkRow = (label: string, box: HTMLInputElement): HTMLElement =>
      h(
        "label",
        { class: "setting-row ss-check-row" },
        h("span", { class: "setting-label", text: label }),
        h("div", { class: "setting-control" }, box),
      );
    const tokenInput = this.field(token, "");
    tokenInput.readOnly = true;
    const resultLine = h("p", { class: "settings-note", text: error });
    const copy = (value: string): void => {
      const write = navigator.clipboard?.writeText(value);
      if (write === undefined) {
        resultLine.textContent = this.bi("Не удалось скопировать", "Could not copy");
        return;
      }
      void write
        .then(() => {
          resultLine.textContent = this.bi("Скопировано", "Copied");
        })
        .catch(() => {
          resultLine.textContent = this.bi("Не удалось скопировать", "Could not copy");
        });
    };
    const save = h("button", {
      class: "primary-button",
      text: this.bi("Сохранить", "Save"),
      attrs: { type: "button" },
      on: {
        click: async () => {
          const modules = allBox.checked
            ? ["all"]
            : moduleRows.filter((row) => row.box.checked).map((row) => row.module.id);
          const enabledBox = enabledToggle.querySelector("input") as HTMLInputElement | null;
          const wholeBox = wholeToggle.querySelector("input") as HTMLInputElement | null;
          const saved = await api.post<Record<string, unknown>>(
            "/api/sharing/settings/save",
            {
              enabled: enabledBox?.checked === true,
              port: Number(portInput.value) || 8788,
              modules,
              whole_shell: wholeBox?.checked === true,
            },
          );
          if (!saved.ok || saved.value === null) {
            resultLine.textContent = saved.error;
            return;
          }
          if (saved.value.ok === false) {
            resultLine.textContent = asText(saved.value.error) || this.bi(
              "Не удалось сохранить",
              "Could not save",
            );
            return;
          }
          resultLine.textContent = this.bi("Сохранено", "Saved");
          await this.refreshCurrent();
        },
      },
    });
    const regenerate = h("button", {
      class: "secondary-button",
      text: this.bi("Новый код", "New code"),
      attrs: { type: "button" },
      on: {
        click: async () => {
          const changed = await api.post<Record<string, unknown>>(
            "/api/sharing/regenerate",
            {},
          );
          if (!changed.ok) {
            resultLine.textContent = changed.error;
            return;
          }
          await this.refreshCurrent();
        },
      },
    });
    const urlRows = urls.length === 0
      ? [
          h("p", {
            class: "empty",
            text: this.bi(
              "Включите общий доступ, чтобы получить адрес.",
              "Enable sharing to get an address.",
            ),
          }),
        ]
      : urls.map((url) =>
          h(
            "div",
            { class: "sharing-url" },
            h("code", { text: url }),
            h("button", {
              class: "secondary-button",
              text: this.bi("Копировать", "Copy"),
              attrs: { type: "button" },
              on: { click: () => copy(url) },
            }),
          ),
        );
    replace(
      body,
      this.iconCard(
        "globe",
        this.bi("Общий доступ", "Sharing"),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Локальный API остаётся на 127.0.0.1. Наружу открывается только отдельный порт с выбранными модулями и кодом доступа.",
            "The local API stays on 127.0.0.1. Only a separate port with the selected modules and an access code is exposed.",
          ),
        }),
        enabledToggle,
        this.row(this.bi("Порт", "Port"), portInput),
        this.row(
          this.bi("Состояние", "Status"),
          this.chip(
            running
              ? this.bi("Работает", "Running")
              : this.bi("Выключен", "Stopped"),
            running ? "ok" : "muted",
          ),
        ),
      ),
      this.iconCard(
        "layers",
        this.bi("Модули", "Modules"),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Выберите, что будет доступно по локальной сети. «Все модули» открывает перечисленные приложения, но не системные команды.",
            "Choose what is available on the LAN. All modules opens the listed apps, not the system commands.",
          ),
        }),
        h("div", { class: "ss-check-all" },
          checkRow(this.bi("Все модули", "All modules"), allBox),
        ),
        h(
          "div",
          { class: "ss-check-grid" },
          ...moduleRows.map((row) =>
            checkRow(this.bi(row.module.ru, row.module.en), row.box),
          ),
        ),
        wholeToggle,
        h("p", {
          class: "settings-note",
          text: this.bi(
            "«Вся оболочка» открывает полный доступ, включая настройки и системные действия. Используйте только в доверенной сети.",
            "Whole shell exposes full access, including settings and system actions. Use it only on a trusted network.",
          ),
        }),
      ),
      this.iconCard(
        "lock",
        this.bi("Подключение", "Connection"),
        this.row(this.bi("Код доступа", "Access code"), tokenInput),
        h("div", { class: "system-actions" }, save, regenerate),
        ...urlRows,
        resultLine,
      ),
    );
  }

  /**
   * Read the Wi-Fi cache without forcing a scan on every open.  Repeated
   * `--rescan yes` calls interrupt some adapters and drop the active link.
   * The first open after 30 s, or an explicit Scan button, refreshes it.
   */
  private async readWifiList(force = false): Promise<string> {
    const scan = force || Date.now() - this.wifiScanAt > 30_000;
    if (scan) this.wifiScanAt = Date.now();
    const raw = await this.command([
      "nmcli",
      "-t",
      "-f",
      "IN-USE,SSID,SIGNAL,SECURITY",
      "dev",
      "wifi",
      "list",
      "--rescan",
      scan ? "yes" : "no",
    ]);
    if (raw.trim() === "" && !scan) return this.readWifiList(true);
    return raw;
  }

  private async loadNetwork(body: HTMLElement): Promise<void> {
    const [status, wifi, connections, active, firewall, connectivity, modems] = await Promise.all([
      this.command(["nmcli", "device", "status"]),
      this.readWifiList(),
      this.command(["nmcli", "-t", "-f", "NAME,TYPE,DEVICE,AUTOCONNECT", "connection", "show"]),
      this.command(["nmcli", "-t", "-f", "NAME", "connection", "show", "--active"]),
      this.command(["systemctl", "is-active", "nftables"]),
      this.command(["nmcli", "networking", "connectivity", "check"]),
      this.command(["mmcli", "-L"]),
    ]);
    const activeNames = new Set(active.split("\n").map((line) => line.trim()).filter((line) => line !== ""));
    const activeName = [...activeNames][0] ?? "";
    const ipv4Text =
      activeName === ""
        ? ""
        : await this.command([
            "nmcli",
            "-t",
            "-f",
            "ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns",
            "connection",
            "show",
            activeName,
          ]);
    const ipv4Values = new Map<string, string>();
    for (const line of ipv4Text.split("\n")) {
      const fields = nmcliFields(line);
      const key = fields[0] ?? "";
      if (key !== "") ipv4Values.set(key, fields.slice(1).join(":"));
    }
    const networks = parseWifiList(wifi, true);
    const networkRows = networks
      .slice(0, 24)
      .map((network) =>
        h(
          "button",
          {
            class: `system-row clickable ss-wifi-row ${network.active ? "selected" : ""}`.trim(),
            attrs: { type: "button" },
            on: {
              click: () => {
                if (network.active) return;
                void this.connectWifiPrompt(network.ssid, network.security);
              },
            },
          },
          icon(network.active ? "check" : "wifi", 18),
          h(
            "div",
            { class: "ss-row-copy" },
            h("b", { text: network.ssid }),
            h("span", {
              text: wifiNeedsPassword(network.security)
                ? network.security
                : this.bi("Открытая сеть", "Open network"),
            }),
          ),
          this.chip(`${network.signal}%`, network.active ? "ok" : "muted"),
        ),
      );
    const typeLabel = (value: string): string => {
      const lower = value.toLowerCase();
      if (lower === "" || lower === "--") return "";
      if (/802-11-wireless|wireless|wifi/.test(lower)) return "Wi-Fi";
      if (/802-3-ethernet|ethernet/.test(lower)) return "Ethernet";
      if (/wireguard/.test(lower)) return "WireGuard";
      if (/vpn/.test(lower)) return "VPN";
      if (/bluetooth/.test(lower)) return "Bluetooth";
      if (/gsm|cdma|wwan|mobile/.test(lower)) return this.bi("Мобильная сеть", "Mobile");
      if (/loopback/.test(lower)) return "Loopback";
      return value;
    };
    const connectionRows = connections
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .map((line) => {
        const [name = "", type = "", device = "", autoconnect = "yes"] = nmcliFields(line);
        if (name === "") return null;
        const isActive = activeNames.has(name);
        const autoConnect = this.toggleInput(
          this.bi("Автоподключение", "Auto-connect"),
          autoconnect === "yes",
          (checked) => {
            void this.command([
              "nmcli",
              "connection",
              "modify",
              name,
              "connection.autoconnect",
              checked ? "yes" : "no",
            ]);
          },
        );
        const forget = h("button", {
          class: "secondary-button danger",
          text: this.bi("Забыть", "Forget"),
          on: {
            click: async () => {
              const confirmed = this.confirm === undefined
                ? window.confirm(this.bi(
                    `Удалить сохранённое подключение «${name}»?`,
                    `Forget the saved connection “${name}”?`,
                  ))
                : await this.confirm({
                    title: this.bi("Забыть подключение", "Forget connection"),
                    message: name,
                    detail: this.bi(
                      "Профиль будет удалён. Подключиться снова можно будет после ввода пароля.",
                      "The profile will be removed. You can connect again by entering the password.",
                    ),
                    confirmText: this.bi("Забыть", "Forget"),
                    cancelText: this.i18n.t("common.cancel"),
                    danger: true,
                  });
              if (!confirmed) return;
              await this.command(["nmcli", "connection", "delete", name]);
              await this.refreshCurrent();
            },
          },
        });
        return h(
          "div",
          { class: "system-device ss-device-card" },
          icon(
            type.includes("vpn") || type.includes("wireguard")
              ? "lock"
              : type.includes("wireless")
                ? "wifi"
                : "globe",
            18,
          ),
          h(
            "div",
            { class: "system-device-text" },
            h("b", { text: name }),
            h("span", {
              text: `${typeLabel(type)}${device !== "" ? ` · ${device}` : ""}`,
            }),
            isActive
              ? h("div", { class: "system-chips" }, this.chip(this.t("activeConnection"), "ok"))
              : null,
          ),
          h(
            "div",
            { class: "system-device-actions" },
            h("button", {
              class: "secondary-button",
              attrs: { type: "button" },
              text: isActive ? this.t("disconnect") : this.t("connect"),
              on: {
                click: async () => {
                  await this.command(["nmcli", "connection", isActive ? "down" : "up", name]);
                  await this.refreshCurrent();
                },
              },
            }),
            autoConnect,
            forget,
          ),
        );
      })
      .filter((row): row is HTMLElement => row !== null);
    const method = this.selectInput(
      [
        ["auto", this.t("auto")],
        ["manual", this.t("manual")],
      ],
      ipv4Values.get("ipv4.method") ?? "auto",
      () => undefined,
    );
    const addresses = this.field(ipv4Values.get("ipv4.addresses") ?? "", "192.168.1.10/24");
    const gateway = this.field(ipv4Values.get("ipv4.gateway") ?? "", "192.168.1.1");
    const dns = this.field(ipv4Values.get("ipv4.dns") ?? "", "1.1.1.1,8.8.8.8");
    const applyNetwork = h("button", {
      class: "secondary-button",
      text: this.t("applyNetwork"),
      on: {
        click: async () => {
          if (activeName === "") return;
          const argv = ["nmcli", "connection", "modify", activeName, "ipv4.method", method.value];
          if (method.value === "manual") {
            if (addresses.value.trim() !== "") argv.push("ipv4.addresses", addresses.value.trim());
            if (gateway.value.trim() !== "") argv.push("ipv4.gateway", gateway.value.trim());
          }
          if (dns.value.trim() !== "") argv.push("ipv4.dns", dns.value.trim());
          await this.run(argv);
          await this.command(["nmcli", "connection", "up", activeName]);
          await this.refreshCurrent();
        },
      },
    });
    const password = h("input", {
      class: "shortcut-input",
      attrs: { type: "password", placeholder: this.t("password") },
    }) as HTMLInputElement;
    const ssid = h("input", {
      class: "shortcut-input",
      attrs: { type: "text", placeholder: this.t("networkName") },
    }) as HTMLInputElement;
    const proxyText = await this.run([
      "sh",
      "-c",
      "cat ~/.config/environment.d/99-infinityos-proxy.conf 2>/dev/null || true",
    ]);
    const proxyValue = (key: string): string => {
      const match = new RegExp(`^${key}=(.+)$`, "m").exec(proxyText);
      return match?.[1] ?? "";
    };
    const httpProxy = this.field(proxyValue("http_proxy"), "http://proxy:8080");
    const httpsProxy = this.field(proxyValue("https_proxy"), "https://proxy:8080");
    const socksProxy = this.field(proxyValue("all_proxy"), "socks5://proxy:1080");
    const noProxy = this.field(proxyValue("no_proxy"), "localhost,127.0.0.1");
    const proxyResult = h("pre", { class: "system-output", text: "" });
    const saveProxy = h("button", {
      class: "secondary-button",
      text: this.t("saveProxy"),
      on: {
        click: async () => {
          const lines = [
            `http_proxy=${httpProxy.value.trim()}`,
            `https_proxy=${httpsProxy.value.trim()}`,
            `all_proxy=${socksProxy.value.trim()}`,
            `no_proxy=${noProxy.value.trim()}`,
          ].filter((line) => !line.endsWith("="));
          proxyResult.textContent = await this.run([
            "sh",
            "-c",
            `mkdir -p ~/.config/environment.d && printf '%s\\n' ${lines.map(shellQuote).join(" ")} > ~/.config/environment.d/99-infinityos-proxy.conf && echo saved`,
          ]);
        },
      },
    });
    const entSsid = this.field("", "eduroam");
    const entUser = this.field("", "user@example.com");
    const entPassword = h("input", {
      class: "shortcut-input",
      attrs: { type: "password", placeholder: this.t("enterprisePassword") },
    }) as HTMLInputElement;
    const entDomain = this.field("", "example.com");
    const entResult = h("pre", { class: "system-output", text: "" });
    const entConnect = h("button", {
      class: "secondary-button",
      text: this.t("enterpriseConnect"),
      on: {
        click: async () => {
          const target = entSsid.value.trim();
          if (target === "") return;
          await this.command(["nmcli", "connection", "delete", target]);
          const argv = [
            "nmcli",
            "connection",
            "add",
            "type",
            "wifi",
            "con-name",
            target,
            "ifname",
            "*",
            "ssid",
            target,
            "wifi-sec.key-mgmt",
            "wpa-eap",
            "802-1x.eap",
            "peap",
            "802-1x.phase2-auth",
            "mschapv2",
            "802-1x.identity",
            entUser.value.trim(),
            "802-1x.password",
            entPassword.value,
          ];
          if (entDomain.value.trim() !== "") {
            argv.push("802-1x.domain-suffix-match", entDomain.value.trim());
          }
          let output = await this.run(argv);
          output += await this.command(["nmcli", "connection", "up", target]);
          entResult.textContent = output.trim();
        },
      },
    });
    const networkExtra = await this.shellApi().get<Record<string, unknown>>(
      "/api/system/network/extra",
    );
    const vpnItems = networkExtra.ok && networkExtra.value !== null &&
      Array.isArray(networkExtra.value.vpn)
      ? (networkExtra.value.vpn as unknown[]).map(asRecord)
      : [];
    const vpnRows = vpnItems.map((item) => {
      const name = asText(item.name);
      const isActive = activeNames.has(name);
      return h(
        "div",
        { class: "system-device ss-device-card" },
        icon("lock", 18),
        h(
          "div",
          { class: "system-device-text" },
          h("b", { text: name }),
          h("span", {
            text: [typeLabel(asText(item.type)), asText(item.device)].filter((part) => part !== "").join(" · "),
          }),
          isActive
            ? h("div", { class: "system-chips" }, this.chip(this.t("activeConnection"), "ok"))
            : null,
        ),
        h(
          "div",
          { class: "system-device-actions" },
          h("button", {
            class: "secondary-button",
            attrs: { type: "button" },
            text: isActive ? this.t("disconnect") : this.t("connect"),
            on: {
              click: async () => {
                await this.shellApi().post("/api/system/network/extra", {
                  action: "vpn",
                  name,
                  up: !isActive,
                });
                await this.refreshCurrent();
              },
            },
          }),
        ),
      );
    });
    const modemItems = networkExtra.ok && networkExtra.value !== null &&
      asRecord(networkExtra.value.modems) !== undefined &&
      Array.isArray(asRecord(networkExtra.value.modems).items)
      ? (asRecord(networkExtra.value.modems).items as unknown[]).map(asRecord)
      : [];
    const modemRows = modemItems.map((item) => {
      const id = asText(item.id);
      const connected = item.connection === true;
      const stateRaw = asText(item.state);
      const stateKey = stateRaw.toLowerCase();
      const stateLabel =
        stateKey === "registered"
          ? this.bi("Зарегистрирован", "Registered")
          : stateKey === "searching"
            ? this.bi("Поиск сети", "Searching")
            : stateKey === "enabled"
              ? this.bi("Готов", "Ready")
              : stateKey === "disabled"
                ? this.bi("Отключён", "Disabled")
                : stateKey === "connected"
                  ? this.bi("Подключён", "Connected")
                  : stateKey === "disconnected"
                    ? this.bi("Отключён", "Disconnected")
                    : stateRaw;
      return h(
        "div",
        { class: "system-device ss-device-card" },
        icon("globe", 18),
        h(
          "div",
          { class: "system-device-text" },
          h("b", { text: asText(item.operator) || `Modem ${id}` }),
          h("span", {
            text: [
              stateLabel,
              asText(item.signal) ? `${asText(item.signal)}%` : "",
              asText(item.access),
            ].filter((part) => part !== "").join(" · "),
          }),
          connected
            ? h("div", { class: "system-chips" }, this.chip(this.t("connected"), "ok"))
            : null,
        ),
        h(
          "div",
          { class: "system-device-actions" },
          h("button", {
            class: "secondary-button",
            attrs: { type: "button" },
            text: connected ? this.t("disconnect") : this.t("connect"),
            on: {
              click: async () => {
                let apn = asText(item.apn);
                if (!connected) {
                  const answer = this.prompt === undefined
                    ? window.prompt("APN", apn)
                    : await this.prompt({
                        title: this.bi("Мобильная сеть", "Mobile broadband"),
                        message: this.bi("APN оператора", "Operator APN"),
                        value: apn,
                        placeholder: "internet",
                        confirmText: this.t("connect"),
                        cancelText: this.t("cancel"),
                      });
                  if (answer === null || answer.trim() === "") return;
                  apn = answer;
                }
                await this.shellApi().post("/api/system/network/extra", {
                  action: "modem",
                  id,
                  modem_action: connected ? "disconnect" : "connect",
                  apn: apn?.trim() ?? "",
                });
                await this.refreshCurrent();
              },
            },
          }),
        ),
      );
    });
    const mobileRows = connections
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .map((line) => {
        const [name = "", type = "", device = ""] = line.split(":");
        return { name, type, device };
      })
      .filter((row) => /gsm|cdma|wwan|mobile/i.test(row.type))
      .map((row) => {
        const isActive = activeNames.has(row.name);
        return h(
          "div",
          { class: "system-device ss-device-card" },
          icon("globe", 18),
          h(
            "div",
            { class: "system-device-text" },
            h("b", { text: row.name }),
            h("span", { text: [row.type, row.device].filter((part) => part !== "").join(" · ") }),
          ),
          h(
            "div",
            { class: "system-device-actions" },
            h("button", {
              class: "secondary-button",
              attrs: { type: "button" },
              text: isActive ? this.t("disconnect") : this.t("connect"),
              on: {
                click: async () => {
                  await this.command(["nmcli", "connection", isActive ? "down" : "up", row.name]);
                  await this.refreshCurrent();
                },
              },
            }),
          ),
        );
      });
    if (this.body !== body) return;
    const interfaceLines = status
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const interfaceRows = interfaceLines
      .filter((line, index) => !(index === 0 && /^DEVICE\b/i.test(line)))
      .map((line) => {
        const parts = line.split(/\s+/);
        const device = parts[0] ?? "";
        const type = parts[1] ?? "";
        const state = parts[2] ?? "";
        const connection = parts.slice(3).join(" ");
        const stateKey = state.toLowerCase();
        const tone: ChipTone =
          stateKey === "connected"
            ? "ok"
            : /connecting|unavailable/.test(stateKey)
              ? "warn"
              : "muted";
        const stateText =
          stateKey === "connected"
            ? this.bi("Подключено", "Connected")
            : stateKey === "disconnected"
              ? this.bi("Отключено", "Disconnected")
              : stateKey === "unavailable"
                ? this.bi("Недоступно", "Unavailable")
                : stateKey === "unmanaged"
                  ? this.bi("Не управляется", "Unmanaged")
                  : stateKey === "connecting"
                    ? this.bi("Подключение…", "Connecting…")
                    : state !== ""
                      ? state
                      : this.bi("неизвестно", "unknown");
        const iconName = /wifi|wireless/i.test(type)
          ? "wifi"
          : /ethernet/i.test(type)
            ? "ethernet"
            : "globe";
        return h(
          "div",
          { class: "system-row ss-interface-row" },
          h("span", { class: "ss-row-icon", attrs: { "aria-hidden": "true" } }, icon(iconName, 16)),
          h(
            "div",
            { class: "ss-row-copy" },
            h(
              "b",
              { text: type !== "" ? `${device} · ${type === "wifi" ? "Wi-Fi" : type}` : device },
            ),
            h("span", {
              text:
                connection === "" || connection === "--"
                  ? this.bi("Без активного подключения", "No active connection")
                  : connection,
            }),
          ),
          this.chip(stateText, state !== "" ? tone : "muted"),
        );
      });
    const firewallState = firewall.trim();
    const firewallChip = /^active/i.test(firewallState)
      ? this.chip(this.bi("Активен", "Active"), "ok")
      : firewallState === ""
        ? this.chip(this.bi("Нет данных", "No data"), "muted")
        : this.chip(this.bi("Выключен", "Inactive"), "muted");
    const connectivityValue = connectivity.trim().toLowerCase();
    const connectivityChip =
      connectivityValue === "full"
        ? this.chip(this.bi("Полный доступ", "Full access"), "ok")
        : /limited|portal/.test(connectivityValue)
          ? this.chip(this.bi("Ограниченный доступ", "Limited access"), "warn")
          : connectivityValue === "none"
            ? this.chip(this.bi("Нет подключения", "No connection"), "danger")
            : this.chip(this.bi("Нет данных", "No data"), "muted");
    replace(
      body,
      this.iconCard(
        "ethernet",
        this.t("interfaces"),
        ...(interfaceRows.length === 0
          ? [
              this.emptyState(
                "wifiOff",
                this.bi("Сетевые интерфейсы не найдены", "No network interfaces found"),
                this.bi(
                  "NetworkManager не вернул список устройств. Проверьте службу NetworkManager.",
                  "NetworkManager returned no devices. Check that the NetworkManager service is running.",
                ),
                { compact: true },
              ),
            ]
          : interfaceRows),
        status.trim() === ""
          ? null
          : h(
              "details",
              { class: "ss-details" },
              h("summary", { text: this.bi("Вывод nmcli", "nmcli output") }),
              this.output(status),
            ),
      ),
      this.iconCard(
        "layers",
        this.t("savedConnections"),
        activeName === ""
          ? null
          : h("p", {
              class: "settings-note",
              text: `${this.t("activeConnection")}: ${activeName}`,
            }),
        ...(connectionRows.length === 0
          ? [
              this.emptyState(
                "wifiOff",
                this.t("noActiveConnection"),
                this.bi(
                  "Сохранённые подключения появятся здесь после первого подключения к сети.",
                  "Saved connections will appear here after your first network connection.",
                ),
                { compact: true },
              ),
            ]
          : connectionRows),
      ),
      this.iconCard(
        "globe",
        this.t("ipv4"),
        ...(activeName === ""
          ? [
              this.emptyState(
                "globe",
                this.t("noActiveConnection"),
                this.bi(
                  "Подключитесь к сети, чтобы изменить метод, адреса, шлюз и DNS.",
                  "Connect to a network to change the method, addresses, gateway and DNS.",
                ),
                { compact: true },
              ),
            ]
          : [
              this.row(this.t("method"), method),
              this.row(this.t("addresses"), addresses),
              this.row(this.t("gateway"), gateway),
              this.row(this.t("dnsServers"), dns),
              h("div", { class: "system-actions" }, applyNetwork),
            ]),
      ),
      this.iconCard(
        "wifi",
        this.t("wifi"),
        h(
          "div",
          { class: "system-actions ss-action-row" },
          this.action(this.t("wifiOn"), ["sh", "-c", "rfkill unblock wifi 2>/dev/null; nmcli radio wifi on"], () => void this.loadNetwork(body), "wifi"),
          this.action(this.t("wifiOff"), ["nmcli", "radio", "wifi", "off"], () => void this.loadNetwork(body), "wifiOff"),
          h(
            "button",
            {
              class: "secondary-button",
              attrs: { type: "button" },
              on: {
                click: () => {
                  this.wifiScanAt = 0;
                  void this.loadNetwork(body);
                },
              },
            },
            icon("refresh", 14),
            h("span", { text: this.bi("Сканировать", "Scan") }),
          ),
        ),
        ...(networkRows.length === 0
          ? [
              this.emptyState(
                "wifi",
                this.t("noNetworks"),
                this.bi(
                  "Нажмите «Сканировать», чтобы найти сети рядом, или подключитесь к скрытой сети ниже.",
                  "Press Scan to look for nearby networks, or join a hidden network below.",
                ),
                { compact: true },
              ),
            ]
          : networkRows),
        h(
          "div",
          { class: "rule-add ss-inline-form" },
          ssid,
          this.passwordField(password),
          h("button", {
            class: "secondary-button",
            attrs: { type: "button" },
            text: this.t("connect"),
            on: { click: () => void this.connectWifi(ssid.value, password.value) },
          }),
          h("button", {
            class: "secondary-button",
            attrs: { type: "button" },
            text: this.t("hiddenNetwork"),
            on: { click: () => void this.connectHiddenWifi(ssid.value, password.value) },
          }),
        ),
      ),
      this.iconCard(
        "lock",
        this.t("wifiEnterprise"),
        this.row(this.t("enterpriseSsid"), entSsid),
        this.row(this.t("enterpriseUser"), entUser),
        this.row(this.t("enterprisePassword"), this.passwordField(entPassword)),
        this.row(this.t("enterpriseDomain"), entDomain),
        h(
          "div",
          { class: "system-actions" },
          entConnect,
          this.action(this.t("networkEditor"), ["nm-connection-editor"], undefined, "settings"),
        ),
        entResult,
        h("p", { class: "settings-note", text: this.t("enterpriseHint") }),
      ),
      this.iconCard(
        "shield",
        this.t("firewall"),
        this.row(this.bi("Статус", "Status"), firewallChip),
        h(
          "div",
          { class: "system-actions" },
          this.action(this.t("powerOn"), ["pkexec", "systemctl", "enable", "--now", "nftables"], () => void this.refreshCurrent(), "shield"),
          this.action(this.t("powerOff"), ["pkexec", "systemctl", "disable", "--now", "nftables"], () => void this.refreshCurrent()),
        ),
      ),
      this.iconCard(
        "globe",
        this.t("connectivity"),
        this.row(this.bi("Состояние сети", "Network status"), connectivityChip),
        h(
          "div",
          { class: "system-actions" },
          this.action(this.t("captivePortal"), [
            "xdg-open",
            "http://nmcheck.gnome.org/check_network_status.txt",
          ], undefined, "external"),
        ),
      ),
      this.iconCard(
        "lock",
        this.bi("VPN", "VPN"),
        ...(vpnRows.length === 0
          ? [
              this.emptyState(
                "lock",
                this.bi("VPN-подключений нет.", "No VPN connections."),
                this.bi(
                  "Импортируйте профиль OpenVPN или WireGuard, чтобы подключиться.",
                  "Import an OpenVPN or WireGuard profile to connect.",
                ),
                { compact: true },
              ),
            ]
          : vpnRows),
        h(
          "div",
          { class: "system-actions" },
          h(
            "button",
            {
              class: "secondary-button",
              attrs: { type: "button" },
              on: {
                click: async () => {
                  const picked = (await this.run([
                    "zenity",
                    "--file-selection",
                    "--title=VPN profile",
                  ])).trim();
                  if (picked === "") return;
                  const result = await this.shellApi().post<Record<string, unknown>>(
                    "/api/system/network/extra",
                    { action: "vpn-import", path: picked },
                  );
                  if (this.body !== null) {
                    this.body.prepend(
                      this.card(
                        this.bi("Импорт VPN", "VPN import"),
                        this.output(
                          result.ok ? JSON.stringify(result.value ?? {}) : result.error,
                        ),
                      ),
                    );
                  }
                  await this.refreshCurrent();
                },
              },
            },
            icon("upload", 14),
            h("span", { text: this.bi("Импортировать VPN…", "Import VPN…") }),
          ),
        ),
      ),
      this.iconCard(
        "globe",
        this.t("mobileBroadband"),
        ...(modemRows.length === 0 && mobileRows.length === 0
          ? [
              this.emptyState(
                "globe",
                this.bi("Модемы не найдены.", "No modems found."),
                this.bi(
                  "Подключите USB-модем или SIM-карту — устройство появится в этом списке.",
                  "Connect a USB modem or SIM card and it will appear in this list.",
                ),
                { compact: true },
              ),
            ]
          : [...modemRows, ...mobileRows]),
        modems.trim() === ""
          ? null
          : h(
              "details",
              { class: "ss-details" },
              h("summary", { text: this.bi("Вывод mmcli", "mmcli output") }),
              this.output(modems),
            ),
      ),
      this.iconCard(
        "swap",
        this.t("proxy"),
        this.row(this.t("httpProxy"), httpProxy),
        this.row(this.t("httpsProxy"), httpsProxy),
        this.row(this.t("socksProxy"), socksProxy),
        this.row(this.t("noProxy"), noProxy),
        h("div", { class: "system-actions" }, saveProxy),
        proxyResult,
        h("p", { class: "settings-note", text: this.t("proxyHint") }),
      ),
    );
  }

  private async connectWifiPrompt(ssid: string, security: string): Promise<void> {
    const secured = wifiNeedsPassword(security);
    if (!secured) {
      await this.connectWifi(ssid, "");
      return;
    }
    if (this.prompt !== undefined) {
      const answer = await this.prompt({
        title: this.bi("Подключение к Wi-Fi", "Connect to Wi-Fi"),
        message: this.bi(`Введите пароль для сети «${ssid}»`, `Enter the password for “${ssid}”`),
        placeholder: this.t("password"),
        password: true,
        confirmText: this.t("connect"),
        cancelText: this.bi("Отмена", "Cancel"),
      });
      if (answer === null || answer === "") return;
      await this.connectWifi(ssid, answer);
      return;
    }
    const fallback = window.prompt(`Wi-Fi: ${ssid}`, "");
    if (fallback === null || fallback === "") return;
    await this.connectWifi(ssid, fallback);
  }

  private async waitForWifi(ssid: string): Promise<boolean> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const raw = await this.command([
        "nmcli",
        "-t",
        "-f",
        "ACTIVE,SSID",
        "device",
        "wifi",
        "--rescan",
        "no",
      ]);
      if (wifiIsConnected(raw, ssid)) return true;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  }

  private async connectHiddenWifi(ssid: string, password: string): Promise<void> {
    if (ssid.trim() === "") return;
    const argv = ["nmcli", "device", "wifi", "connect", ssid];
    if (password !== "") argv.push("password", password);
    argv.push("hidden", "yes");
    const result = await this.command([
      "sh",
      "-c",
      `${argv.map(shellQuote).join(" ")} 2>&1`,
    ]);
    const connected = await this.waitForWifi(ssid);
    if (connected) {
      this.report(this.bi(`Подключено: ${ssid}`, `Connected: ${ssid}`));
    } else if (/secrets|password|802-11-wireless-security|psk|неверн/i.test(result)) {
      this.report(this.bi("Неверный пароль Wi-Fi", "Wrong Wi-Fi password"));
    } else {
      this.report(this.bi(`Не удалось подключиться: ${ssid}`, `Could not connect: ${ssid}`));
    }
    if (this.body !== null) {
      this.body.prepend(this.card(this.t("result"), this.output(result)));
      void this.refreshCurrent();
    }
  }

  private async connectWifi(ssid: string, password: string): Promise<void> {
    if (ssid.trim() === "") return;
    const argv = ["nmcli", "device", "wifi", "connect", ssid];
    if (password !== "") argv.push("password", password);
    const result = await this.command([
      "sh",
      "-c",
      `${argv.map(shellQuote).join(" ")} 2>&1`,
    ]);
    const connected = await this.waitForWifi(ssid);
    if (connected) {
      this.report(this.bi(`Подключено: ${ssid}`, `Connected: ${ssid}`));
    } else if (/secrets|password|802-11-wireless-security|psk|неверн/i.test(result)) {
      this.report(this.bi("Неверный пароль Wi-Fi", "Wrong Wi-Fi password"));
    } else {
      this.report(this.bi(`Не удалось подключиться: ${ssid}`, `Could not connect: ${ssid}`));
    }
    if (this.body !== null) {
      this.body.prepend(this.card(this.t("result"), this.output(result)));
      void this.refreshCurrent();
    }
  }

  private async loadBluetooth(body: HTMLElement): Promise<void> {
    const [show, devicesRaw, pairedRaw, trustedRaw] = await Promise.all([
      this.safeCommand(["bluetoothctl", "show"]),
      this.safeCommand(["bluetoothctl", "devices"]),
      this.safeCommand(["bluetoothctl", "devices", "Paired"]),
      this.safeCommand(["bluetoothctl", "devices", "Trusted"]),
    ]);
    const powered = /Powered:\s+yes/i.test(show);
    const discovering = /Discovering:\s+yes/i.test(show);
    const unavailable =
      show.trim() === "" || /no default controller|no adapter|not available/i.test(show);
    const macs = (text: string): Set<string> =>
      new Set(
        text
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.startsWith("Device "))
          .map((line) => line.replace(/^Device\s+/, "").split(" ")[0] ?? "")
          .filter((mac) => mac !== ""),
      );
    const paired = macs(pairedRaw);
    const trusted = macs(trustedRaw);
    const devices = devicesRaw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("Device "))
      .map((line) => {
        const [mac = "", ...name] = line.replace(/^Device\s+/, "").split(" ");
        return { mac, name: name.join(" ") || mac };
      })
      .slice(0, 16);
    const infos = await Promise.all(
      devices.map((device) => this.safeCommand(["bluetoothctl", "info", device.mac])),
    );
    const rows = devices.map((device, index) => {
      const info = infos[index] ?? "";
      const connected = /Connected:\s+yes/i.test(info);
      const isPaired = paired.has(device.mac) || /Paired:\s+yes/i.test(info);
      const isTrusted = trusted.has(device.mac) || /Trusted:\s+yes/i.test(info);
      const battery = /Battery Percentage:\s*0x[0-9a-f]+\s*\((\d+)\)/i.exec(info)?.[1];
      const chips: HTMLElement[] = [
        h("span", {
          class: `system-chip ${connected ? "on" : ""}`.trim(),
          text: connected ? this.t("connected") : this.t("disconnected"),
        }),
      ];
      if (isPaired) chips.push(h("span", { class: "system-chip", text: this.t("paired") }));
      if (isTrusted) chips.push(h("span", { class: "system-chip", text: this.t("trusted") }));
      if (battery !== undefined) {
        chips.push(h("span", { class: "system-chip", text: `${this.t("battery")} ${battery}%` }));
      }
      const act = (argv: string[]): void => {
        void this.safeCommand(argv).then(() => this.loadBluetooth(body));
      };
      const actions: HTMLElement[] = [];
      if (!isPaired) {
        actions.push(
          h("button", {
            class: "secondary-button",
            text: this.t("pair"),
            on: { click: () => act(["bluetoothctl", "pair", device.mac]) },
          }),
        );
      }
      if (connected) {
        actions.push(
          h("button", {
            class: "secondary-button",
            text: this.bi("Отправить файл", "Send file"),
            on: {
              click: async () => {
                const path = this.prompt === undefined
                  ? window.prompt(this.bi("Путь к файлу", "File path"), "")
                  : await this.prompt({
                      title: this.bi("Отправить файл", "Send file"),
                      message: `${device.name}: ${this.bi("путь к файлу", "file path")}`,
                      placeholder: "/home/infinity/Downloads/file",
                      confirmText: this.bi("Отправить", "Send"),
                      cancelText: this.t("cancel"),
                    });
                if (path === null || path.trim() === "") return;
                const result = await this.shellApi().post<Record<string, unknown>>(
                  "/api/system/bluetooth/extra",
                  { action: "send", mac: device.mac, path: path.trim() },
                );
                if (this.body !== null) {
                  this.body.prepend(
                    this.card(
                      this.bi("Bluetooth-передача", "Bluetooth transfer"),
                      this.output(
                        result.ok ? JSON.stringify(result.value ?? {}) : result.error,
                      ),
                    ),
                  );
                }
              },
            },
          }),
        );
      }
      actions.push(
        h("button", {
          class: "secondary-button",
          text: connected ? this.t("disconnect") : this.t("connect"),
          on: {
            click: () =>
              act(["bluetoothctl", connected ? "disconnect" : "connect", device.mac]),
          },
        }),
        h("button", {
          class: "secondary-button",
          text: isTrusted ? this.t("untrust") : this.t("trust"),
          on: {
            click: () =>
              act(["bluetoothctl", isTrusted ? "untrust" : "trust", device.mac]),
          },
        }),
        h("button", {
          class: "secondary-button danger",
          text: this.t("removeDevice"),
          on: {
            click: async () => {
              const confirmed =
                this.confirm === undefined
                  ? true
                  : await this.confirm({
                      title: this.t("removeDevice"),
                      message: `${this.t("forgetConfirm")} ${device.name}`,
                      detail: this.t("forgetDetail"),
                      confirmText: this.t("removeDevice"),
                      cancelText: this.t("cancel"),
                      danger: true,
                    });
              if (confirmed) act(["bluetoothctl", "remove", device.mac]);
            },
          },
        }),
      );
      return h(
        "div",
        { class: "system-device ss-device-card" },
        icon("bluetooth", 18),
        h(
          "div",
          { class: "system-device-text" },
          h("b", { text: device.name }),
          h("span", { text: device.mac }),
          h("div", { class: "system-chips" }, ...chips),
        ),
        h("div", { class: "system-device-actions" }, ...actions),
      );
    });
    if (this.body !== body) return;
    const showMap = new Map<string, string>();
    for (const raw of show.split(/\r?\n/)) {
      const line = raw.trim();
      const index = line.indexOf(":");
      if (index > 0) showMap.set(line.slice(0, index).trim().toLowerCase(), line.slice(index + 1).trim());
    }
    const adapterName = showMap.get("alias") || showMap.get("name") || "InfinityOS";
    const controllerAddress = (showMap.get("controller") ?? "").split(/\s+/)[0] ?? "";
    replace(
      body,
      this.iconCard(
        "bluetooth",
        this.t("adapter"),
        this.kvGrid(
          this.kvRow(
            this.bi("Имя адаптера", "Adapter name"),
            show.trim() === "" || unavailable ? this.bi("Bluetooth-адаптер", "Bluetooth adapter") : adapterName,
          ),
          controllerAddress === ""
            ? null
            : this.kvRow(this.bi("Адрес", "Address"), controllerAddress),
          this.kvRow(
            this.bi("Питание", "Power"),
            this.chip(
              powered ? this.t("powered") : this.t("bluetoothOff"),
              powered ? "ok" : "muted",
            ),
          ),
          show.trim() === ""
            ? null
            : this.kvRow(
                this.bi("Обнаружение", "Discovering"),
                this.chip(
                  discovering ? this.bi("Идёт поиск", "Discovering") : this.bi("Выключено", "Off"),
                  discovering ? "warn" : "muted",
                ),
              ),
        ),
        unavailable
          ? h("p", {
              class: "settings-note",
              text: this.bi(
                "Адаптер Bluetooth не найден или заблокирован. Проверьте rfkill и подключение модуля.",
                "No Bluetooth adapter was found, or it is blocked. Check rfkill and the adapter.",
              ),
            })
          : null,
        powered
          ? h(
              "div",
              { class: "system-actions" },
              this.action(
                discovering ? this.t("scanning") : this.t("scan"),
                ["bluetoothctl", "--timeout", "10", "scan", "on"],
                () => void this.loadBluetooth(body),
                "search",
              ),
              this.action(
                this.t("powerOff"),
                ["bluetoothctl", "power", "off"],
                () => void this.loadBluetooth(body),
                "power",
              ),
            )
          : h(
              "div",
              { class: "system-actions" },
              this.action(
                this.t("powerOn"),
                ["sh", "-c", "rfkill unblock bluetooth 2>/dev/null; bluetoothctl power on"],
                () => void this.loadBluetooth(body),
                "power",
              ),
            ),
      ),
      this.iconCard(
        "apps",
        this.t("devices"),
        ...(!powered
          ? [
              this.emptyState(
                "bluetooth",
                this.t("bluetoothOffDetail"),
                this.bi(
                  "После включения здесь появятся найденные устройства.",
                  "Discovered devices will appear here once the adapter is on.",
                ),
                { compact: true },
              ),
            ]
          : rows.length === 0
            ? [
                this.emptyState(
                  "bluetooth",
                  this.t("noDevices"),
                  this.bi(
                    "Нажмите «Сканировать» и переведите устройство в режим сопряжения.",
                    "Press Scan and put your device into pairing mode.",
                  ),
                  { compact: true },
                ),
              ]
            : rows),
      ),
    );
  }

  private async loadSound(body: HTMLElement): Promise<void> {
    const [info, sinks, sources, defaultSink, defaultSource] = await Promise.all([
      this.command(["pactl", "info"]),
      this.command(["pactl", "list", "short", "sinks"]),
      this.command(["pactl", "list", "short", "sources"]),
      this.command(["pactl", "get-default-sink"]),
      this.command(["pactl", "get-default-source"]),
    ]);
    const streamResult = await this.shellApi().get<Record<string, unknown>>(
      "/api/system/audio/streams",
    );
    const streams = streamResult.ok && streamResult.value !== null ? streamResult.value : {};
    const streamItems = Array.isArray(streams.items)
      ? (streams.items as unknown[]).map(asRecord)
      : [];
    const streamRows = streamItems.map((item) => {
      const id = Math.round(asNumber(item.id, 0));
      const percent = Math.max(0, Math.min(150, Math.round(asNumber(item.percent, 100))));
      const level = h("input", {
        class: "slider",
        attrs: {
          type: "range",
          min: "0",
          max: "150",
          value: String(percent),
          "aria-label": asText(item.app),
        },
      }) as HTMLInputElement;
      level.addEventListener("change", () => {
        void this.shellApi().post("/api/system/audio/streams", {
          action: "volume",
          id,
          value: Number(level.value),
        }).then(() => this.refreshCurrent());
      });
      return h(
        "div",
        { class: "ss-stream-row" },
        h("span", { class: "ss-row-icon", attrs: { "aria-hidden": "true" } }, icon("volume", 16)),
        h(
          "div",
          { class: "system-device-text" },
          h("b", { text: asText(item.app) || "audio" }),
          h("span", {
            text: [asText(item.media), asText(item.sink)].filter((part) => part !== "").join(" · "),
          }),
        ),
        level,
        h(
          "button",
          {
            class: "secondary-button",
            attrs: { type: "button", title: item.muted === true ? this.bi("Включить звук", "Unmute") : this.bi("Без звука", "Mute") },
            on: {
              click: () =>
                void this.shellApi().post("/api/system/audio/streams", {
                  action: "mute",
                  id,
                  muted: item.muted !== true,
                }).then(() => this.refreshCurrent()),
            },
          },
          icon(item.muted === true ? "volume" : "volumeMuted", 14),
          h("span", { text: item.muted === true ? this.bi("Включить звук", "Unmute") : this.bi("Без звука", "Mute") }),
        ),
      );
    });
    const range = h("input", {
      class: "slider",
      attrs: { type: "range", min: "0", max: "100", value: "50", "aria-label": this.t("sound") },
    }) as HTMLInputElement;
    const rangeValue = h("span", { class: "custom-value ss-slider-value", text: `${range.value}%` });
    range.addEventListener("input", () => {
      rangeValue.textContent = `${range.value}%`;
      this.setVolume?.(Number(range.value));
    });
    const deviceRows = (
      text: string,
      current: string,
      kind: "sink" | "source",
    ): HTMLElement[] =>
      text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .map((line) => {
          // `pactl list short` uses tab-separated columns; the sample spec
          // column contains spaces, so splitting on whitespace breaks state.
          const parts = line.includes("\t") ? line.split("\t") : line.split(/\s+/);
          const name = (parts[1] ?? "").trim();
          const stateRaw = (parts[4] ?? parts[parts.length - 1] ?? "").trim();
          const stateKey = stateRaw.toUpperCase();
          const state =
            stateKey === "RUNNING"
              ? this.bi("Активно", "Active")
              : stateKey === "SUSPENDED"
                ? this.bi("Ожидает", "Suspended")
                : stateKey === "IDLE"
                  ? this.bi("Простой", "Idle")
                  : stateRaw;
          const active = name !== "" && name === current.trim();
          return h(
            "button",
            {
              class: `system-row clickable ss-sound-device ${active ? "selected" : ""}`.trim(),
              attrs: {
                type: "button",
                title: active ? this.t("defaultDevice") : this.t("setDefault"),
              },
              on: {
                click: () => {
                  if (name === "") return;
                  void this.command([
                    "pactl",
                    kind === "sink" ? "set-default-sink" : "set-default-source",
                    name,
                  ]).then(() => this.refreshCurrent());
                },
              },
            },
            h(
              "span",
              { class: "ss-row-icon", attrs: { "aria-hidden": "true" } },
              icon(kind === "sink" ? "volume" : "mic", 16),
            ),
            h(
              "div",
              { class: "ss-row-copy" },
              h("b", { text: name || this.bi("Устройство без имени", "Unnamed device") }),
              h("span", { text: state }),
            ),
            active ? this.chip(this.t("defaultDevice"), "ok") : null,
          );
        });
    const sinkRows = deviceRows(sinks, defaultSink, "sink");
    const sourceRows = deviceRows(sources, defaultSource, "source");
    const infoMap = new Map<string, string>();
    for (const raw of info.split(/\r?\n/)) {
      const line = raw.trim();
      const index = line.indexOf(":");
      if (index > 0) infoMap.set(line.slice(0, index).trim().toLowerCase(), line.slice(index + 1).trim());
    }
    const serverRows: HTMLElement[] = [
      infoMap.get("server name") !== undefined
        ? this.kvRow(this.bi("Сервер", "Server"), infoMap.get("server name") ?? "")
        : null,
      infoMap.get("server version") !== undefined
        ? this.kvRow(this.bi("Версия", "Version"), infoMap.get("server version") ?? "")
        : null,
      infoMap.get("default sink") !== undefined
        ? this.kvRow(this.bi("Вывод по умолчанию", "Default output"), infoMap.get("default sink") ?? "")
        : null,
      infoMap.get("default source") !== undefined
        ? this.kvRow(this.bi("Ввод по умолчанию", "Default input"), infoMap.get("default source") ?? "")
        : null,
    ].filter((row): row is HTMLElement => row !== null);
    replace(
      body,
      this.iconCard(
        "volume",
        this.t("sound"),
        h(
          "div",
          { class: "system-slider ss-slider-row" },
          h("span", { class: "ss-slider-icon", attrs: { "aria-hidden": "true" } }, icon("volume", 16)),
          range,
          rangeValue,
        ),
        h(
          "div",
          { class: "system-actions" },
          h(
            "button",
            {
              class: "secondary-button",
              attrs: { type: "button" },
              on: { click: () => this.toggleMute?.() },
            },
            icon("volumeMuted", 14),
            h("span", { text: this.t("mute") }),
          ),
        ),
      ),
      this.iconCard(
        "volume",
        this.t("sinks"),
        ...(sinkRows.length === 0
          ? [
              this.emptyState(
                "volume",
                this.bi("Устройства вывода не найдены", "No output devices found"),
                this.bi(
                  "Проверьте PipeWire или PulseAudio и подключённые динамики или наушники.",
                  "Check PipeWire or PulseAudio and your connected speakers or headphones.",
                ),
                { compact: true },
              ),
            ]
          : sinkRows),
      ),
      this.iconCard(
        "mic",
        this.t("sources"),
        ...(sourceRows.length === 0
          ? [
              this.emptyState(
                "mic",
                this.bi("Устройства ввода не найдены", "No input devices found"),
                this.bi(
                  "Микрофон не обнаружен. Проверьте подключение или настройки PipeWire.",
                  "No microphone was found. Check the connection or PipeWire settings.",
                ),
                { compact: true },
              ),
            ]
          : sourceRows),
      ),
      this.iconCard(
        "apps",
        this.bi("Громкость приложений", "Application volume"),
        ...(streamRows.length === 0
          ? [
              this.emptyState(
                "apps",
                this.bi("Нет активных аудиопотоков.", "No active audio streams."),
                this.bi(
                  "Запустите воспроизведение в приложении, чтобы настроить его громкость отдельно.",
                  "Start playing audio in an app to control its volume separately.",
                ),
                { compact: true },
              ),
            ]
          : streamRows),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Громкость и mute применяются к текущему sink-input приложения.",
            "Volume and mute apply to the application's current sink-input.",
          ),
        }),
      ),
      this.iconCard(
        "settings",
        this.t("server"),
        info.trim() === ""
          ? this.emptyState(
              "volumeMuted",
              this.bi("Сервер звука недоступен", "Sound server unavailable"),
              this.bi(
                "pactl не вернул данные. Убедитесь, что PipeWire или PulseAudio запущен.",
                "pactl returned no data. Make sure PipeWire or PulseAudio is running.",
              ),
              { compact: true },
            )
          : serverRows.length > 0
            ? this.kvGrid(...serverRows)
            : this.output(info),
        info.trim() !== "" && serverRows.length > 0
          ? h(
              "details",
              { class: "ss-details" },
              h("summary", { text: this.bi("Подробности pactl", "pactl details") }),
              this.output(info),
            )
          : null,
      ),
    );
  }

  private async loadPower(body: HTMLElement): Promise<void> {
    const [battery, profiles, lid, domicileText] = await Promise.all([
      this.command(["sh", "-c", "for b in /sys/class/power_supply/BAT*; do [ -e \"$b\" ] && printf '%s %s%%\\n' \"$b\" \"$(cat \"$b/capacity\")\"; done"]),
      this.command(["powerprofilesctl", "list"]),
      this.command([
        "sh",
        "-c",
        "grep -h '^#\\?HandleLidSwitch=' /etc/systemd/logind.conf /etc/systemd/logind.conf.d/*.conf 2>/dev/null | tail -1 || true",
      ]),
      this.run([
        "sh",
        "-c",
        "cat ~/.config/infinityos/domicile/config.json 2>/dev/null || cat /etc/infinityos/domicile.json 2>/dev/null || true",
      ]),
    ]);
    let domicile: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(domicileText) as unknown;
      if (parsed !== null && typeof parsed === "object") {
        domicile = parsed as Record<string, unknown>;
      }
    } catch {
      // Keep defaults.
    }
    const idle = (
      domicile.idle !== null && typeof domicile.idle === "object" ? domicile.idle : {}
    ) as Record<string, unknown>;
    // An absent key is Domicile's "never", not a 5/10-minute default.  The
    // live image ships "idle": {}; showing 300/600 here re-enabled blanking
    // as soon as someone opened Power and pressed Save.
    const blankAfter = this.field(String(idle.blank_after_seconds ?? 0), "0");
    const lockAfter = this.field(String(idle.lock_after_seconds ?? 0), "0");
    const idleResult = h("pre", { class: "system-output", text: "" });
    const saveIdle = h("button", {
      class: "primary-button",
      text: this.bi("Сохранить таймеры", "Save timers"),
      on: {
        click: async () => {
          await this.saveDomicileIdle(
            Math.max(0, Math.round(Number(blankAfter.value) || 0)),
            Math.max(0, Math.round(Number(lockAfter.value) || 0)),
          );
          idleResult.textContent = this.bi(
            "Таймеры сохранены в конфигурацию Infinity. Они применятся после перезапуска сеанса.",
            "Timers saved to the Infinity configuration. They apply after the session restarts.",
          );
        },
      },
    });
    const lidValue = /HandleLidSwitch=(\w+)/.exec(lid.trim())?.[1] ?? "suspend";
    const lidSelect = this.selectInput(
      [
        ["suspend", this.bi("Сон", "Suspend")],
        ["lock", this.bi("Блокировка", "Lock")],
        ["ignore", this.bi("Игнорировать", "Ignore")],
        ["hibernate", this.bi("Гибернация", "Hibernate")],
        ["poweroff", this.bi("Выключение", "Power off")],
      ],
      lidValue,
      () => undefined,
    );
    const lidResult = h("pre", { class: "system-output", text: "" });
    const applyLid = h("button", {
      class: "secondary-button",
      text: this.bi("Применить настройку крышки", "Apply lid setting"),
      on: {
        click: async () => {
          lidResult.textContent = await this.command([
            "sh",
            "-c",
            `pkexec sh -c ${shellQuote(
              `mkdir -p /etc/systemd/logind.conf.d && printf '[Login]\\nHandleLidSwitch=${lidSelect.value}\\nHandleLidSwitchExternalPower=${lidSelect.value}\\n' > /etc/systemd/logind.conf.d/99-infinityos.conf`,
            )}`,
          ]);
          if (lidResult.textContent.trim() === "") {
            lidResult.textContent = this.bi(
              "Настройка записана. Она применяется после перезагрузки или перезапуска systemd-logind.",
              "Setting written. It takes effect after a reboot or restarting systemd-logind.",
            );
          }
        },
      },
    });
    const lidLabels: Record<string, string> = {
      suspend: this.bi("Сон", "Suspend"),
      lock: this.bi("Блокировка", "Lock"),
      ignore: this.bi("Игнорировать", "Ignore"),
      hibernate: this.bi("Гибернация", "Hibernate"),
      poweroff: this.bi("Выключение", "Power off"),
    };
    const lidLabel = lidLabels[lidValue] ?? (lid.trim() || this.bi("не задано", "not set"));
    const batteryEntries = battery
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .map((line) => {
        const match = /^(.*?)\s+(\d+)%$/.exec(line);
        return {
          label: (match?.[1] ?? line).split(/[\\/]/).filter((part) => part !== "").pop() ?? "BAT",
          level: match === null ? null : Math.max(0, Math.min(100, Number(match[2]))),
        };
      });
    const batteryRows = batteryEntries.map((entry) =>
      h(
        "div",
        { class: "ss-battery-row" },
        h("span", { class: "ss-row-icon", attrs: { "aria-hidden": "true" } }, icon("battery", 16)),
        h(
          "div",
          { class: "ss-row-copy" },
          h("b", { text: entry.label }),
          entry.level === null
            ? h("span", { text: this.bi("Уровень заряда недоступен", "Charge level unavailable") })
            : h(
                "div",
                { class: "ss-meter", attrs: { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(entry.level) } },
                h("span", { style: { width: `${entry.level}%` } }),
              ),
        ),
        entry.level === null
          ? null
          : this.chip(`${entry.level}%`, entry.level <= 15 ? "warn" : "ok"),
      ),
    );
    let activeProfile = "";
    for (const raw of profiles.split(/\r?\n/)) {
      const line = raw.trim();
      const match = /^(\*)?\s*(power-saver|balanced|performance)\s*:/.exec(line);
      if (match === null) continue;
      const id = match[2] ?? "";
      if (match[1] === "*" && id !== "") activeProfile = id;
    }
    if (activeProfile === "" && profiles.includes("*")) {
      const star = /\*\s*([a-z-]+)/i.exec(profiles)?.[1] ?? "";
      if (star !== "") activeProfile = star;
    }
    const profileLabels: Record<string, string> = {
      "power-saver": this.bi("Экономия энергии", "Power saver"),
      balanced: this.bi("Сбалансированный", "Balanced"),
      performance: this.bi("Производительность", "Performance"),
    };
    const profileButtons = [
      { id: "power-saver", iconName: "battery" },
      { id: "balanced", iconName: "activity" },
      { id: "performance", iconName: "gauge" },
    ].map((entry) => {
      const button = this.action(
        profileLabels[entry.id] ?? entry.id,
        ["powerprofilesctl", "set", entry.id],
        () => void this.loadPower(body),
        entry.iconName,
      );
      const active = activeProfile === entry.id;
      button.classList.toggle("active-profile", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      return button;
    });
    replace(
      body,
      this.iconCard(
        "battery",
        this.t("battery"),
        ...(batteryRows.length === 0
          ? [
              this.emptyState(
                "battery",
                this.bi("Батарея не обнаружена", "No battery detected"),
                this.bi(
                  "Устройство питается от сети или данные батареи недоступны.",
                  "The device is running on AC power or battery data is unavailable.",
                ),
                { compact: true },
              ),
            ]
          : batteryRows),
      ),
      this.iconCard(
        "gauge",
        this.t("profile"),
        this.row(
          this.bi("Активный профиль", "Active profile"),
          activeProfile !== ""
            ? this.chip(profileLabels[activeProfile] ?? activeProfile, "ok")
            : this.chip(this.bi("Не определён", "Not detected"), "muted"),
        ),
        h("div", { class: "ss-profile-actions" }, ...profileButtons),
        profiles.trim() === ""
          ? h("p", {
              class: "settings-note",
              text: this.bi(
                "Служба power-profiles-daemon не вернула список профилей. Кнопки ниже попробуют применить профиль напрямую.",
                "The power-profiles-daemon service returned no profile list. The buttons below will try to apply a profile directly.",
              ),
            })
          : h(
              "details",
              { class: "ss-details" },
              h("summary", { text: this.bi("Доступные профили", "Available profiles") }),
              this.output(profiles),
            ),
      ),
      this.iconCard(
        "monitor",
        this.bi("Экран и блокировка", "Screen and lock"),
        this.row(this.bi("Погасить экран, сек (0 — никогда)", "Blank screen, s (0 = never)"), blankAfter),
        this.row(this.bi("Заблокировать, сек (0 — никогда)", "Lock, s (0 = never)"), lockAfter),
        h("div", { class: "system-actions" }, saveIdle),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Infinity применяет собственные таймеры простоя. Ноль отключает соответствующий таймер.",
            "Infinity uses its own idle timers. Zero disables the corresponding timer.",
          ),
        }),
        idleResult,
      ),
      this.iconCard(
        "power",
        this.bi("Крышка ноутбука", "Laptop lid"),
        this.row(this.bi("Действие", "Action"), lidSelect),
        this.row(this.bi("Текущее значение", "Current value"), this.chip(lidLabel, "info")),
        h(
          "div",
          { class: "system-actions" },
          applyLid,
        ),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Настройка применяется после перезагрузки или перезапуска systemd-logind.",
            "The setting takes effect after a reboot or restarting systemd-logind.",
          ),
        }),
        lidResult,
      ),
      this.iconCard(
        "power",
        this.t("session"),
        h(
          "div",
          { class: "system-actions ss-action-row" },
          this.action(this.t("suspend"), ["systemctl", "suspend"], undefined, "moon"),
          this.action(this.t("reboot"), ["domicile", "reboot"], undefined, "restart"),
          this.action(this.t("shutdown"), ["domicile", "power-off"], undefined, "shutdown", true),
        ),
      ),
    );
  }

  private async saveDomicileIdle(
    blankAfter: number,
    lockAfter: number,
  ): Promise<void> {
    const systemText = await this.run([
      "sh",
      "-c",
      "cat /etc/infinityos/domicile.json 2>/dev/null || true",
    ]);
    const userText = await this.run([
      "sh",
      "-c",
      "cat ~/.config/infinityos/domicile/config.json 2>/dev/null || true",
    ]);
    let base: Record<string, unknown> = {};
    for (const text of [systemText, userText]) {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (parsed !== null && typeof parsed === "object") {
          base = { ...base, ...(parsed as Record<string, unknown>) };
        }
      } catch {
        // Keep the other config.
      }
    }
    // 1.3 removed idle.warn_before_seconds.  Warnings are a shell-side watch
    // now (session.idleBeforeBlanking); the config only keeps the timers.
    base.idle = {
      ...(blankAfter > 0 ? { blank_after_seconds: blankAfter } : {}),
      ...(lockAfter > 0 ? { lock_after_seconds: lockAfter } : {}),
    };
    const encoded = base64Utf8(JSON.stringify(base, null, 2));
    await this.run([
      "sh",
      "-c",
      `mkdir -p ~/.config/infinityos/domicile && printf %s ${shellQuote(encoded)} | base64 -d > ~/.config/infinityos/domicile/config.json`,
    ]);
  }

  private async loadPrivacy(body: HTMLElement): Promise<void> {
    const config = await this.readDomicileConfig();
    const lockdown = asRecord(config.lockdown);
    const labels: Record<LockdownKey, { ru: string; en: string; icon: string }> = {
      disable_application_handlers: { ru: "Обработчики приложений", en: "Application handlers", icon: "apps" },
      disable_camera: { ru: "Камера", en: "Camera", icon: "camera" },
      disable_location: { ru: "Геолокация", en: "Location", icon: "globe" },
      disable_microphone: { ru: "Микрофон", en: "Microphone", icon: "mic" },
      disable_printing: { ru: "Печать", en: "Printing", icon: "printer" },
      disable_save_to_disk: { ru: "Сохранение на диск", en: "Save to disk", icon: "folder" },
      disable_sound_output: { ru: "Звук", en: "Sound output", icon: "volume" },
    };
    const controls = new Map<LockdownKey, HTMLInputElement>();
    const rows = LOCKDOWN_KEYS.map((key) => {
      const label = labels[key];
      const toggle = this.toggleInput(
        this.bi(label.ru, label.en),
        lockdown[key] === true,
        () => undefined,
        label.icon,
      );
      controls.set(key, toggle.querySelector("input") as HTMLInputElement);
      return toggle;
    });
    const result = h("pre", { class: "system-output", text: "" });
    const save = h("button", {
      class: "primary-button",
      text: this.bi("Сохранить ограничения", "Save lockdown"),
      attrs: { type: "button" },
      on: {
        click: async () => {
          const values: Partial<Record<LockdownKey, boolean>> = {};
          for (const [key, input] of controls) values[key] = input.checked;
          await this.saveDomicileLockdown(values);
          result.textContent = this.bi(
            "Сохранено. Приложения, которые читают portal Lockdown, применят ограничения.",
            "Saved. Applications that read the Lockdown portal will apply the limits.",
          );
        },
      },
    });
    replace(
      body,
      this.iconCard(
        "shield",
        this.bi("Ограничения приложений", "Application lockdown"),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Domicile сообщает эти флаги через portal org.freedesktop.impl.portal.Lockdown. Приложение, которое его игнорирует, не блокируется — это просьба, а не песочница.",
            "Domicile reports these flags through the org.freedesktop.impl.portal.Lockdown portal. An application that ignores it is not blocked: this is a request, not a sandbox.",
          ),
        }),
        h("div", { class: "ss-toggle-grid" }, ...rows),
        h("div", { class: "custom-inline-actions" }, save),
        result,
      ),
      this.browserProtectionCard(config),
    );
  }

  private async loadPrinters(body: HTMLElement): Promise<void> {
    const [printersRaw, jobsRaw] = await Promise.all([
      this.run(["lpstat", "-p", "-d"]),
      this.run(["lpstat", "-o"]),
    ]);
    const names = new Map<string, string>();
    let defaultName = "";
    for (const line of printersRaw.split("\n")) {
      const value = line.trim();
      const printer = /^printer\s+(\S+)\s+is\s+(.+)$/.exec(value);
      if (printer !== null) {
        names.set(printer[1] ?? "", printer[2] ?? "");
        continue;
      }
      const defaultMatch = /^system default destination:\s*(\S+)/.exec(value);
      if (defaultMatch !== null) defaultName = defaultMatch[1] ?? "";
    }
    const printerRows = [...names.entries()].map(([name, state]) => {
      const idle = /^idle/i.test(state);
      const stateLabel = idle ? this.bi("Готов", "Idle") : state.split(".")[0] || state;
      return h(
        "div",
        { class: "system-device ss-device-card" },
        icon("printer", 18),
        h(
          "div",
          { class: "system-device-text" },
          h("b", { text: name }),
          h(
            "div",
            { class: "system-chips" },
            name === defaultName ? this.chip(this.t("defaultPrinter"), "ok") : null,
            this.chip(stateLabel, name === defaultName ? "info" : idle ? "ok" : "muted"),
          ),
        ),
        h(
          "div",
          { class: "system-device-actions" },
          name === defaultName
            ? null
            : h("button", {
                class: "secondary-button",
                attrs: { type: "button" },
                text: this.t("setDefaultPrinter"),
                on: {
                  click: async () => {
                    await this.run(["pkexec", "lpadmin", "-d", name]);
                    await this.refreshCurrent();
                  },
                },
              }),
          h("button", {
            class: "secondary-button",
            attrs: { type: "button" },
            text: this.t("testPage"),
            on: {
              click: async () => {
                const output = await this.run([
                  "sh",
                  "-c",
                  `printf 'InfinityOS test page\\n' | lp -d ${shellQuote(name)}`,
                ]);
                if (this.body !== null) {
                  this.body.prepend(this.card(this.t("result"), this.output(output)));
                  void this.refreshCurrent();
                }
              },
            },
          }),
        ),
      );
    });
    const jobRows = jobsRaw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .map((line) => {
        const id = line.split(/\s+/)[0] ?? "";
        return h(
          "div",
          { class: "system-device ss-device-card" },
          icon("file", 18),
          h(
            "div",
            { class: "system-device-text" },
            h("b", { text: id !== "" ? `${this.bi("Задание", "Job")} ${id}` : this.t("jobs") }),
            h("span", { text: line }),
          ),
          h(
            "div",
            { class: "system-device-actions" },
            h("button", {
              class: "secondary-button danger",
              attrs: { type: "button" },
              text: this.t("cancelJob"),
              on: {
                click: async () => {
                  if (id !== "") await this.run(["cancel", id]);
                  await this.refreshCurrent();
                },
              },
            }),
          ),
        );
      });
    replace(
      body,
      this.iconCard(
        "printer",
        this.t("printers"),
        ...(printerRows.length === 0
          ? [
              this.emptyState(
                "printer",
                this.t("noDevices"),
                this.bi(
                  "Подключите принтер или добавьте сетевой принтер через настройку.",
                  "Connect a printer or add a network printer via printer setup.",
                ),
                { compact: true },
              ),
            ]
          : printerRows),
        h(
          "div",
          { class: "system-actions" },
          this.action(this.t("configurePrinters"), ["system-config-printer"], undefined, "settings"),
        ),
        printersRaw.trim() === ""
          ? null
          : h(
              "details",
              { class: "ss-details" },
              h("summary", { text: this.bi("Вывод lpstat", "lpstat output") }),
              this.output(printersRaw),
            ),
      ),
      this.iconCard(
        "file",
        this.t("printerJobs"),
        ...(jobRows.length === 0
          ? [
              this.emptyState(
                "file",
                this.bi("Очередь печати пуста", "Print queue is empty"),
                this.bi(
                  "Активные задания печати появятся здесь.",
                  "Active print jobs will appear here.",
                ),
                { compact: true },
              ),
            ]
          : jobRows),
        h(
          "div",
          { class: "system-actions" },
          (() => {
            const cancelAll = this.action(
              this.t("cancelAllJobs"),
              ["cancel", "-a"],
              () => void this.refreshCurrent(),
              "trash",
            );
            if (jobRows.length === 0) cancelAll.setAttribute("disabled", "disabled");
            return cancelAll;
          })(),
        ),
      ),
    );
  }

  private async loadDrivers(body: HTMLElement): Promise<void> {
    const list = h("div", { class: "driver-list" });
    const output = this.output("");
    const install = h("button", {
      class: "primary-button",
      text: this.t("driversInstall"),
    }) as HTMLButtonElement;
    const refresh = h("button", {
      class: "ghost-button",
      text: this.t("driversRefresh"),
    }) as HTMLButtonElement;
    let packages: string[] = [];
    const setBusy = (busy: boolean): void => {
      install.disabled = busy;
      refresh.disabled = busy;
      install.textContent = busy ? this.t("driversInstalling") : this.t("driversInstall");
    };
    const detect = async (): Promise<void> => {
      setBusy(true);
      replace(
        list,
        h(
          "div",
          { class: "ss-loading ss-loading--inline", attrs: { role: "status" } },
          h("span", { class: "ss-spinner", attrs: { "aria-hidden": "true" } }),
          h("span", { text: this.t("driversDetecting") }),
        ),
      );
      const [raw, kernel, machine] = await Promise.all([
        this.run(["sh", "-c", "lspci -nnk 2>/dev/null || true"]),
        this.run(["uname", "-r"]),
        this.run([
          "sh",
          "-c",
          "cat /sys/class/dmi/id/product_name /sys/class/dmi/id/sys_vendor 2>/dev/null || true",
        ]),
      ]);
      const devices = parsePciDevices(raw);
      packages = recommendedDriverPackages(devices, kernel, machine);
      if (devices.length === 0) {
        replace(
          list,
          this.emptyState(
            "chip",
            this.bi("Оборудование не найдено", "No hardware found"),
            this.bi(
              "Установите пакет pciutils и нажмите «Проверить снова».",
              "Install the pciutils package and press “Check again”.",
            ),
            { compact: true },
          ),
        );
      } else {
        replace(
          list,
          ...devices.map((device) =>
            h(
              "div",
              { class: "driver-row" },
              h(
                "div",
                {},
                h("div", { class: "driver-name", text: device.name || device.slot }),
                h("div", {
                  class: "driver-meta",
                  text: `${device.slot} · ${device.kind} · ${device.vendor}:${device.device}`,
                }),
              ),
              h("div", {
                class: `driver-status ${device.driver === "" ? "missing" : "ok"}`,
                text: device.driver === "" ? this.t("driversNoDriver") : device.driver,
              }),
            ),
          ),
        );
      }
      output.classList.toggle("ss-driver-ok", packages.length === 0);
      output.textContent =
        packages.length === 0
          ? this.t("driversNoPackages")
          : `${this.t("driversRecommended")}\n${packages.map((pkg) => `• ${pkg}`).join("\n")}`;
      setBusy(false);
      install.disabled = packages.length === 0;
    };
    install.addEventListener("click", () => {
      void (async () => {
        if (packages.length === 0) return;
        const message = `${this.t("driversConfirm")}\n\n${packages.join(", ")}`;
        const confirmed =
          this.confirm === undefined
            ? window.confirm(message)
            : await this.confirm({
                title: this.t("driversTitle"),
                message,
                confirmText: this.t("driversInstall"),
                cancelText: this.i18n.t("common.cancel"),
              });
        if (!confirmed) return;
        setBusy(true);
        output.classList.remove("ss-driver-ok");
        output.textContent = this.t("driversInstalling");
        const command = `pacman -Syu --needed --noconfirm ${packages
          .map(shellQuote)
          .join(" ")} 2>&1; printf '\\n__EXIT:%s\\n' "$?"`;
        const text = await this.run(["pkexec", "sh", "-c", command]);
        output.textContent = text.trim() === "" ? this.t("driversFailed") : text;
        setBusy(false);
        if (/__EXIT:0\b/.test(text)) {
          await detect();
          output.textContent = `${this.t("driversDone")}\n\n${text}`;
        }
      })();
    });
    refresh.addEventListener("click", () => void detect());
    const firmwareOutput = this.output("");
    const firmwareCheck = h("button", {
      class: "ghost-button",
      text: this.t("firmwareCheck"),
    }) as HTMLButtonElement;
    const firmwareUpdate = h("button", {
      class: "primary-button",
      text: this.t("firmwareUpdate"),
    }) as HTMLButtonElement;
    const setFirmwareBusy = (busy: boolean, updating = false): void => {
      firmwareCheck.disabled = busy;
      firmwareUpdate.disabled = busy;
      if (busy) firmwareOutput.textContent = this.t(updating ? "firmwareUpdating" : "firmwareBusy");
    };
    const runFirmware = async (update: boolean): Promise<void> => {
      setFirmwareBusy(true, update);
      const command = update
        ? "pkexec fwupdmgr update -y 2>&1; printf '\\n__EXIT:%s\\n' \"$?\""
        : "pkexec fwupdmgr refresh --force 2>&1; fwupdmgr get-updates 2>&1";
      const text = await this.run(["sh", "-c", command]);
      firmwareOutput.textContent = text.trim() === "" ? this.t("firmwareNoUpdates") : text;
      setFirmwareBusy(false);
    };
    firmwareCheck.addEventListener("click", () => void runFirmware(false));
    firmwareUpdate.addEventListener("click", () => void runFirmware(true));
    replace(
      body,
      this.iconCard(
        "chip",
        this.t("driversTitle"),
        h("p", { class: "settings-note", text: this.t("driversNote") }),
        h("div", { class: "system-actions ss-action-row" }, refresh, install),
        list,
        output,
      ),
      this.iconCard(
        "download",
        this.t("firmwareTitle"),
        h("p", { class: "settings-note", text: this.t("firmwareNote") }),
        h("div", { class: "system-actions ss-action-row" }, firmwareCheck, firmwareUpdate),
        firmwareOutput,
      ),
    );
    await detect();
  }

  private async loadPrograms(body: HTMLElement): Promise<void> {
    this.stopProgramsTimer();
    replace(
      body,
      h(
        "div",
        { class: "ss-loading", attrs: { role: "status", "aria-live": "polite" } },
        h("span", { class: "ss-spinner", attrs: { "aria-hidden": "true" } }),
        h("span", { text: this.bi("Загружаем список программ…", "Loading programs…") }),
      ),
    );
    const result = await this.shellApi().get<Record<string, unknown>>("/api/system/programs");
    if (!result.ok) {
      this.offlineState(body, {
        icon: "apps",
        title: this.bi("Список программ недоступен", "Programs are unavailable"),
        hint: this.bi(
          "Сервер InfinityOS не вернул список установленных программ. Системные компоненты защищены и не будут затронуты.",
          "The InfinityOS server did not return the installed programs list. System components stay protected.",
        ),
        features: [
          {
            icon: "apps",
            title: this.bi("Предустановленные приложения", "Preinstalled apps"),
            note: this.bi(
              "Приложения и пакеты, которые можно удалить без вреда для системы.",
              "Apps and packages that can be removed safely.",
            ),
          },
          {
            icon: "trash",
            title: this.bi("Безопасное удаление", "Safe removal"),
            note: this.bi(
              "Оболочка, Центры безопасности и оптимизации защищены от удаления.",
              "The shell, Security and Optimization Centers are protected.",
            ),
          },
          {
            icon: "gauge",
            title: this.bi("Освобождение места", "Reclaim space"),
            note: this.bi(
              "Показывает объём выбранных программ и прогресс удаления.",
              "Shows selected size and removal progress.",
            ),
          },
        ],
        detail: result.error,
      });
      return;
    }
    const data = asRecord(result.value);
    this.programGroups = asArray(data.groups).map(asRecord);
    this.programItems = this.programGroups.flatMap((group) =>
      asArray(group.items).map(asRecord));
    this.programJob = asRecord(data.job);
    const known = new Set(this.programItems.map((item) => asText(item.id)));
    this.programSelected = new Set([...this.programSelected].filter((id) => known.has(id)));
    const job = this.programJob;
    if (job.active !== true && asNumber(job.finished, 0) > 0) {
      const failed = asArray(job.failed).length;
      const removed = asArray(job.removed).length;
      this.programsNotice = failed > 0
        ? this.bi(`Не удалось удалить ${failed} элементов. Подробности ниже.`, `${failed} items could not be removed. See details below.`)
        : removed > 0
          ? this.bi(`Удалено: ${removed}.`, `Removed: ${removed}.`)
          : "";
    }
    this.renderPrograms(body);
    if (job.active === true) this.startProgramsTimer(body);
  }

  private renderPrograms(body: HTMLElement): void {
    const items = this.programItems;
    const totalSize = items.reduce((sum, item) => sum + asNumber(item.size, 0), 0);
    const search = h("input", {
      class: "programs-search", attrs: {
        type: "search",
        placeholder: this.bi("Найти программу…", "Find a program…"),
        value: this.programQuery,
      },
    }) as HTMLInputElement;
    search.addEventListener("input", () => {
      this.programQuery = search.value;
      this.renderProgramList();
    });
    const toolbar = h("div", { class: "programs-toolbar" },
      search,
      h("button", {
        class: "programs-button", attrs: { type: "button" },
        on: { click: () => { this.programSelected = new Set(items.map((item) => asText(item.id))); this.renderProgramList(); } },
      }, h("span", { text: this.bi("Выбрать всё", "Select all") })),
      h("button", {
        class: "programs-button", attrs: { type: "button" },
        on: { click: () => { this.programSelected.clear(); this.renderProgramList(); } },
      }, h("span", { text: this.bi("Снять выбор", "Clear") })),
      h("button", {
        class: "programs-button danger", attrs: { type: "button" },
        on: { click: () => void this.removePrograms(false) },
      }, h("span", { text: this.bi("Удалить выбранные", "Remove selected") })),
      h("button", {
        class: "programs-button danger", attrs: { type: "button" },
        on: { click: () => void this.removePrograms(true) },
      }, h("span", { text: this.bi("Удалить всё дополнительное", "Remove all optional") })),
    );
    const header = this.iconCard("apps", this.bi("Программы", "Programs"),
      h("p", { class: "settings-note", text: this.bi(
        "Выберите предустановленные приложения и пакеты, которые вам не нужны. Системные компоненты, оболочка, Центры безопасности и оптимизации защищены и не будут удалены.",
        "Select preinstalled applications and packages you do not need. System components, the shell and the Security/Optimization Centers are protected and will never be removed.",
      ) }),
      h("div", { class: "programs-summary" },
        h("div", {}, h("b", { text: String(items.length) }), h("span", { text: this.bi("программ", "programs") })),
        h("div", {}, h("b", { text: formatBytes(totalSize) }), h("span", { text: this.bi("можно освободить", "reclaimable") })),
        h("div", {}, h("b", { attrs: { "data-program-selected": "true" }, text: String(this.programSelected.size) }), h("span", { text: this.bi("выбрано", "selected") })),
        h("div", {}, h("b", { attrs: { "data-program-selected-size": "true" }, text: formatBytes(this.selectedProgramSize()) }), h("span", { text: this.bi("объём выбранного", "selected size") }))),
      toolbar);
    const notice = h("p", { class: "settings-note programs-notice", text: this.programsNotice });
    const jobPanel = h("section", { class: "programs-job" },
      h("div", { class: "programs-job-head" },
        h("b", { attrs: { "data-program-phase": "true" }, text: asText(this.programJob.phase) || this.bi("Удаление…", "Removing…") }),
        h("span", { attrs: { "data-program-percent": "true" }, text: `${Math.round(asNumber(this.programJob.percent, 0))}%` })),
      h("div", { class: "programs-progress" }, h("span", { attrs: { "data-program-bar": "true", style: `width:${Math.max(2, asNumber(this.programJob.percent, 0))}%` } })),
      h("pre", { attrs: { "data-program-log": "true" }, text: asArray(this.programJob.log).map(asText).join("\n") }),
    );
    jobPanel.classList.toggle("active", this.programJob.active === true ||
      asArray(this.programJob.failed).length > 0);
    const list = h("div", { class: "programs-list", attrs: { "data-programs-list": "true" } });
    replace(body, header, notice, jobPanel, list);
    this.renderProgramList();
  }

  private selectedProgramSize(): number {
    return this.programItems
      .filter((item) => this.programSelected.has(asText(item.id)))
      .reduce((sum, item) => sum + asNumber(item.size, 0), 0);
  }

  private renderProgramList(): void {
    const container = this.body?.querySelector<HTMLElement>("[data-programs-list]");
    if (container === null || container === undefined) return;
    const query = this.programQuery.trim().toLowerCase();
    const groups = this.programGroups.map((group) => {
      const items = asArray(group.items).map(asRecord)
        .filter((item) => {
          if (query === "") return true;
          return `${asText(item.label)} ${asText(item.name)} ${asText(item.description)}`
            .toLowerCase().includes(query);
        });
      return { name: asText(group.name), items };
    }).filter((group) => group.items.length > 0);
    const groupNodes = groups.map((group) => h("section", { class: "programs-group" },
      h("div", { class: "programs-group-head" },
        h("b", { text: group.name }),
        h("span", { text: String(group.items.length) })),
      h("div", { class: "programs-items" }, ...group.items.map((item) => this.programRow(item)))));
    replace(container,
      ...(groupNodes.length === 0
        ? [h("p", { class: "empty", text: this.bi("Ничего не найдено.", "Nothing found.") })]
        : groupNodes));
    const selected = this.body?.querySelector<HTMLElement>("[data-program-selected]");
    const selectedSize = this.body?.querySelector<HTMLElement>("[data-program-selected-size]");
    if (selected !== null && selected !== undefined) selected.textContent = String(this.programSelected.size);
    if (selectedSize !== null && selectedSize !== undefined) selectedSize.textContent = formatBytes(this.selectedProgramSize());
  }

  private programRow(item: Record<string, unknown>): HTMLElement {
    const id = asText(item.id);
    const checkbox = h("input", { attrs: { type: "checkbox", ...(this.programSelected.has(id) ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) this.programSelected.add(id);
      else this.programSelected.delete(id);
      this.renderProgramList();
    });
    const kind = asText(item.kind) === "app" ? this.bi("приложение", "app") : this.bi("пакет", "package");
    return h("label", { class: `programs-row ${this.programSelected.has(id) ? "selected" : ""}`.trim() },
      checkbox,
      h("span", { class: "programs-check" }),
      h("div", { class: "programs-copy" },
        h("b", { text: asText(item.label) || asText(item.name) }),
        h("span", { text: [kind, asText(item.version), asText(item.description)].filter(Boolean).join(" · ") })),
      h("span", { class: "programs-size", text: formatBytes(asNumber(item.size, 0)) }),
    );
  }

  private async removePrograms(all: boolean): Promise<void> {
    const body = this.body;
    if (body === null) return;
    const items = all
      ? this.programItems
      : this.programItems.filter((item) => this.programSelected.has(asText(item.id)));
    if (items.length === 0) {
      this.programsNotice = this.bi("Ничего не выбрано.", "Nothing is selected.");
      this.renderPrograms(body);
      return;
    }
    const packages = items.filter((item) => asText(item.kind) === "package").map((item) => asText(item.name));
    const apps = items.filter((item) => asText(item.kind) === "app").map((item) => asText(item.app_id));
    const size = items.reduce((sum, item) => sum + asNumber(item.size, 0), 0);
    const title = all
      ? this.bi("Удалить все дополнительные программы?", "Remove all optional programs?")
      : this.bi("Удалить выбранные программы?", "Remove selected programs?");
    const message = this.bi(
      `${items.length} программ · ${formatBytes(size)}`,
      `${items.length} programs · ${formatBytes(size)}`,
    );
    const detail = this.bi(
      "Системные компоненты и Центры InfinityOS защищены. Удаление необратимо; в live-режиме изменения исчезнут после перезагрузки.",
      "System components and InfinityOS Centers are protected. Removal is irreversible; in live mode changes disappear after reboot.",
    );
    const confirmed = this.confirm !== undefined
      ? await this.confirm({ title, message, detail, danger: true,
          confirmText: this.bi("Удалить", "Remove"),
          cancelText: this.bi("Отмена", "Cancel") })
      : window.confirm(`${title}\n\n${message}\n\n${detail}`);
    if (!confirmed) return;
    const result = await this.shellApi().post<Record<string, unknown>>("/api/system/programs/remove", { packages, apps });
    if (!result.ok) {
      this.programsNotice = result.error;
      this.renderPrograms(body);
      return;
    }
    this.programJob = asRecord(asRecord(result.value).job);
    this.programsNotice = this.bi("Удаление запущено…", "Removal started…");
    this.renderPrograms(body);
    this.startProgramsTimer(body);
  }

  private startProgramsTimer(body: HTMLElement): void {
    this.stopProgramsTimer();
    this.programsTimer = window.setInterval(async () => {
      const result = await this.shellApi().get<Record<string, unknown>>("/api/system/programs/job");
      if (!result.ok) return;
      this.programJob = asRecord(result.value);
      const phase = body.querySelector<HTMLElement>("[data-program-phase]");
      const percent = body.querySelector<HTMLElement>("[data-program-percent]");
      const bar = body.querySelector<HTMLElement>("[data-program-bar]");
      const log = body.querySelector<HTMLElement>("[data-program-log]");
      if (phase !== null) phase.textContent = asText(this.programJob.phase) || this.bi("Удаление…", "Removing…");
      if (percent !== null) percent.textContent = `${Math.round(asNumber(this.programJob.percent, 0))}%`;
      if (bar !== null) bar.style.width = `${Math.max(2, asNumber(this.programJob.percent, 0))}%`;
      if (log !== null) log.textContent = asArray(this.programJob.log).map(asText).join("\n");
      body.querySelector<HTMLElement>(".programs-job")?.classList.add("active");
      if (this.programJob.active !== true) {
        this.stopProgramsTimer();
        await this.loadPrograms(body);
      }
    }, 1200);
  }

  private stopProgramsTimer(): void {
    if (this.programsTimer !== undefined) {
      window.clearInterval(this.programsTimer);
      this.programsTimer = undefined;
    }
  }

  private async loadUsers(body: HTMLElement): Promise<void> {
    const [id, who, sessions] = await Promise.all([
      this.command(["id"]),
      this.command(["who"]),
      this.command(["loginctl", "list-sessions"]),
    ]);
    const idText = id.trim();
    const uidMatch = /uid=(\d+)\(([^)]*)\)/.exec(idText);
    const gidMatch = /gid=(\d+)\(([^)]*)\)/.exec(idText);
    const groupsMatch = /groups=([^\n]+)/.exec(idText);
    const hasId = idText !== "";
    const userName =
      uidMatch?.[2]?.trim() ||
      (/^\S+/.exec(who.trim())?.[0] ?? "") ||
      "infinity";
    const groupNames = (groupsMatch?.[1] ?? "")
      .split(",")
      .map((part) => /\(([^)]*)\)/.exec(part.trim())?.[1] ?? "")
      .filter((name) => name !== "");
    const shownGroups = groupNames.slice(0, 8);
    const extraGroups = groupNames.length - shownGroups.length;
    const sessionLines = sessions
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "" && !/^SESSION\b/i.test(line));
    const whoLines = who
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const sessionRows: HTMLElement[] = sessionLines.map((line) => {
      const parts = line.split(/\s+/);
      const sid = parts[0] ?? "";
      const user = parts[2] ?? parts[0] ?? "";
      return h(
        "div",
        { class: "system-row ss-session-row" },
        h("span", { class: "ss-row-icon", attrs: { "aria-hidden": "true" } }, icon("monitor", 16)),
        h(
          "div",
          { class: "ss-row-copy" },
          h("b", { text: user }),
          h("span", { text: [parts[3], parts[4]].filter((value) => value !== undefined && value !== "" && value !== "-").join(" · ") || line }),
        ),
        sid !== "" ? this.chip(`#${sid}`, "muted") : null,
      );
    });
    const whoRows: HTMLElement[] = whoLines.map((line) => {
      const parts = line.split(/\s+/);
      return h(
        "div",
        { class: "system-row ss-session-row" },
        h("span", { class: "ss-row-icon", attrs: { "aria-hidden": "true" } }, icon("monitor", 16)),
        h(
          "div",
          { class: "ss-row-copy" },
          h("b", { text: parts[0] ?? line }),
          h("span", { text: parts.slice(1).join(" ") }),
        ),
      );
    });
    const onlineRows = sessionRows.length > 0 ? sessionRows : whoRows;
    const rawDump = [
      idText,
      who.trim(),
      sessions.trim(),
    ].filter((value) => value !== "").join("\n\n");
    replace(
      body,
      this.iconCard(
        "user",
        this.t("currentUser"),
        h(
          "div",
          { class: "ss-account" },
          h("span", { class: "ss-account-avatar", attrs: { "aria-hidden": "true" } }, icon("user", 26)),
          h(
            "div",
            { class: "ss-account-copy" },
            h("b", { text: userName }),
            h("span", {
              text: hasId
                ? `UID ${uidMatch?.[1] ?? "—"} · GID ${gidMatch?.[1] ?? "—"}`
                : this.bi("UID и GID недоступны", "UID and GID unavailable"),
            }),
            shownGroups.length > 0
              ? h(
                  "div",
                  { class: "system-chips" },
                  ...shownGroups.map((group) => this.chip(group, "muted")),
                  extraGroups > 0 ? this.chip(`+${extraGroups}`, "muted") : null,
                )
              : null,
          ),
          this.chip(
            hasId
              ? this.bi("Локальная учётная запись", "Local account")
              : this.bi("Демо-значение", "Default value"),
            hasId ? "ok" : "muted",
          ),
        ),
        !hasId
          ? h("p", {
              class: "settings-note",
              text: this.bi(
                "Команда id не вернула данные — показано имя по умолчанию.",
                "The id command returned no data — showing the default user name.",
              ),
            })
          : null,
      ),
      this.iconCard(
        "monitor",
        this.t("loggedIn"),
        ...(onlineRows.length === 0
          ? [
              this.emptyState(
                "monitor",
                this.bi("Активных сеансов не найдено", "No active sessions found"),
                this.bi(
                  "Список who и loginctl пуст — возможно, команды недоступны в этой среде.",
                  "who and loginctl returned nothing — the commands may be unavailable in this environment.",
                ),
                { compact: true },
              ),
            ]
          : onlineRows),
      ),
      this.iconCard(
        "lock",
        this.t("accountActions"),
        h(
          "div",
          { class: "system-actions ss-action-row" },
          this.action(this.t("changePassword"), ["foot", "-e", "passwd"], undefined, "lock"),
          this.action(this.t("lockSession"), ["loginctl", "lock-session"], undefined, "logout"),
        ),
        rawDump === ""
          ? null
          : h(
              "details",
              { class: "ss-details" },
              h("summary", { text: this.bi("Вывод id / who / loginctl", "id / who / loginctl output") }),
              this.output(rawDump),
            ),
      ),
    );
  }

  private row(label: string, control: HTMLElement): HTMLElement {
    return h(
      "div",
      { class: "setting-row" },
      h("span", { class: "setting-label", text: label }),
      h("div", { class: "setting-control" }, control),
    );
  }

  private field(value: string, placeholder: string, onInput?: (value: string) => void): HTMLInputElement {
    const input = h("input", {
      class: "custom-app-search",
      attrs: { type: "text", value, placeholder, spellcheck: "false" },
    }) as HTMLInputElement;
    if (onInput !== undefined) input.addEventListener("input", () => onInput(input.value));
    return input;
  }

  private passwordField(input: HTMLInputElement): HTMLElement {
    const showLabel = this.bi("Показать пароль", "Show password");
    const hideLabel = this.bi("Скрыть пароль", "Hide password");
    const reveal = h(
      "button",
      {
        class: "password-reveal",
        attrs: {
          type: "button",
          "aria-label": showLabel,
          "aria-pressed": "false",
          title: showLabel,
        },
        on: {
          click: () => {
            const showing = input.type === "password";
            input.type = showing ? "text" : "password";
            reveal.replaceChildren(icon(showing ? "eyeOff" : "eye", 17));
            reveal.setAttribute("aria-label", showing ? hideLabel : showLabel);
            reveal.setAttribute("title", showing ? hideLabel : showLabel);
            reveal.setAttribute("aria-pressed", showing ? "true" : "false");
            input.focus();
          },
        },
      },
      icon("eye", 17),
    );
    return h("div", { class: "password-field" }, input, reveal);
  }

  private report(message: string): void {
    this.notify?.(message);
  }

  private selectInput(
    options: readonly [string, string][],
    value: string,
    onChange: (value: string) => void,
  ): HTMLSelectElement {
    const select = h("select", { class: "select" }) as HTMLSelectElement;
    for (const [optionValue, label] of options) {
      const option = h("option", { text: label, attrs: { value: optionValue } }) as HTMLOptionElement;
      if (optionValue === value) option.selected = true;
      select.append(option);
    }
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  private toggleInput(
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
    iconName?: string,
  ): HTMLElement {
    const checkbox = h("input", { class: "checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
    checkbox.checked = checked;
    checkbox.addEventListener("change", () => onChange(checkbox.checked));
    return h(
      "label",
      { class: "rule-toggle" },
      checkbox,
      h(
        "span",
        { class: "rule-toggle-track", attrs: { "aria-hidden": "true" } },
        h("span", { class: "rule-toggle-knob" }),
      ),
      iconName === undefined
        ? null
        : h("span", { class: "rule-toggle-glyph", attrs: { "aria-hidden": "true" } }, icon(iconName, 15)),
      h("span", { class: "rule-toggle-text", text: label }),
    );
  }

  private async readShellConfig(): Promise<Record<string, unknown>> {
    const text = await this.run(["sh", "-c", "cat ~/.config/infinityos/shell.json 2>/dev/null || true"]);
    try {
      const parsed = JSON.parse(text) as unknown;
      return parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  private sectionOf(config: Record<string, unknown>, name: string): Record<string, unknown> {
    const value = config[name];
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  }

  private async saveShellSection(name: string, values: Record<string, unknown>): Promise<void> {
    const config = await this.readShellConfig();
    config[name] = { ...this.sectionOf(config, name), ...values };
    const encoded = base64Utf8(JSON.stringify(config, null, 2));
    await this.run([
      "sh",
      "-c",
      `mkdir -p ~/.config/infinityos && printf %s ${shellQuote(encoded)} | base64 -d > ~/.config/infinityos/shell.json`,
    ]);
  }

  /** The system config, then the user's overrides, merged in that order. */
  private async readDomicileConfig(): Promise<Record<string, unknown>> {
    const [systemText, userText] = await Promise.all([
      this.run(["sh", "-c", "cat /etc/infinityos/domicile.json 2>/dev/null || true"]),
      this.run(["sh", "-c", "cat ~/.config/infinityos/domicile/config.json 2>/dev/null || true"]),
    ]);
    let base: Record<string, unknown> = {};
    for (const text of [systemText, userText]) {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (parsed !== null && typeof parsed === "object") {
          base = { ...base, ...(parsed as Record<string, unknown>) };
        }
      } catch {
        // Keep the other config.
      }
    }
    return base;
  }

  private async writeDomicileConfig(config: Record<string, unknown>): Promise<void> {
    const encoded = base64Utf8(JSON.stringify(config, null, 2));
    await this.run([
      "sh",
      "-c",
      `mkdir -p ~/.config/infinityos/domicile && printf %s ${shellQuote(encoded)} | base64 -d > ~/.config/infinityos/domicile/config.json`,
    ]);
  }

  private async saveDomicileRepeat(delayMs: number, rate: number): Promise<void> {
    const base = await this.readDomicileConfig();
    const input = asRecord(base.input);
    const keyboard = asRecord(input.keyboard);
    base.input = {
      ...input,
      keyboard: {
        ...keyboard,
        repeat: keyRepeatConfig(delayMs, rate),
      },
    };
    await this.writeDomicileConfig(base);
  }

  private async saveDomicileSpellcheck(enabled: boolean, languages: string): Promise<void> {
    const base = await this.readDomicileConfig();
    base.spellcheck = spellcheckConfig(enabled, languages);
    await this.writeDomicileConfig(base);
  }

  private async saveDomicileLockdown(
    values: Readonly<Partial<Record<LockdownKey, boolean>>>,
  ): Promise<void> {
    const base = await this.readDomicileConfig();
    base.lockdown = lockdownConfig(values);
    await this.writeDomicileConfig(base);
  }

  /**
   * The global half of the browser shield.  The shield changes one site or
   * one window; this card writes the profile defaults the engine starts every
   * new page from.  Per-site exceptions stay in the browser, not here.
   */
  private browserProtectionCard(config: Record<string, unknown>): HTMLElement {
    const browser = asRecord(config.browser);
    const profiles = asRecord(browser.profiles);
    const ids = Object.keys(profiles).filter((id) => isRecord(profiles[id]));
    if (ids.length === 0) {
      // An unset browser section means the engine's implicit Default and
      // Private profiles.  Materialise them before the first write so the
      // private window keeps its own profile.
      profiles.default = { name: "Default", color: "#0d9488" };
      profiles.private = { name: "Private", color: "#a78bfa", private: true };
      ids.push("default", "private");
    }
    const order = Array.isArray(browser.order)
      ? browser.order.filter((value): value is string => typeof value === "string")
      : [];
    ids.sort((left, right) => {
      const leftIndex = order.indexOf(left);
      const rightIndex = order.indexOf(right);
      if (leftIndex !== -1 || rightIndex !== -1) {
        if (leftIndex === -1) return 1;
        if (rightIndex === -1) return -1;
        return leftIndex - rightIndex;
      }
      return left.localeCompare(right);
    });
    const profileName = (id: string): string => {
      const entry = asRecord(profiles[id]);
      return asText(entry.name) || id;
    };
    const protectionsFor = (id: string): Record<string, unknown> =>
      asRecord(asRecord(profiles[id]).protections);
    const modeFor = (id: string): "standard" | "strict" | "off" => {
      const raw = protectionsFor(id).block_ads_and_trackers;
      if (raw === "standard" || raw === "strict" || raw === "off") return raw;
      const entry = asRecord(profiles[id]);
      return entry.private === true || id === "private" ? "strict" : "standard";
    };

    const labels: readonly [string, string, string][] = [
      ["block_third_party_cookies", "Блокировать сторонние cookie", "Block third-party cookies"],
      ["global_privacy_control", "Отправлять Global Privacy Control", "Send Global Privacy Control"],
      ["hide_local_ip_address", "Скрывать локальный IP в WebRTC", "Hide local IP address in WebRTC"],
      ["remove_tracking_from_links", "Убирать трекинг из ссылок", "Remove tracking from links"],
      ["hide_device_details", "Скрывать данные устройства", "Hide device details"],
      ["hide_cookie_banners", "Скрывать cookie-баннеры", "Hide cookie banners"],
    ];
    const toggles = new Map<string, HTMLInputElement>();
    const toggleRows = labels.map(([key, ru, en]) => {
      const toggle = this.toggleInput(this.bi(ru, en), true, () => undefined);
      toggles.set(key, toggle.querySelector("input") as HTMLInputElement);
      return toggle;
    });
    const mode = this.selectInput(
      [
        ["standard", this.bi("Стандартная", "Standard")],
        ["strict", this.bi("Строгая", "Strict")],
        ["off", this.bi("Выключена", "Off")],
      ],
      modeFor(ids[0] ?? "default"),
      () => undefined,
    );
    let selected = ids[0] ?? "default";
    const sync = (id: string): void => {
      selected = id;
      const protections = protectionsFor(id);
      mode.value = modeFor(id);
      for (const [key, input] of toggles) {
        input.checked = asBool(protections[key], true);
      }
    };
    const profileSelect = this.selectInput(
      ids.map((id) => [id, profileName(id)] as [string, string]),
      selected,
      (id) => sync(id),
    );
    const configuredDefault =
      typeof browser.default_profile === "string" ? browser.default_profile : "";
    if (configuredDefault !== "" && ids.includes(configuredDefault)) {
      profileSelect.value = configuredDefault;
      sync(configuredDefault);
    } else {
      sync(selected);
    }

    const result = h("pre", { class: "system-output", text: "" });
    const notifications = h("button", {
      class: "secondary-button",
      text: this.bi("Уведомления сайтов", "Site notifications"),
      on: {
        click: async () => {
          try {
            localStorage.setItem("infinityos.browser.pendingPanel", "permissions");
          } catch {
            // The browser still opens; its panel can be selected manually.
          }
          try {
            await this.run(["infinity-open", "--app", "browser"]);
            result.textContent = this.bi(
              "Открываю разрешения уведомлений в браузере.",
              "Opening site notification permissions in the browser.",
            );
          } catch (error) {
            result.textContent = String(error);
          }
        },
      },
    });
    const save = h("button", {
      class: "secondary-button",
      text: this.bi("Сохранить защиту браузера", "Save browser protection"),
      on: {
        click: async () => {
          const id = profileSelect.value;
          const entry = asRecord(profiles[id]);
          entry.protections = {
            ...protectionsFor(id),
            block_ads_and_trackers: mode.value,
            ...Object.fromEntries([...toggles].map(([key, input]) => [key, input.checked])),
          };
          profiles[id] = entry;
          browser.profiles = profiles;
          if (typeof browser.default_profile !== "string" || browser.default_profile === "") {
            browser.default_profile = ids.includes("default") ? "default" : ids[0] ?? "default";
          }
          if (
            (typeof browser.default_private_profile !== "string" ||
              browser.default_private_profile === "") &&
            ids.includes("private")
          ) {
            browser.default_private_profile = "private";
          }
          config.browser = browser;
          await this.writeDomicileConfig(config);
          result.textContent = this.bi(
            "Сохранено. Domicile применит настройки после перезагрузки конфига; исключения для сайтов остаются в щите браузера.",
            "Saved. Domicile applies these after the config reloads; per-site exceptions stay in the browser shield.",
          );
        },
      },
    });

    return this.iconCard(
      "shield",
      this.bi("Защита браузера", "Browser protection"),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Реклама и трекеры блокируются по умолчанию. Здесь задаются настройки профиля; щит в браузере меняет режим для одного сайта или окна.",
          "Ads and trackers are blocked by default. These are the profile defaults; the browser shield changes one site or window.",
        ),
      }),
      this.row(this.bi("Профиль", "Profile"), profileSelect),
      this.row(this.bi("Реклама и трекеры", "Ads and trackers"), mode),
      h("div", { class: "ss-toggle-grid ss-toggle-grid--compact" }, ...toggleRows),
      h("div", { class: "custom-inline-actions" }, notifications, save),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Разрешения на уведомления сайтов и их сброс — в браузере: «Уведомления сайтов».",
          "Per-site notification grants and resets are in the browser: “Site notifications”.",
        ),
      }),
      result,
    );
  }

  private async saveDomicileCursor(
    name: string,
    size: number,
    hideWhenTyping: boolean,
    hideAfterSeconds: number,
  ): Promise<void> {
    const base = await this.readDomicileConfig();
    const theme = asRecord(base.theme);
    // Domicile's DRM cursor factory consumes XCursor hotspots in image pixels,
    // like ordinary XCursor clients, so it uses the same base theme as apps.
    // Fold any legacy -Domicile alias back to the base theme name.
    theme.cursor_theme =
      name.startsWith("InfinityOS") && name.endsWith("-Domicile")
        ? name.slice(0, -"-Domicile".length)
        : name;
    theme.cursor_size = size;
    theme.cursor_hide_when_typing = hideWhenTyping;
    if (hideAfterSeconds > 0) theme.cursor_hide_after_ms = hideAfterSeconds * 1000;
    else delete theme.cursor_hide_after_ms;
    base.theme = theme;
    await this.writeDomicileConfig(base);
  }

  private async loadInput(body: HTMLElement): Promise<void> {
    const [status, config, domicile] = await Promise.all([
      this.command(["localectl", "status"]),
      this.readShellConfig(),
      this.readDomicileConfig(),
    ]);
    const input = this.sectionOf(config, "input");
    const theme = asRecord(domicile.theme);
    const layout = this.field(String(input.kb_layout ?? "us,ru"), "us,ru");
    const presetRow = h("div", { class: "system-actions ss-preset-row" });
    const presetButtons: HTMLButtonElement[] = [];
    const syncPresets = (): void => {
      const current = new Set(
        layout.value
          .split(",")
          .map((item) => item.trim().toLowerCase())
          .filter((item) => item !== ""),
      );
      for (const button of presetButtons) {
        const active = current.has(button.dataset.code ?? "");
        button.classList.toggle("selected", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      }
    };
    for (const code of ["us", "ru", "de", "fr", "es", "ua", "pl", "tr", "cn", "jp"]) {
      const button = h("button", {
        class: "secondary-button",
        text: code.toUpperCase(),
        dataset: { code },
        on: {
          click: () => {
            const current = layout.value
              .split(",")
              .map((item) => item.trim())
              .filter((item) => item !== "");
            const index = current.findIndex((item) => item.toLowerCase() === code);
            if (index >= 0) current.splice(index, 1);
            else current.push(code);
            layout.value = current.join(",");
            syncPresets();
          },
        },
      }) as HTMLButtonElement;
      presetButtons.push(button);
      presetRow.append(button);
    }
    layout.addEventListener("input", syncPresets);
    syncPresets();
    const indicator = this.toggleInput(
      this.t("layoutIndicator"),
      this.getLayoutIndicator?.() ?? true,
      (checked) => this.setLayoutIndicator?.(checked),
    );
    const configuredCursorRaw =
      typeof theme.cursor_theme === "string" ? theme.cursor_theme : "InfinityOS";
    const configuredCursor = configuredCursorRaw.endsWith("-Domicile")
      ? configuredCursorRaw.slice(0, -"-Domicile".length)
      : configuredCursorRaw;
    const cursorChoices: [string, string][] = [
      ["InfinityOS", "InfinityOS"],
      ["InfinityOS-Light", "InfinityOS Light"],
      ["InfinityOS-Neon", "InfinityOS Neon"],
      ["InfinityOS-Mint", "InfinityOS Mint"],
      ["InfinityOS-Rose", "InfinityOS Rose"],
      ["InfinityOS-Gold", "InfinityOS Gold"],
      ["InfinityOS-Ocean", "InfinityOS Ocean"],
      ["InfinityOS-Mono", "InfinityOS Mono"],
      ["InfinityOS-Pixel", "InfinityOS Pixel"],
      ["InfinityOS-Shadow", "InfinityOS Shadow"],
      ["InfinityOS-Ice", "InfinityOS Ice"],
      ["InfinityOS-Crimson", "InfinityOS Crimson"],
      ["Adwaita", "Adwaita"],
    ];
    // Keep an installed third-party theme selectable instead of silently
    // rewriting it to InfinityOS when the page opens.
    if (configuredCursor !== "" && !cursorChoices.some(([id]) => id === configuredCursor)) {
      cursorChoices.push([configuredCursor, configuredCursor]);
    }
    const cursorTheme = this.selectInput(
      cursorChoices,
      configuredCursor === "" ? "InfinityOS" : configuredCursor,
      () => undefined,
    );
    const cursorSize = this.field(String(theme.cursor_size ?? 24), "24");
    const cursorHideTyping = this.toggleInput(
      this.bi("Скрывать курсор при наборе", "Hide cursor while typing"),
      theme.cursor_hide_when_typing === true,
      () => undefined,
    );
    const cursorHideAfter = this.field(
      String(
        typeof theme.cursor_hide_after_ms === "number"
          ? Math.round(theme.cursor_hide_after_ms / 1000)
          : 0,
      ),
      "0",
    );
    cursorHideAfter.type = "number";
    cursorHideAfter.min = "0";
    cursorHideAfter.step = "1";
    const cursorResult = h("pre", { class: "system-output", text: "" });
    const saveCursor = h("button", {
      class: "secondary-button",
      text: this.bi("Сохранить курсор", "Save cursor"),
      on: {
        click: async () => {
          const existing = await this.run([
            "sh",
            "-c",
            "cat ~/.config/infinityos/domicile/session.env 2>/dev/null || true",
          ]);
          const kept = existing
            .split("\n")
            .filter(
              (line) =>
                !/^export\s+(XCURSOR_THEME|XCURSOR_SIZE|WLR_NO_HARDWARE_CURSORS)=/.test(
                  line.trim(),
                ),
            )
            .join("\n")
            .trim();
          const content = [
            kept === "" ? "" : kept,
            `export XCURSOR_THEME=${shellQuote(cursorTheme.value.trim() || "InfinityOS")}`,
            `export XCURSOR_SIZE=${shellQuote(cursorSize.value.trim() || "24")}`,
          ]
            .filter((line) => line !== "")
            .join("\n");
          const encoded = base64Utf8(content + "\n");
          await this.run([
            "sh",
            "-c",
            `mkdir -p ~/.config/infinityos/domicile && printf %s ${shellQuote(encoded)} | base64 -d > ~/.config/infinityos/domicile/session.env`,
          ]);
          const name = cursorTheme.value.trim() || "InfinityOS";
          const size = Math.max(12, Math.min(96, Number(cursorSize.value) || 24));
          this.settings?.set({ cursorTheme: name, cursorSize: size });
          await this.saveDomicileCursor(
            name,
            size,
            (cursorHideTyping.querySelector("input") as HTMLInputElement).checked,
            Math.max(0, Math.round(Number(cursorHideAfter.value) || 0)),
          );
          const applied = await this.shellApi().post<Record<string, unknown>>(
            "/api/appearance/theme",
            { kind: "cursor", name, size },
          );
          const payload = (applied.value ?? {}) as Record<string, unknown>;
          cursorResult.textContent =
            applied.ok && payload.ok !== false
              ? this.bi("Курсор применён.", "Cursor applied.")
              : this.bi(
                  "Сохранено. Перезапустите сеанс Infinity.",
                  "Saved. Restart the Infinity session.",
                );
        },
      },
    });
    const variant = this.field(String(input.kb_variant ?? ""), "");
    const options = this.field(String(input.kb_options ?? "grp:alt_shift_toggle"), "grp:alt_shift_toggle");
    const model = this.field(String(input.kb_model ?? ""), "");
    const result = h("pre", { class: "system-output", text: "" });
    const save = h("button", {
      class: "primary-button",
      text: this.bi("Сохранить", "Save"),
      on: {
        click: async () => {
          await this.saveShellSection("input", {
            kb_layout: layout.value.trim(),
            kb_variant: variant.value.trim(),
            kb_options: options.value.trim(),
            kb_model: model.value.trim(),
          });
          await this.saveDomicileKeyboard(layout.value.trim(), variant.value.trim(), options.value.trim(), model.value.trim());
          result.textContent = this.bi(
            "Настройки клавиатуры сохранены. Для Infinity применится после перезапуска сеанса.",
            "Keyboard settings saved. For Infinity they apply after the session restarts.",
          );
        },
      },
    });
    const apply = h("button", {
      class: "secondary-button",
      text: this.bi("Применить через localectl", "Apply via localectl"),
      on: {
        click: async () => {
          result.textContent = await this.command([
            "sh",
            "-c",
            `pkexec localectl set-x11-keymap ${shellQuote(layout.value.trim())} ${shellQuote(model.value.trim())} ${shellQuote(variant.value.trim())} ${shellQuote(options.value.trim())}`,
          ]);
        },
      },
    });
    const inputSection = asRecord(domicile.input);
    const mouse = (
      inputSection.mouse !== null && typeof inputSection.mouse === "object"
        ? inputSection.mouse
        : {}
    ) as Record<string, unknown>;
    const touchpad = (
      inputSection.touchpad !== null && typeof inputSection.touchpad === "object"
        ? inputSection.touchpad
        : {}
    ) as Record<string, unknown>;
    const mouseSpeed = this.field(String(mouse.speed ?? 0), "0");
    const mouseAccel = this.selectInput(
      [
        ["adaptive", this.bi("Адаптивное", "Adaptive")],
        ["flat", this.bi("Плоское", "Flat")],
      ],
      String(mouse.accel_profile ?? "adaptive"),
      () => undefined,
    );
    const mouseNatural = this.toggleInput(this.bi("Натуральная прокрутка", "Natural scrolling"), mouse.natural_scroll === true, () => undefined);
    const mouseMiddle = this.toggleInput(this.bi("Эмуляция средней кнопки", "Middle-button emulation"), mouse.middle_emulation === true, () => undefined);
    const mouseScrollFactor = this.field(String(mouse.scroll_factor ?? 1), "1");
    const touchSpeed = this.field(String(touchpad.speed ?? 0), "0");
    const touchAccel = this.selectInput(
      [
        ["adaptive", this.bi("Адаптивное", "Adaptive")],
        ["flat", this.bi("Плоское", "Flat")],
      ],
      String(touchpad.accel_profile ?? "adaptive"),
      () => undefined,
    );
    const touchTap = this.toggleInput(this.bi("Тап вместо нажатия", "Tap to click"), touchpad.tap !== false, () => undefined);
    const touchTapMap = this.selectInput(
      [
        ["lrm", "LRM"],
        ["lmr", "LMR"],
      ],
      String(touchpad.tap_button_map ?? "lrm"),
      () => undefined,
    );
    const touchNatural = this.toggleInput(this.bi("Натуральная прокрутка", "Natural scrolling"), touchpad.natural_scroll === true, () => undefined);
    const touchClick = this.selectInput(
      [
        ["default", this.bi("По умолчанию", "Default")],
        ["clickfinger", "Clickfinger"],
        ["button_areas", this.bi("Зоны кнопок", "Button areas")],
      ],
      String(touchpad.click_method ?? "default"),
      () => undefined,
    );
    const touchScroll = this.selectInput(
      [
        ["default", this.bi("По умолчанию", "Default")],
        ["two_finger", this.bi("Два пальца", "Two fingers")],
        ["edge", this.bi("Край", "Edge")],
        ["on_button_down", this.bi("При нажатии", "On button down")],
      ],
      String(touchpad.scroll_method ?? "default"),
      () => undefined,
    );
    const touchTyping = this.selectInput(
      [
        ["enabled", this.bi("Включено", "Enabled")],
        ["disabled", this.bi("Выключено", "Disabled")],
        ["internal", this.bi("Только внутренний", "Internal only")],
        ["libinput", "libinput"],
      ],
      String(touchpad.disable_while_typing ?? "enabled"),
      () => undefined,
    );
    const touchScrollAcceleration = this.toggleInput(
      this.bi("Ускорение прокрутки", "Scroll acceleration"),
      touchpad.scroll_acceleration !== false,
      () => undefined,
    );
    const touchTapDrag = this.toggleInput(this.bi("Тап-драг", "Tap-and-drag"), touchpad.tap_drag !== false, () => undefined);
    const touchDragLock = this.toggleInput(this.bi("Фиксация драга", "Drag lock"), touchpad.drag_lock === true, () => undefined);
    const touchMiddle = this.toggleInput(
      this.bi("Эмуляция средней кнопки", "Middle-button emulation"),
      touchpad.middle_emulation === true,
      () => undefined,
    );
    const touchScrollFactor = this.field(String(touchpad.scroll_factor ?? 1), "1");
    const touchPause = this.field(String(touchpad.typing_pause_ms ?? 200), "200");
    const touchRepeatPause = this.field(String(touchpad.typing_repeat_pause_ms ?? 500), "500");
    const syncTouchPauses = (): void => {
      const libinput = touchTyping.value === "libinput";
      touchPause.disabled = libinput;
      touchRepeatPause.disabled = libinput;
    };
    touchTyping.addEventListener("change", syncTouchPauses);
    syncTouchPauses();
    const keyboard = asRecord(inputSection.keyboard);
    const repeat = asRecord(keyboard.repeat);
    const repeatDelay = this.field(String(repeat.delay_ms ?? 500), "500");
    const repeatRate = this.field(String(repeat.rate ?? 25), "25");
    const repeatResult = h("pre", { class: "system-output", text: "" });
    const saveRepeat = h("button", {
      class: "secondary-button",
      text: this.bi("Сохранить повтор", "Save key repeat"),
      on: {
        click: async () => {
          await this.saveDomicileRepeat(
            Number(repeatDelay.value) || 0,
            Number(repeatRate.value) || 0,
          );
          repeatResult.textContent = this.bi(
            "Повтор клавиш сохранён. Применится после перезапуска сеанса.",
            "Key repeat saved. It applies after the session restarts.",
          );
        },
      },
    });
    const pointerResult = h("pre", { class: "system-output", text: "" });
    const savePointer = h("button", {
      class: "primary-button",
      text: this.bi("Сохранить мышь и тачпад", "Save mouse and touchpad"),
      on: {
        click: async () => {
          await this.saveDomicileMouse(
            {
              speed: Number(mouseSpeed.value) || 0,
              accel_profile: mouseAccel.value,
              natural_scroll: (mouseNatural.querySelector("input") as HTMLInputElement).checked,
              middle_emulation: (mouseMiddle.querySelector("input") as HTMLInputElement).checked,
              scroll_factor: Number(mouseScrollFactor.value) || 1,
            },
            {
              speed: Number(touchSpeed.value) || 0,
              accel_profile: touchAccel.value,
              tap: (touchTap.querySelector("input") as HTMLInputElement).checked,
              tap_button_map: touchTapMap.value,
              natural_scroll: (touchNatural.querySelector("input") as HTMLInputElement).checked,
              click_method: touchClick.value,
              scroll_method: touchScroll.value,
              disable_while_typing: touchTyping.value,
              scroll_acceleration:
                (touchScrollAcceleration.querySelector("input") as HTMLInputElement).checked,
              tap_drag: (touchTapDrag.querySelector("input") as HTMLInputElement).checked,
              drag_lock: (touchDragLock.querySelector("input") as HTMLInputElement).checked,
              middle_emulation: (touchMiddle.querySelector("input") as HTMLInputElement).checked,
              scroll_factor: Number(touchScrollFactor.value) || 1,
              typing_pause_ms: Math.max(0, Math.round(Number(touchPause.value) || 0)),
              typing_repeat_pause_ms: Math.max(0, Math.round(Number(touchRepeatPause.value) || 0)),
            },
          );
          pointerResult.textContent = this.bi(
            "Настройки указателя сохранены в профиль Infinity. Они применятся после перезапуска сеанса Infinity.",
            "Pointer settings saved to the Infinity profile. They apply after the Infinity session restarts.",
          );
        },
      },
    });
    const stateMap = new Map<string, string>();
    for (const raw of status.split(/\r?\n/)) {
      const line = raw.trim();
      const index = line.indexOf(":");
      if (index > 0) stateMap.set(line.slice(0, index).trim().toLowerCase(), line.slice(index + 1).trim());
    }
    const stateRows: (HTMLElement | null)[] = [
      stateMap.get("system locale") !== undefined
        ? this.kvRow(this.bi("Системная локаль", "System locale"), stateMap.get("system locale") ?? "")
        : null,
      stateMap.get("vc keymap") !== undefined
        ? this.kvRow(this.bi("Консольная раскладка", "Console keymap"), stateMap.get("vc keymap") ?? "")
        : null,
      stateMap.get("x11 layout") !== undefined
        ? this.kvRow(this.bi("Раскладка X11", "X11 layout"), stateMap.get("x11 layout") ?? "")
        : null,
      stateMap.get("x11 model") !== undefined
        ? this.kvRow(this.bi("Модель X11", "X11 model"), stateMap.get("x11 model") ?? "")
        : null,
      stateMap.get("x11 variant") !== undefined
        ? this.kvRow(this.bi("Вариант X11", "X11 variant"), stateMap.get("x11 variant") ?? "")
        : null,
      stateMap.get("x11 options") !== undefined
        ? this.kvRow(this.bi("Опции X11", "X11 options"), stateMap.get("x11 options") ?? "")
        : null,
    ];
    const visibleStateRows = stateRows.filter((row): row is HTMLElement => row !== null);
    replace(
      body,
      this.iconCard(
        "keyboard",
        this.bi("Раскладка клавиатуры", "Keyboard layout"),
        this.row(this.bi("Раскладки", "Layouts"), layout),
        this.row(this.t("layoutPresets"), presetRow),
        this.row(this.bi("Вариант", "Variant"), variant),
        this.row(this.bi("Переключение", "Switching"), options),
        this.row(this.bi("Модель", "Model"), model),
        indicator,
        h("p", { class: "settings-note", text: this.t("layoutHint") }),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Пример: us,ru и grp:alt_shift_toggle. Для Wayland/Infinity настройка применяется после перезапуска сеанса.",
            "Example: us,ru and grp:alt_shift_toggle. On Wayland/Infinity the setting applies after the session restarts.",
          ),
        }),
        h("div", { class: "custom-inline-actions" }, save, apply),
        result,
      ),
      this.iconCard(
        "activity",
        this.bi("Повтор клавиш", "Key repeat"),
        this.row(this.bi("Задержка, мс", "Delay, ms"), repeatDelay),
        this.row(this.bi("Частота, раз/с", "Rate, repeats/s"), repeatRate),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "0 в частоте выключает повтор. Значения применяются к native-окнам и страницам.",
            "A rate of 0 turns repeat off. The values apply to native windows and pages.",
          ),
        }),
        h("div", { class: "custom-inline-actions" }, saveRepeat),
        repeatResult,
      ),
      this.iconCard(
        "pointer",
        this.bi("Курсор", "Cursor"),
        this.row(this.bi("Тема курсора", "Cursor theme"), cursorTheme),
        this.row(this.bi("Размер", "Size"), cursorSize),
        cursorHideTyping,
        this.row(this.bi("Скрывать после, с (0 — никогда)", "Hide after, s (0 = never)"), cursorHideAfter),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Domicile рисует курсор на DRM-плоскости; отдельного программного курсора нет. Изменения применяются после перезапуска сеанса Infinity.",
            "Domicile draws the cursor on the DRM plane; there is no separate software cursor. Changes apply after restarting the Infinity session.",
          ),
        }),
        h("div", { class: "custom-inline-actions" }, saveCursor),
        cursorResult,
      ),
      this.iconCard(
        "pointer",
        this.bi("Мышь", "Mouse"),
        this.row(this.bi("Скорость (-1…1)", "Speed (-1…1)"), mouseSpeed),
        this.row(this.bi("Ускорение", "Acceleration"), mouseAccel),
        mouseNatural,
        mouseMiddle,
        this.row(this.bi("Множитель прокрутки", "Scroll factor"), mouseScrollFactor),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Настройки записываются в конфигурацию Infinity и применяются после перезапуска сеанса.",
            "The settings are written to the Infinity configuration and apply after the session restarts.",
          ),
        }),
      ),
      this.iconCard(
        "grid",
        this.bi("Тачпад", "Touchpad"),
        this.row(this.bi("Скорость (-1…1)", "Speed (-1…1)"), touchSpeed),
        this.row(this.bi("Ускорение", "Acceleration"), touchAccel),
        touchTap,
        this.row(this.bi("Кнопки тапа", "Tap buttons"), touchTapMap),
        touchNatural,
        this.row(this.bi("Клик", "Click"), touchClick),
        this.row(this.bi("Прокрутка", "Scrolling"), touchScroll),
        this.row(this.bi("Во время набора", "While typing"), touchTyping),
        touchScrollAcceleration,
        touchTapDrag,
        touchDragLock,
        touchMiddle,
        this.row(this.bi("Множитель прокрутки", "Scroll factor"), touchScrollFactor),
        this.row(this.bi("Пауза после набора, мс", "Pause after typing, ms"), touchPause),
        this.row(this.bi("Пауза при наборе, мс", "Pause while typing, ms"), touchRepeatPause),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Для режима libinput паузы задаёт libinput; поля отключены. Остальные значения применяются после перезапуска сеанса.",
            "In libinput mode its own timers set the pauses; the fields are disabled. Other values apply after the session restarts.",
          ),
        }),
        h("div", { class: "custom-inline-actions" }, savePointer),
        pointerResult,
      ),
      this.iconCard(
        "keyboard",
        this.i18n.t("osk.title"),
        h("p", { class: "settings-note", text: this.i18n.t("osk.hint") }),
        h(
          "div",
          { class: "custom-inline-actions" },
          h(
            "button",
            {
              class: "secondary-button",
              attrs: { type: "button" },
              on: { click: () => this.showKeyboard?.() },
            },
            icon("keyboard", 14),
            h("span", { text: this.i18n.t("osk.title") }),
          ),
        ),
      ),
      this.iconCard(
        "info",
        this.bi("Текущее состояние", "Current state"),
        visibleStateRows.length === 0
          ? this.emptyState(
              "info",
              this.bi("Состояние ввода недоступно", "Input state is unavailable"),
              this.bi(
                "localectl не вернул данные. Настройки выше всё равно можно сохранить в профиль Infinity.",
                "localectl returned no data. The settings above can still be saved to the Infinity profile.",
              ),
              { compact: true },
            )
          : this.kvGrid(...visibleStateRows),
      ),
    );
  }

  private async saveDomicileMouse(
    mouse: Record<string, unknown>,
    touchpad: Record<string, unknown>,
  ): Promise<void> {
    const systemText = await this.run([
      "sh",
      "-c",
      "cat /etc/infinityos/domicile.json 2>/dev/null || true",
    ]);
    const userText = await this.run([
      "sh",
      "-c",
      "cat ~/.config/infinityos/domicile/config.json 2>/dev/null || true",
    ]);
    let base: Record<string, unknown> = {};
    for (const text of [systemText, userText]) {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (parsed !== null && typeof parsed === "object") {
          base = { ...base, ...(parsed as Record<string, unknown>) };
        }
      } catch {
        // Keep the other config.
      }
    }
    const input = (base.input !== null && typeof base.input === "object" ? base.input : {}) as Record<string, unknown>;
    base.input = {
      ...input,
      mouse: { ...asRecord(input.mouse), ...mouse },
      touchpad: { ...asRecord(input.touchpad), ...touchpad },
    };
    const encoded = base64Utf8(JSON.stringify(base, null, 2));
    await this.run([
      "sh",
      "-c",
      `mkdir -p ~/.config/infinityos/domicile && printf %s ${shellQuote(encoded)} | base64 -d > ~/.config/infinityos/domicile/config.json`,
    ]);
  }

  private async saveDomicileKeyboard(
    layout: string,
    variant: string,
    options: string,
    model: string,
  ): Promise<void> {
    const systemText = await this.run([
      "sh",
      "-c",
      "cat /etc/infinityos/domicile.json 2>/dev/null || true",
    ]);
    const userText = await this.run([
      "sh",
      "-c",
      "cat ~/.config/infinityos/domicile/config.json 2>/dev/null || true",
    ]);
    let base: Record<string, unknown> = {};
    for (const text of [systemText, userText]) {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (parsed !== null && typeof parsed === "object") {
          base = { ...base, ...(parsed as Record<string, unknown>) };
        }
      } catch {
        // Keep the other config.
      }
    }
    const input = (base.input !== null && typeof base.input === "object" ? base.input : {}) as Record<string, unknown>;
    const keyboard = (
      input.keyboard !== null && typeof input.keyboard === "object" ? input.keyboard : {}
    ) as Record<string, unknown>;
    const layouts = layout
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
    const codes = layouts.length === 0 ? ["us"] : layouts;
    const seen = new Set<string>();
    const keymaps = codes.map((code, index) => {
      let name = variant === "" ? code : `${code}-${variant}`;
      if (seen.has(name)) name = `${name}-${index + 1}`;
      seen.add(name);
      return {
        name,
        xkb_layout: code,
        ...(variant === "" ? {} : { xkb_variant: variant }),
        ...(model === "" ? {} : { xkb_model: model }),
        ...(options === ""
          ? {}
          : { xkb_options: options.split(/[\s,]+/).filter((item) => item !== "") }),
      };
    });
    // `keymaps` and the top-level xkb_* fields are mutually exclusive: an
    // entry's unset fields take the defaults, and the desktop switches with
    // `keymap next`. Keep only the non-keymap keyboard settings.
    const {
      xkb_layout: _xkbLayout,
      xkb_variant: _xkbVariant,
      xkb_model: _xkbModel,
      xkb_options: _xkbOptions,
      ...keyboardRest
    } = keyboard;
    base.input = {
      ...input,
      keyboard: {
        ...keyboardRest,
        keymaps,
      },
    };
    const encoded = base64Utf8(JSON.stringify(base, null, 2));
    await this.run([
      "sh",
      "-c",
      `mkdir -p ~/.config/infinityos/domicile && printf %s ${shellQuote(encoded)} | base64 -d > ~/.config/infinityos/domicile/config.json`,
    ]);
  }

  private async loadLanguage(body: HTMLElement): Promise<void> {
    const [locale, time, domicile] = await Promise.all([
      this.command(["localectl", "status"]),
      this.command(["timedatectl"]),
      this.readDomicileConfig(),
    ]);
    const language = this.selectInput(
      [
        ["ru", this.bi("Русский", "Russian")],
        ["en", "English"],
      ],
      this.getLanguage?.() ?? "ru",
      (value) => {
        this.i18n.setLanguage(value === "en" ? "en" : "ru");
        this.setLanguage?.(value === "en" ? "en" : "ru");
        this.open("language");
      },
    );
    const localeField = this.field(
      /System Locale:\s*LANG=([^\s]+)/.exec(locale)?.[1] ?? "ru_RU.UTF-8",
      "ru_RU.UTF-8 / en_US.UTF-8",
    );
    const timezoneField = this.field(
      /Time zone:\s*([^\s]+)/.exec(time)?.[1] ?? "Europe/Moscow",
      "Europe/Moscow",
    );
    const result = h("pre", { class: "system-output", text: "" });
    const applyLocale = h("button", {
      class: "secondary-button",
      text: this.bi("Применить локаль", "Apply locale"),
      on: {
        click: async () => {
          result.textContent = await this.command([
            "sh",
            "-c",
            `pkexec localectl set-locale ${shellQuote(`LANG=${localeField.value.trim()}`)}`,
          ]);
        },
      },
    });
    const applyTimezone = h("button", {
      class: "secondary-button",
      text: this.bi("Применить часовой пояс", "Apply time zone"),
      on: {
        click: async () => {
          result.textContent = await this.command([
            "sh",
            "-c",
            `pkexec timedatectl set-timezone ${shellQuote(timezoneField.value.trim())}`,
          ]);
        },
      },
    });
    const spell = asRecord(domicile.spellcheck);
    const spellEnabled = this.toggleInput(
      this.bi("Проверять орфографию", "Check spelling"),
      spell.enabled !== false,
      () => undefined,
    );
    const spellLanguages = this.field(
      Array.isArray(spell.languages)
        ? spell.languages.filter((item): item is string => typeof item === "string").join(", ")
        : "en-US",
      "en-US, ru-RU",
    );
    const spellResult = h("pre", { class: "system-output", text: "" });
    const saveSpell = h("button", {
      class: "secondary-button",
      text: this.bi("Сохранить проверку", "Save spelling"),
      on: {
        click: async () => {
          await this.saveDomicileSpellcheck(
            (spellEnabled.querySelector("input") as HTMLInputElement).checked,
            spellLanguages.value,
          );
          spellResult.textContent = this.bi(
            "Сохранено. Проверка работает в страницах и приложениях Domicile.",
            "Saved. Spelling works in Domicile pages and apps.",
          );
        },
      },
    });
    const parseStateMap = (text: string): Map<string, string> => {
      const map = new Map<string, string>();
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        const index = line.indexOf(":");
        if (index > 0) map.set(line.slice(0, index).trim().toLowerCase(), line.slice(index + 1).trim());
      }
      return map;
    };
    const localeMap = parseStateMap(locale);
    const timeMap = parseStateMap(time);
    const stateRows: (HTMLElement | null)[] = [
      localeMap.get("system locale") !== undefined
        ? this.kvRow(this.bi("Системная локаль", "System locale"), localeMap.get("system locale") ?? "")
        : null,
      localeMap.get("vc keymap") !== undefined
        ? this.kvRow(this.bi("Консольная раскладка", "Console keymap"), localeMap.get("vc keymap") ?? "")
        : null,
      localeMap.get("x11 layout") !== undefined
        ? this.kvRow(this.bi("Раскладка X11", "X11 layout"), localeMap.get("x11 layout") ?? "")
        : null,
      timeMap.get("time zone") !== undefined
        ? this.kvRow(this.bi("Часовой пояс", "Time zone"), timeMap.get("time zone") ?? "")
        : null,
      timeMap.get("local time") !== undefined
        ? this.kvRow(this.bi("Местное время", "Local time"), timeMap.get("local time") ?? "")
        : null,
      timeMap.get("ntp service") !== undefined
        ? this.kvRow(
            "NTP",
            this.chip(timeMap.get("ntp service") ?? "", timeMap.get("ntp service") === "active" ? "ok" : "muted"),
          )
        : null,
    ];
    const visibleStateRows = stateRows.filter((row): row is HTMLElement => row !== null);
    replace(
      body,
      this.iconCard(
        "globe",
        this.bi("Язык интерфейса", "Interface language"),
        this.row(this.bi("Язык Infinity", "Infinity language"), language),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Сейчас доступны русский и английский. Остальные языки будут добавляться по мере перевода.",
            "Russian and English are available now. More languages will be added as translations are ready.",
          ),
        }),
      ),
      this.iconCard(
        "clock",
        this.bi("Системная локаль и время", "System locale and time"),
        this.row("LANG", localeField),
        this.row(this.bi("Часовой пояс", "Time zone"), timezoneField),
        h("div", { class: "custom-inline-actions" }, applyLocale, applyTimezone),
        result,
      ),
      this.iconCard(
        "doc",
        this.bi("Проверка орфографии", "Spell checking"),
        spellEnabled,
        this.row(this.bi("Языки", "Languages"), spellLanguages),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Теги через запятую, например en-US, ru-RU. Словари уже в образе; слова никуда не отправляются.",
            "Comma-separated tags, such as en-US, ru-RU. Dictionaries ship in the image; words are never sent anywhere.",
          ),
        }),
        h("div", { class: "custom-inline-actions" }, saveSpell),
        spellResult,
      ),
      this.iconCard(
        "info",
        this.bi("Текущее состояние", "Current state"),
        visibleStateRows.length === 0
          ? this.emptyState(
              "info",
              this.bi("Локаль и время недоступны", "Locale and time are unavailable"),
              this.bi(
                "localectl и timedatectl не вернули данные. Значения выше можно изменить и применить вручную.",
                "localectl and timedatectl returned no data. You can still edit and apply the values above manually.",
              ),
              { compact: true },
            )
          : this.kvGrid(...visibleStateRows),
      ),
    );
  }

  private aiRow(label: string, control: HTMLElement, wide = false): HTMLElement {
    return h(
      "div",
      { class: `setting-row${wide ? " is-wide" : ""}` },
      h("span", { class: "setting-label", text: label }),
      h("div", { class: "setting-control" }, control),
    );
  }

  private aiText(value: unknown, placeholder: string): HTMLInputElement {
    return h("input", {
      class: "custom-app-search",
      attrs: { type: "text", value: asText(value), placeholder, spellcheck: "false" },
    }) as HTMLInputElement;
  }

  private aiNumber(
    value: unknown,
    fallback: number,
    options: { min?: number; max?: number; step?: string | number } = {},
  ): HTMLInputElement {
    const attrs: Record<string, string | number> = {
      type: "number",
      value: String(asNumber(value, fallback)),
      step: options.step ?? 1,
    };
    if (options.min !== undefined) attrs.min = options.min;
    if (options.max !== undefined) attrs.max = options.max;
    return h("input", { class: "custom-app-search", attrs }) as HTMLInputElement;
  }

  private aiSelect(
    options: readonly (readonly [string, string])[],
    value: string,
  ): HTMLSelectElement {
    const select = h("select", { class: "select" }) as HTMLSelectElement;
    for (const [optionValue, label] of options) {
      const option = h("option", { text: label, attrs: { value: optionValue } }) as HTMLOptionElement;
      if (optionValue === value) option.selected = true;
      select.append(option);
    }
    return select;
  }

  private aiCheck(label: string, checked: boolean): HTMLInputElement {
    const input = h("input", {
      class: "checkbox",
      attrs: { type: "checkbox", "aria-label": label },
    }) as HTMLInputElement;
    input.checked = checked;
    return input;
  }

  private aiSecretControl(value: unknown, placeholder: string): { control: HTMLElement; input: HTMLInputElement } {
    const input = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "password",
        value: asText(value),
        placeholder,
        spellcheck: "false",
        autocomplete: "off",
      },
    }) as HTMLInputElement;
    const toggle = h("button", {
      class: "secondary-button",
      text: this.bi("Показать", "Show"),
      attrs: { type: "button" },
      on: {
        click: () => {
          const reveal = input.type === "password";
          input.type = reveal ? "text" : "password";
          toggle.textContent = reveal ? this.bi("Скрыть", "Hide") : this.bi("Показать", "Show");
        },
      },
    });
    return {
      control: h("div", { class: "ai-secret" }, input, toggle),
      input,
    };
  }

  private aiButton(
    label: string,
    onClick: (button: HTMLButtonElement) => void,
    primary = false,
  ): HTMLButtonElement {
    const button = h("button", {
      class: primary ? "primary-button" : "secondary-button",
      text: label,
      attrs: { type: "button" },
    }) as HTMLButtonElement;
    button.addEventListener("click", () => onClick(button));
    return button;
  }

  private inputNumber(input: HTMLInputElement, fallback: number): number {
    const value = Number(input.value);
    return Number.isFinite(value) ? value : fallback;
  }

  private inputInt(input: HTMLInputElement, fallback: number): number {
    return Math.round(this.inputNumber(input, fallback));
  }

  private async loadAi(body: HTMLElement): Promise<void> {
    const api = this.shellApi();
    const [
      fileConfig,
      aiStatus,
      speechSettings,
      speechGlobalStatus,
      qdrantStatus,
      discoveredRaw,
      modelsStatus,
      autostartStatus,
    ] = await Promise.all([
      this.readShellConfig(),
      api.get<Record<string, unknown>>("/api/ai/status"),
      api.get<Record<string, unknown>>("/api/settings/speech"),
      api.get<Record<string, unknown>>("/api/speech/global"),
      api.get<Record<string, unknown>>("/api/qdrant/status"),
      this.run([
        "sh",
        "-c",
        "find ~/Models -maxdepth 2 -name '*.gguf' 2>/dev/null | sort",
      ]).catch(() => ""),
      api.get<Record<string, unknown>>("/api/models/status"),
      api.get<Record<string, unknown>>("/api/models/autostart"),
    ]);

    const aiStatusValue = aiStatus.ok ? asRecord(aiStatus.value) : {};
    const aiFromApi = asRecord(aiStatusValue.config);
    const ai = Object.keys(aiFromApi).length > 0 ? aiFromApi : this.sectionOf(fileConfig, "ai");
    const agent = this.sectionOf(fileConfig, "agent");
    const knowledge = this.sectionOf(fileConfig, "knowledge");
    const speechValue = speechSettings.ok ? asRecord(speechSettings.value) : {};
    let savedTts = isRecord(speechValue.tts) ? speechValue.tts : this.sectionOf(fileConfig, "tts");
    let savedStt = isRecord(speechValue.stt) ? speechValue.stt : this.sectionOf(fileConfig, "stt");
    let availability = asRecord(speechValue.availability);
    const qdrantValue = qdrantStatus.ok ? asRecord(qdrantStatus.value) : {};
    const globalValue = speechGlobalStatus.ok ? asRecord(speechGlobalStatus.value) : {};

    const L = (ru: string, en: string): string => this.bi(ru, en);
    const aiSections: { node: HTMLElement; title: string }[] = [];
    const aiCard = (title: string, ...children: (Node | string | null)[]): HTMLElement => {
      const section = this.card(title, ...children);
      section.classList.add("ai-card");
      aiSections.push({ node: section, title });
      return section;
    };

    const engineLabel = asText(ai.provider) || "local";
    const bridge = asRecord(aiStatusValue.bridge);
    const engineStatus = asRecord(aiStatusValue.status);
    const hermes = asRecord(engineStatus.hermes);
    const running = bridge.running === true || engineStatus.running === true;
    const localStatus = running
      ? `llama.cpp ${L("готов", "ready")}${asText(bridge.model) !== "" ? ` · ${asText(bridge.model)}` : ""}`
      : `llama.cpp: ${L("не запущен", "not running")}`;
    const providerStatus =
      engineLabel === "local"
        ? ""
        : `${L("Провайдер", "Provider")}: ${engineLabel}${asText(ai.base_url) !== "" ? ` (${asText(ai.base_url)})` : ""}. `;
    const hermesSummary = `Hermes: ${hermes.running === true ? L("запущен", "running") : L("остановлен", "stopped")}`;
    const banner = h("p", {
      class: "ai-status-banner",
      attrs: { "data-state": aiStatus.ok ? "ok" : "error" },
      text: aiStatus.ok
        ? `${providerStatus}${localStatus}. ${hermesSummary}. ${L(
            "Параметры ниже применяются к агенту, заметкам, книгам и ZIM.",
            "The settings below apply to the agent, notes, books and ZIM.",
          )}`
        : `${L("API оболочки недоступно", "Shell API unavailable")}: ${this.humanizeApiError(aiStatus.error).replace(/\.+$/, "")}. ${L(
            "Показаны значения из shell.json; сохранение и проверки требуют запущенного сервера.",
            "Values from shell.json are shown; saving and checks require the running server.",
          )}`,
    });

    // ── Provider ────────────────────────────────────────────────────────
    const provider = this.aiSelect(
      [
        ["local", L("Локально — llama.cpp", "Local — llama.cpp")],
        ["openai", "OpenAI"],
        ["deepseek", "DeepSeek"],
        ["openrouter", "OpenRouter"],
        ["groq", "Groq"],
        ["mistral", "Mistral"],
        ["together", "Together AI"],
        ["custom", L("Свой OpenAI-совместимый сервер", "Custom OpenAI-compatible server")],
      ],
      asText(ai.provider) || "local",
    );
    const baseUrl = this.aiText(ai.base_url, "https://api.openai.com/v1");
    const cloudModel = this.aiText(ai.cloud_model ?? "gpt-4o-mini", "gpt-4o-mini");
    const apiKeyRow = this.aiSecretControl(ai.api_key, "sk-…");
    const fallbackLocal = this.aiCheck("fallback_local", asBool(ai.fallback_local, true));

    const providerDefaults: Record<string, string> = {
      openai: "https://api.openai.com/v1",
      deepseek: "https://api.deepseek.com/v1",
      openrouter: "https://openrouter.ai/api/v1",
      groq: "https://api.groq.com/openai/v1",
      mistral: "https://api.mistral.ai/v1",
      together: "https://api.together.xyz/v1",
    };
    provider.addEventListener("change", () => {
      const current = baseUrl.value.trim();
      if (current === "" || Object.values(providerDefaults).includes(current)) {
        baseUrl.value = providerDefaults[provider.value] ?? "";
      }
    });

    // ── llama.cpp engine ────────────────────────────────────────────────
    const aiUrl = this.aiText(ai.url ?? "http://127.0.0.1:8091/v1", "http://127.0.0.1:8091/v1");
    const aiPort = this.aiNumber(ai.port, 8091, { min: 1024, max: 65535 });
    const configuredModel = asText(ai.model);
    const modelPath = this.aiText(configuredModel, "~/Models/model.gguf");
    const modelSelect = this.aiSelect([["", L("— выберите .gguf из ~/Models —", "— choose a .gguf from ~/Models —")]], "");
    const modelNote = h("p", { class: "settings-note" });
    const modelsValue = modelsStatus.ok ? asRecord(modelsStatus.value) : {};
    const autostartValue = autostartStatus.ok ? asRecord(autostartStatus.value) : {};
    const discoveredPaths = asText(discoveredRaw)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const localModelPaths = (Array.isArray(modelsValue.local) ? modelsValue.local : [])
      .map(asRecord)
      .map((entry) => asText(entry.path))
      .filter((path) => path !== "");
    const mergeModelPaths = (paths: string[]): string[] =>
      Array.from(new Set(paths.map((path) => path.trim()).filter((path) => path !== "")));
    const fillModelOptions = (paths: string[], selected: string): void => {
      const list = mergeModelPaths(selected === "" ? paths : [selected, ...paths]);
      modelSelect.replaceChildren();
      const empty = h("option", {
        text: L("— выберите .gguf из ~/Models —", "— choose a .gguf from ~/Models —"),
        attrs: { value: "" },
      }) as HTMLOptionElement;
      modelSelect.append(empty);
      for (const path of list) {
        const parts = path.split(/[\\/]/).filter((part) => part !== "");
        const parent = parts.length > 1 ? parts[parts.length - 2] ?? "" : "";
        const option = h("option", {
          text: parent !== "" && parent !== "Models" ? `${fileName(path)} — ${parent}` : fileName(path),
          attrs: { value: path, title: path },
        }) as HTMLOptionElement;
        modelSelect.append(option);
      }
      if (selected !== "") modelSelect.value = selected;
    };
    fillModelOptions(
      [...parseModelPaths(aiStatusValue.models), ...localModelPaths, ...discoveredPaths],
      configuredModel,
    );
    const updateModelNote = (paths: string[]): void => {
      modelNote.textContent =
        paths.length === 0
          ? L(
              "В папке моделей не найдено ни одного .gguf. Укажите путь вручную.",
              "No .gguf found in the model folder. Enter the path manually.",
            )
          : `${L("Найдено моделей", "Models found")}: ${paths.length}. ${L(
              "Файл из списка или свой путь ниже.",
              "Pick a file or enter a custom path below.",
            )}`;
    };
    updateModelNote(mergeModelPaths([...parseModelPaths(aiStatusValue.models), ...localModelPaths, ...discoveredPaths]));
    modelSelect.addEventListener("change", () => {
      if (modelSelect.value !== "") modelPath.value = modelSelect.value;
    });
    const currentModel = (): string => modelPath.value.trim() || modelSelect.value;

    const ctx = this.aiNumber(ai.ctx, 8192, { min: 512, max: 131072, step: 512 });
    const gpuLayers = this.aiNumber(ai.gpu_layers != null ? ai.gpu_layers : 99, 99, { min: 0, max: 999 });
    const threads = this.aiNumber(ai.threads, 0, { min: 0, max: 256 });
    const batch = this.aiNumber(ai.batch, 2048, { min: 32, max: 8192, step: 32 });
    const ubatch = this.aiNumber(ai.ubatch, 512, { min: 32, max: 4096, step: 32 });
    const parallel = this.aiNumber(ai.parallel, 1, { min: 1, max: 64 });
    const flashAttn = this.aiSelect(
      [
        ["auto", L("Авто", "Auto")],
        ["on", L("Включено", "On")],
        ["off", L("Выключено", "Off")],
      ],
      asText(ai.flash_attn) || "auto",
    );
    const configuredLoadMode = asText(ai.load_mode);
    const loadModeValue = ["auto", "mmap", "mlock", "mmap+mlock", "none"].includes(configuredLoadMode)
      ? configuredLoadMode
      : asBool(ai.mlock, false)
        ? asBool(ai.no_mmap, false)
          ? "mlock"
          : "mmap+mlock"
        : asBool(ai.no_mmap, false)
          ? "none"
          : "auto";
    const loadMode = this.aiSelect(
      [
        ["auto", L("Авто (как решит llama.cpp)", "Auto (llama.cpp decides)")],
        ["mmap", "mmap"],
        ["mlock", L("mlock — держать в RAM", "mlock — keep in RAM")],
        ["mmap+mlock", "mmap+mlock"],
        ["none", L("Без mmap и mlock", "No mmap, no mlock")],
      ],
      loadModeValue,
    );
    const contBatching = this.aiCheck("cont_batching", asBool(ai.cont_batching, true));
    const jinja = this.aiCheck("jinja", asBool(ai.jinja, true));
    const customCmd = this.aiText(ai.custom_cmd, "--samplers top-k;typ-p;temp");
    const autostart = this.aiCheck("autostart", asBool(ai.autostart, true));

    // ── Generation and sampling ─────────────────────────────────────────
    const topP = this.aiNumber(ai.top_p != null ? ai.top_p : 0.95, 0.95, { min: 0, max: 1, step: 0.01 });
    const topK = this.aiNumber(ai.top_k != null ? ai.top_k : 40, 40, { min: 0, max: 200 });
    const repeatPenalty = this.aiNumber(ai.repeat_penalty != null ? ai.repeat_penalty : 1.1, 1.1, {
      min: 0,
      max: 4,
      step: 0.05,
    });
    const seed = this.aiNumber(ai.seed != null ? ai.seed : -1, -1, { min: -1, max: 2147483647 });
    const minP = this.aiNumber(ai.min_p != null ? ai.min_p : 0.05, 0.05, { min: 0, max: 1, step: 0.01 });
    const typicalP = this.aiNumber(ai.typical_p != null ? ai.typical_p : 1.0, 1.0, {
      min: 0,
      max: 1,
      step: 0.01,
    });
    const repeatLastN = this.aiNumber(ai.repeat_last_n != null ? ai.repeat_last_n : 64, 64, {
      min: -1,
      max: 8192,
    });
    const temperature = this.aiNumber(ai.temperature != null ? ai.temperature : 0.7, 0.7, {
      min: 0,
      max: 2,
      step: 0.05,
    });
    const maxTokens = this.aiNumber(ai.max_tokens, 2048, { min: 64, max: 32768, step: 64 });
    const nPredict = this.aiNumber(ai.n_predict != null ? ai.n_predict : -1, -1, {
      min: -1,
      max: 131072,
    });
    const keep = this.aiNumber(ai.keep != null ? ai.keep : 0, 0, { min: 0, max: 4096 });
    const reasoningBudget = this.aiNumber(ai.reasoning_budget != null ? ai.reasoning_budget : -1, -1, {
      min: -1,
      max: 32768,
    });
    const dynatempRange = this.aiNumber(ai.dynatemp_range != null ? ai.dynatemp_range : 0, 0, {
      min: 0,
      max: 2,
      step: 0.01,
    });
    const dynatempExp = this.aiNumber(ai.dynatemp_exp != null ? ai.dynatemp_exp : 1, 1, {
      min: 0,
      max: 4,
      step: 0.01,
    });
    const xtcProbability = this.aiNumber(
      ai.xtc_probability != null ? ai.xtc_probability : 0,
      0,
      { min: 0, max: 1, step: 0.01 },
    );
    const xtcThreshold = this.aiNumber(
      ai.xtc_threshold != null ? ai.xtc_threshold : 0.1,
      0.1,
      { min: 0, max: 1, step: 0.01 },
    );
    const ignoreEos = this.aiCheck("ignore_eos", asBool(ai.ignore_eos, false));
    const ropeScaling = this.aiSelect(
      [
        ["", L("По умолчанию", "Default")],
        ["none", "none"],
        ["linear", "linear"],
        ["yarn", "yarn"],
      ],
      asText(ai.rope_scaling),
    );
    const ropeFreqBase = this.aiNumber(ai.rope_freq_base, 0, { min: 0, step: 0.001 });
    const ropeFreqScale = this.aiNumber(ai.rope_freq_scale, 0, { min: 0, step: 0.001 });

    // ── Memory, cache, server ───────────────────────────────────────────
    const mmproj = this.aiText(ai.mmproj, "~/Models/mmproj.gguf");
    const warmup = this.aiCheck("warmup", asBool(ai.warmup, true));
    const noKvOffload = this.aiCheck("no_kv_offload", asBool(ai.no_kv_offload, false));
    const kvUnified = this.aiCheck("kv_unified", asBool(ai.kv_unified, false));
    const cacheReuse = this.aiNumber(ai.cache_reuse != null ? ai.cache_reuse : 0, 0, {
      min: 0,
      max: 4096,
    });
    const noContextShift = this.aiCheck("no_context_shift", asBool(ai.no_context_shift, false));
    const swaFull = this.aiCheck("swa_full", asBool(ai.swa_full, false));
    const cacheTypeK = this.aiSelect(
      [
        ["", L("По умолчанию", "Default")],
        ["f16", "f16"],
        ["q8_0", "q8_0"],
        ["q4_0", "q4_0"],
      ],
      asText(ai.cache_type_k),
    );
    const cacheTypeV = this.aiSelect(
      [
        ["", L("По умолчанию", "Default")],
        ["f16", "f16"],
        ["q8_0", "q8_0"],
        ["q4_0", "q4_0"],
      ],
      asText(ai.cache_type_v),
    );
    const threadsBatch = this.aiNumber(ai.threads_batch != null ? ai.threads_batch : -1, -1, {
      min: -1,
      max: 256,
    });
    const threadsHttp = this.aiNumber(ai.threads_http != null ? ai.threads_http : 0, 0, {
      min: 0,
      max: 256,
    });
    const alias = this.aiText(ai.alias, "infinity");
    const serverKey = this.aiSecretControl(ai.server_api_key, L("не задан", "not set"));
    const serverTimeout = this.aiNumber(ai.server_timeout != null ? ai.server_timeout : 600, 600, {
      min: 1,
      max: 86400,
    });
    const metrics = this.aiCheck("metrics", asBool(ai.metrics, false));
    const slots = this.aiCheck("slots", asBool(ai.slots, true));
    const noWebui = this.aiCheck("no_webui", asBool(ai.no_webui, false));

    // ── GPU / CPU ───────────────────────────────────────────────────────
    const numa = this.aiSelect(
      [
        ["", L("По умолчанию", "Default")],
        ["distribute", "distribute"],
        ["isolate", "isolate"],
        ["numactl", "numactl"],
      ],
      asText(ai.numa),
    );
    const tensorSplit = this.aiText(ai.tensor_split, "0.7,0.3");
    const mainGpu = this.aiNumber(ai.main_gpu, 0, { min: 0, max: 64 });
    const splitMode = this.aiSelect(
      [
        ["", L("По умолчанию", "Default")],
        ["none", "none"],
        ["layer", "layer"],
        ["row", "row"],
      ],
      asText(ai.split_mode),
    );
    const prio = this.aiNumber(ai.prio, 0, { min: 0, max: 3 });
    const prioBatch = this.aiNumber(ai.prio_batch, 0, { min: 0, max: 3 });

    // ── Agent ───────────────────────────────────────────────────────────
    const agentEnabled = this.aiCheck("agent.enabled", asBool(agent.enabled, true));
    const agentModel = this.aiText(agent.model, L("пусто — как у AI", "empty — use AI model"));
    const agentPort = this.aiNumber(agent.port != null ? agent.port : asNumber(ai.port, 8091), 8091, {
      min: 1024,
      max: 65535,
    });
    const agentPrompt = h("textarea", {
      class: "custom-app-search",
      attrs: {
        rows: "4",
        placeholder: L("Системная инструкция агента", "Agent system prompt"),
        spellcheck: "false",
      },
    }) as HTMLTextAreaElement;
    agentPrompt.value = asText(agent.system_prompt) || asText(ai.system_prompt);

    const makeAiPayload = (): Record<string, unknown> => ({
      provider: provider.value,
      url: aiUrl.value.trim(),
      base_url: baseUrl.value.trim(),
      api_key: apiKeyRow.input.value,
      cloud_model: cloudModel.value.trim(),
      fallback_local: fallbackLocal.checked,
      port: this.inputInt(aiPort, 8091),
      model: currentModel(),
      ctx: this.inputInt(ctx, 8192),
      gpu_layers: this.inputInt(gpuLayers, 99),
      threads: this.inputInt(threads, 0),
      batch: this.inputInt(batch, 2048),
      ubatch: this.inputInt(ubatch, 512),
      parallel: this.inputInt(parallel, 1),
      flash_attn: flashAttn.value,
      load_mode: loadMode.value,
      mlock: loadMode.value === "mlock" || loadMode.value === "mmap+mlock",
      no_mmap: loadMode.value === "none" || loadMode.value === "mlock",
      top_p: this.inputNumber(topP, 0.95),
      top_k: this.inputInt(topK, 40),
      repeat_penalty: this.inputNumber(repeatPenalty, 1.1),
      seed: this.inputInt(seed, -1),
      min_p: this.inputNumber(minP, 0.05),
      typical_p: this.inputNumber(typicalP, 1.0),
      repeat_last_n: this.inputInt(repeatLastN, 64),
      threads_batch: this.inputInt(threadsBatch, -1),
      threads_http: this.inputInt(threadsHttp, 0),
      cache_type_k: cacheTypeK.value,
      cache_type_v: cacheTypeV.value,
      cont_batching: contBatching.checked,
      jinja: jinja.checked,
      custom_cmd: customCmd.value.trim(),
      mmproj: mmproj.value.trim(),
      warmup: warmup.checked,
      no_kv_offload: noKvOffload.checked,
      kv_unified: kvUnified.checked,
      cache_reuse: this.inputInt(cacheReuse, 0),
      no_context_shift: noContextShift.checked,
      swa_full: swaFull.checked,
      n_predict: this.inputInt(nPredict, -1),
      keep: this.inputInt(keep, 0),
      reasoning_budget: this.inputInt(reasoningBudget, -1),
      dynatemp_range: this.inputNumber(dynatempRange, 0),
      dynatemp_exp: this.inputNumber(dynatempExp, 1),
      xtc_probability: this.inputNumber(xtcProbability, 0),
      xtc_threshold: this.inputNumber(xtcThreshold, 0.1),
      ignore_eos: ignoreEos.checked,
      rope_scaling: ropeScaling.value,
      rope_freq_base: this.inputNumber(ropeFreqBase, 0),
      rope_freq_scale: this.inputNumber(ropeFreqScale, 0),
      alias: alias.value.trim(),
      server_api_key: serverKey.input.value.trim(),
      server_timeout: this.inputInt(serverTimeout, 600),
      metrics: metrics.checked,
      slots: slots.checked,
      no_webui: noWebui.checked,
      numa: numa.value,
      tensor_split: tensorSplit.value.trim(),
      main_gpu: this.inputInt(mainGpu, 0),
      split_mode: splitMode.value,
      prio: this.inputInt(prio, 0),
      prio_batch: this.inputInt(prioBatch, 0),
      temperature: this.inputNumber(temperature, 0.7),
      max_tokens: this.inputInt(maxTokens, 2048),
      // Historically the AI tab stored this key in `ai`; the backend now
      // consumes `agent.system_prompt`, so both are written below.
      system_prompt: agentPrompt.value.trim(),
    });

    const agentValues = (): Record<string, unknown> => ({
      enabled: agentEnabled.checked,
      model: agentModel.value.trim(),
      port: this.inputInt(agentPort, 8091),
      system_prompt: agentPrompt.value.trim(),
    });

    // ── Outputs ─────────────────────────────────────────────────────────
    const aiOutput = h("pre", {
      class: "system-output ai-output ai-output-large",
      text: L(
        "Здесь появятся команда запуска, журнал, флаги llama-server и результаты сохранения AI.",
        "The run command, log, llama-server flags and AI save results appear here.",
      ),
    });
    const engineOutput = h("pre", {
      class: "system-output ai-output",
      text: L(
        "Результат проверки URL, запуска/остановки и поиска моделей появится здесь.",
        "URL check, start/stop and model discovery results appear here.",
      ),
    });
    const ttsOutput = h("pre", {
      class: "system-output ai-output",
      text: L("Проверка TTS ещё не выполнялась.", "TTS has not been tested yet."),
    });
    const sttOutput = h("pre", {
      class: "system-output ai-output",
      text: L("Проверка STT ещё не выполнялась.", "STT has not been tested yet."),
    });
    const globalOutput = h("pre", {
      class: "system-output ai-output",
      text: L("Состояние глобальной речи ещё не загружено.", "Global speech status is not loaded yet."),
    });
    const knowledgeOutput = h("pre", {
      class: "system-output ai-output",
      text: L("Проверка базы знаний ещё не выполнялась.", "Knowledge base has not been tested yet."),
    });

    const busy = async (
      button: HTMLButtonElement,
      label: string,
      output: HTMLElement,
      work: () => Promise<void>,
    ): Promise<void> => {
      const original = button.textContent ?? label;
      button.disabled = true;
      button.textContent = `${label}…`;
      output.textContent = `${label}…`;
      try {
        await work();
      } catch (error) {
        output.textContent = `${label}: ${error instanceof Error ? error.message : String(error)}`;
      } finally {
        button.disabled = false;
        button.textContent = original;
      }
    };

    const apiFailure = (label: string, result: ShellApiResult<unknown>): string =>
      `${label}: ${result.error} (HTTP ${result.status})`;

    const saveAi = async (): Promise<{ ok: boolean; message: string }> => {
      const result = await api.post<Record<string, unknown>>("/api/ai", makeAiPayload());
      if (!result.ok) return { ok: false, message: apiFailure("AI", result) };
      const value = asRecord(result.value);
      if (value.ok === false) {
        return {
          ok: false,
          message: `AI: ${asText(value.error) || L("сервер отклонил настройки", "server rejected the settings")}`,
        };
      }
      const values = agentValues();
      await this.saveShellSection("agent", values);
      const after = await this.readShellConfig();
      const written = this.sectionOf(after, "agent");
      const mismatches: string[] = [];
      if (asBool(written.enabled, true) !== (values.enabled === true)) mismatches.push("enabled");
      if (asText(written.model) !== asText(values.model)) mismatches.push("model");
      if (asNumber(written.port, 0) !== asNumber(values.port, 0)) mismatches.push("port");
      if (asText(written.system_prompt) !== asText(values.system_prompt)) mismatches.push("system_prompt");
      if (mismatches.length > 0) {
        return {
          ok: false,
          message: `AI ${L("сохранён", "saved")} (HTTP ${result.status}), ${L(
            "но поля агента не записались",
            "but agent fields were not written",
          )}: ${mismatches.join(", ")}`,
        };
      }
      return {
        ok: true,
        message: `${L("AI и агент сохранены", "AI and agent saved")} (HTTP ${result.status}). ${L(
          "Модель",
          "Model",
        )}: ${currentModel() || "—"}`,
      };
    };

    const refreshModels = async (): Promise<string> => {
      let raw = "";
      try {
        raw = await this.run([
          "sh",
          "-c",
          "find ~/Models -maxdepth 2 -name '*.gguf' 2>/dev/null | sort",
        ]);
      } catch {
        raw = "";
      }
      const paths = mergeModelPaths(
        raw
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line !== ""),
      );
      fillModelOptions(paths, currentModel());
      updateModelNote(paths);
      return `${L("Найдено моделей", "Models found")}: ${paths.length}${paths.length > 0 ? `\n${paths.join("\n")}` : ""}`;
    };

    const testUrl = this.aiButton(L("Проверить URL", "Check URL"), (button) => {
      void busy(button, L("Проверяю URL", "Checking URL"), engineOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/ai/test", {
          provider: provider.value,
          url: aiUrl.value.trim(),
          base_url: baseUrl.value.trim(),
          api_key: apiKeyRow.input.value,
        });
        if (!result.ok) {
          engineOutput.textContent = apiFailure("URL", result);
          return;
        }
        const value = asRecord(result.value);
        const ok = value.ok === true;
        const detail = asText(value.detail);
        const error = asText(value.error);
        engineOutput.textContent = `${ok ? "OK" : "FAIL"} · HTTP ${result.status}\n${
          ok ? detail || L("сервер ответил", "server responded") : error || L("нет ответа", "no response")
        }`;
      });
    });

    const startEngine = this.aiButton(L("Запустить llama", "Start llama"), (button) => {
      void busy(button, L("Запускаю llama", "Starting llama"), engineOutput, async () => {
        const saved = await saveAi();
        if (!saved.ok) {
          engineOutput.textContent = saved.message;
          return;
        }
        const result = await api.post<Record<string, unknown>>(
          "/api/ai/start",
          { model: currentModel() },
          { timeoutSeconds: 120 },
        );
        if (!result.ok) {
          engineOutput.textContent = apiFailure("Start", result);
          return;
        }
        const value = asRecord(result.value);
        const ok = value.ok === true;
        engineOutput.textContent = `${ok ? "OK" : "FAIL"} · HTTP ${result.status}\n${prettyValue(value)}`;
      });
    });

    const stopEngine = this.aiButton(L("Остановить", "Stop"), (button) => {
      void busy(button, L("Останавливаю", "Stopping"), engineOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/ai/stop", {});
        if (!result.ok) {
          engineOutput.textContent = apiFailure("Stop", result);
          return;
        }
        const check = await api.get<Record<string, unknown>>("/api/ai/status");
        const checkValue = check.ok ? asRecord(check.value) : {};
        const checkBridge = asRecord(checkValue.bridge);
        const checkStatus = asRecord(checkValue.status);
        const stillRunning = checkBridge.running === true || checkStatus.running === true;
        engineOutput.textContent = `Stop · HTTP ${result.status}\n${prettyValue(result.value)}\n\n${L(
          "Состояние",
          "Status",
        )}: ${stillRunning ? L("всё ещё запущен", "still running") : L("остановлен", "stopped")}`;
      });
    });

    const previewCommand = this.aiButton(L("Показать команду", "Preview command"), (button) => {
      void busy(button, L("Собираю команду", "Building command"), aiOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/ai/command-preview", {
          config: makeAiPayload(),
        });
        if (!result.ok) {
          aiOutput.textContent = apiFailure("Command", result);
          return;
        }
        const value = asRecord(result.value);
        aiOutput.textContent = asText(value.command) || prettyValue(result.value);
      });
    });

    const showLog = this.aiButton(L("Показать журнал", "Show log"), (button) => {
      void busy(button, L("Читаю журнал", "Reading log"), aiOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/ai/log", { lines: 200 });
        if (!result.ok) {
          aiOutput.textContent = apiFailure("Log", result);
          return;
        }
        const value = asRecord(result.value);
        const lines = Array.isArray(value.lines) ? value.lines.map((line) => asText(line)) : [];
        aiOutput.textContent =
          lines.length > 0
            ? lines.join("\n")
            : `${L("Журнал пуст", "Log is empty")}: ${asText(value.path) || "—"}${
                asText(value.error) !== "" ? `\n${asText(value.error)}` : ""
              }`;
        aiOutput.scrollTop = aiOutput.scrollHeight;
      });
    });

    const showHelp = this.aiButton(L("Показать все флаги", "Show help flags"), (button) => {
      void busy(button, L("Читаю --help", "Reading --help"), aiOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/ai/help", { refresh: false });
        if (!result.ok) {
          aiOutput.textContent = apiFailure("Help", result);
          return;
        }
        const value = asRecord(result.value);
        aiOutput.textContent =
          value.ok === false
            ? `${L("Ошибка", "Error")}: ${asText(value.error) || "llama-server --help"}`
            : asText(value.text) || prettyValue(result.value);
        aiOutput.scrollTop = 0;
      });
    });

    const refreshHelp = this.aiButton(L("Обновить из --help", "Reload from --help"), (button) => {
      void busy(button, L("Перечитываю --help", "Reloading --help"), aiOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/ai/help", { refresh: true });
        if (!result.ok) {
          aiOutput.textContent = apiFailure("Help", result);
          return;
        }
        const value = asRecord(result.value);
        aiOutput.textContent =
          value.ok === false
            ? `${L("Ошибка", "Error")}: ${asText(value.error) || "llama-server --help"}`
            : asText(value.text) || prettyValue(result.value);
        aiOutput.scrollTop = 0;
      });
    });

    const checkServices = this.aiButton(L("Проверить сервисы", "Check services"), (button) => {
      void busy(button, L("Проверяю сервисы", "Checking services"), aiOutput, async () => {
        aiOutput.textContent = await this.command([
          "sh",
          "-c",
          'for s in llama-server qdrant hermes whisper piper; do a=$(systemctl is-active "$s" 2>/dev/null); if [ -z "$a" ] || [ "$a" = inactive ]; then if pgrep -x "$s" >/dev/null 2>&1; then a=running; else a=stopped; fi; fi; printf "%s: %s\\n" "$s" "$a"; done',
        ]);
      });
    });

    const checkMic = this.aiButton(L("Проверить микрофон", "Check microphone"), (button) => {
      void busy(button, L("Проверяю микрофон", "Checking microphone"), aiOutput, async () => {
        aiOutput.textContent = await this.command([
          "sh",
          "-c",
          "arecord -l 2>&1 | head -12; command -v whisper-cli || command -v whisper || echo 'Whisper не установлен'",
        ]);
      });
    });

    const saveAiButton = this.aiButton(
      L("Сохранить AI и агента", "Save AI and agent"),
      (button) => {
        void busy(button, L("Сохраняю AI", "Saving AI"), aiOutput, async () => {
          const outcome = await saveAi();
          aiOutput.textContent = outcome.message;
        });
      },
      true,
    );

    const refreshModelsButton = this.aiButton(
      L("Обновить список моделей", "Refresh model list"),
      (button) => {
        void busy(button, L("Ищу .gguf", "Finding .gguf"), engineOutput, async () => {
          engineOutput.textContent = await refreshModels();
        });
      },
    );

    // ── Model store (AI tab) ────────────────────────────────────────────
    const delay = (ms: number): Promise<void> =>
      new Promise((resolve) => window.setTimeout(resolve, ms));
    const formatStoreSize = (bytes: number): string => {
      if (bytes <= 0) return "—";
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
      if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(0)} MB`;
      return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
    };
    const rowsOf = (value: unknown): Record<string, unknown>[] =>
      Array.isArray(value) ? (value as unknown[]).map(asRecord) : [];
    let storeRecommendations = rowsOf(modelsValue.recommendations);
    let storeLocal = rowsOf(modelsValue.local);
    let storeBudgetMb = asNumber(modelsValue.budget_mb, 0);
    const storeHardware = asRecord(modelsValue.hardware);
    const storeDir = asText(modelsValue.dir) || asText(ai.model_dir) || "~/Models";
    const storeDirInput = this.aiText(storeDir, "~/Models");
    const storeDirNote = h("p", { class: "settings-note" });
    const storeHardwareNote = h("p", { class: "settings-note" });
    const storeOutput = h("pre", {
      class: "system-output ai-output ai-output-large",
      text: L(
        "Скачивание, проверка SHA256 и выбор модели появятся здесь.",
        "Downloads, SHA256 verification and model selection appear here.",
      ),
    });
    const recommendationsBox = h("div", { class: "model-list" });
    const localBox = h("div", { class: "model-list" });
    const searchResults = h("div", { class: "model-list" });
    const searchInput = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "search",
        placeholder: L(
          "Например: Qwen3.5, Gemma 4, Qwen3.8",
          "For example: Qwen3.5, Gemma 4, Qwen3.8",
        ),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const autostartNote = h("p", { class: "settings-note" });

    const modelProgress = (job: Record<string, unknown>): HTMLElement | null => {
      const state = asText(job.state);
      if (state === "" || state === "idle") return null;
      const percent = Math.max(0, Math.min(100, asNumber(job.percent, 0)));
      return h(
        "div",
        { class: "model-progress" },
        h("span", { style: { width: `${percent}%` } }),
        h("small", {
          text:
            state === "error"
              ? asText(job.error)
              : `${state} · ${percent}%${
                  asNumber(job.speed, 0) > 0
                    ? ` · ${formatStoreSize(asNumber(job.speed, 0))}/s`
                    : ""
                }`,
        }),
      );
    };

    const renderStoreHardware = (): void => {
      const ram = asNumber(storeHardware.ram_mb, 0);
      const vram = asNumber(storeHardware.vram_mb, 0);
      const gpu = asText(storeHardware.gpu);
      storeHardwareNote.textContent = `${L("Железо", "Hardware")}: RAM ${
        ram > 0 ? `${(ram / 1024).toFixed(1)} GiB` : "—"
      }${vram > 0 ? ` · VRAM ${(vram / 1024).toFixed(1)} GiB` : ""}${
        gpu !== "" ? ` · ${gpu}` : ""
      }. ${L("Бюджет модели", "Model budget")}: ${
        storeBudgetMb > 0 ? `${(storeBudgetMb / 1024).toFixed(1)} GiB` : "—"
      }. ${L(
        "Рекомендации отсортированы по тому, помещается ли модель целиком.",
        "Recommendations are sorted by whether the model fits in full.",
      )}`;
      storeDirNote.textContent = `${L("Папка моделей", "Model folder")}: ${
        storeDirInput.value.trim() || storeDir
      }. ${L(
        "Скачанные файлы проверяются по SHA256 и сразу доступны llama.cpp.",
        "Downloaded files are verified with SHA256 and become available to llama.cpp immediately.",
      )}`;
    };

    const storeButton = (
      label: string,
      busyLabel: string,
      style: string,
      work: () => Promise<void>,
      disabled = false,
    ): HTMLButtonElement => {
      const button = h("button", {
        class: style,
        text: label,
        attrs: { type: "button", ...(disabled ? { disabled: "disabled" } : {}) },
      }) as HTMLButtonElement;
      button.addEventListener("click", () => {
        void busy(button, busyLabel, storeOutput, work);
      });
      return button;
    };

    const renderStoreRecommendations = (): void => {
      recommendationsBox.replaceChildren();
      if (storeRecommendations.length === 0) {
        recommendationsBox.append(
          h("p", {
            class: "empty",
            text: L(
              "Каталог рекомендаций недоступен. Проверьте сервер оболочки.",
              "The recommendation catalogue is unavailable. Check the shell server.",
            ),
          }),
        );
        return;
      }
      for (const entry of storeRecommendations) {
        const id = asText(entry.id);
        const installed = entry.installed === true;
        const selected = entry.selected === true;
        const job = asRecord(entry.job);
        const fits = asText(entry.fit) === "fits";
        const note = `${formatStoreSize(asNumber(entry.size, 0))} · ${asText(entry.note)}${
          fits
            ? ` · ${L("помещается", "fits")}`
            : ` · ${L("может не поместиться", "may not fit")}`
        }`;
        const action = installed
          ? storeButton(
              selected ? L("Выбрана", "Selected") : L("Выбрать", "Select"),
              L("Выбираю модель", "Selecting model"),
              selected ? "secondary-button" : "primary-button",
              async () => {
                const response = await api.post<Record<string, unknown>>(
                  "/api/models/apply",
                  { id },
                );
                if (!response.ok) {
                  storeOutput.textContent = apiFailure("Select", response);
                  return;
                }
                const value = asRecord(response.value);
                if (value.ok === false) {
                  storeOutput.textContent = asText(value.error) || L(
                    "Модель не выбрана.",
                    "The model was not selected.",
                  );
                  return;
                }
                modelPath.value = asText(value.path) || currentModel();
                storeOutput.textContent = `${L("Выбрана модель", "Selected model")}: ${
                  asText(value.title) || id
                }`;
                await refreshStore();
              },
              selected,
            )
          : storeButton(
              L("Скачать", "Download"),
              L("Скачиваю модель", "Downloading model"),
              "primary-button",
              async () => {
                const response = await api.post<Record<string, unknown>>(
                  "/api/models/download",
                  { id },
                );
                if (!response.ok) {
                  storeOutput.textContent = apiFailure("Download", response);
                  return;
                }
                const value = asRecord(response.value);
                if (value.ok === false) {
                  storeOutput.textContent = asText(value.error) || L(
                    "Загрузка не началась.",
                    "The download did not start.",
                  );
                  return;
                }
                if (value.already === true) {
                  storeOutput.textContent = `${L("Уже скачано", "Already downloaded")}: ${
                    asText(value.path)
                  }`;
                  await refreshStore();
                  return;
                }
                await waitModelJob(id);
                await refreshStore();
              },
              asText(job.state) === "downloading",
            );
        recommendationsBox.append(
          h(
            "div",
            { class: "model-row" },
            h(
              "div",
              { class: "model-copy" },
              h("b", { text: asText(entry.title) || id }),
              h("span", { text: asText(entry.repo) }),
              h("small", { text: note }),
              modelProgress(job),
            ),
            h("div", { class: "model-actions" }, action),
          ),
        );
      }
    };

    const waitModelJob = async (id: string): Promise<boolean> => {
      if (id === "") return false;
      for (let attempt = 0; attempt < 7200; attempt += 1) {
        if (this.element === null) return false;
        await delay(1500);
        if (this.element === null) return false;
        const response = await api.get<Record<string, unknown>>(
          `/api/models/progress?id=${encodeURIComponent(id)}`,
        );
        if (!response.ok) {
          storeOutput.textContent = apiFailure("Progress", response);
          return false;
        }
        const job = asRecord(asRecord(response.value).job);
        const state = asText(job.state);
        const percent = asNumber(job.percent, 0);
        storeOutput.textContent = `${state === "" ? "…" : state} · ${percent}%`;
        if (state === "done") return true;
        if (state === "error") {
          storeOutput.textContent = `${L("Ошибка загрузки", "Download failed")}: ${
            asText(job.error) || "—"
          }`;
          return false;
        }
      }
      storeOutput.textContent = L(
        "Загрузка идёт слишком долго. Она может продолжаться в фоне; обновите список позже.",
        "The download is taking too long. It may continue in the background; refresh the list later.",
      );
      return false;
    };

    const downloadHf = async (
      repo: string,
      file: string,
      sha256: string,
      title: string,
    ): Promise<void> => {
      const response = await api.post<Record<string, unknown>>("/api/models/hf/download", {
        repo,
        file,
        sha256,
        title,
      });
      if (!response.ok) {
        storeOutput.textContent = apiFailure("Hugging Face", response);
        return;
      }
      const value = asRecord(response.value);
      if (value.ok === false) {
        storeOutput.textContent = asText(value.error) || L(
          "Загрузка не началась.",
          "The download did not start.",
        );
        return;
      }
      if (value.already === true) {
        storeOutput.textContent = `${L("Уже скачано", "Already downloaded")}: ${asText(value.path)}`;
        await refreshStore();
        return;
      }
      const id = asText(value.id);
      if (await waitModelJob(id)) {
        storeOutput.textContent = `${L("Скачано", "Downloaded")}: ${
          asText(value.target) || asText(value.path) || file || repo
        }`;
        await refreshStore();
      }
    };

    const renderHfFiles = (
      box: HTMLElement,
      repo: string,
      files: Record<string, unknown>[],
    ): void => {
      box.replaceChildren();
      if (files.length === 0) {
        box.append(h("p", { class: "empty", text: L(
          "В репозитории нет одиночных GGUF-файлов.",
          "This repository has no single-file GGUF models.",
        ) }));
        return;
      }
      const budgetBytes = storeBudgetMb * 1024 * 1024;
      for (const file of files.slice(0, 30)) {
        const path = asText(file.path);
        const sha = asText(file.sha256);
        const size = asNumber(file.size, 0);
        const fits = budgetBytes > 0 && size <= budgetBytes;
        const button = h("button", {
          class: fits ? "primary-button" : "secondary-button",
          text: L("Скачать", "Download"),
          attrs: { type: "button" },
        }) as HTMLButtonElement;
        button.addEventListener("click", () => {
          void busy(button, L("Скачиваю", "Downloading"), storeOutput, () =>
            downloadHf(repo, path, sha, path),
          );
        });
        box.append(
          h(
            "div",
            { class: "model-row" },
            h(
              "div",
              { class: "model-copy" },
              h("b", { text: path }),
              h("small", {
                text: `${formatStoreSize(size)} · ${
                  fits ? L("помещается в бюджет", "fits the budget") : L("больше бюджета", "over budget")
                }`,
              }),
            ),
            h("div", { class: "model-actions" }, button),
          ),
        );
      }
    };

    const renderHfResults = (items: Record<string, unknown>[]): void => {
      searchResults.replaceChildren();
      if (items.length === 0) {
        searchResults.append(h("p", { class: "empty", text: L(
          "Ничего не найдено. Попробуйте имя семейства моделей.",
          "Nothing found. Try a model family name.",
        ) }));
        return;
      }
      for (const item of items) {
        const repo = asText(item.repo);
        if (repo === "") continue;
        const age = asNumber(item.age_days, -1);
        const fresh = item.fresh === true;
        const filesBox = h("div", { class: "model-list" });
        const filesButton = h("button", {
          class: "secondary-button",
          text: L("Файлы", "Files"),
          attrs: { type: "button" },
        }) as HTMLButtonElement;
        filesButton.addEventListener("click", () => {
          void busy(filesButton, L("Читаю файлы", "Loading files"), storeOutput, async () => {
            const response = await api.get<Record<string, unknown>>(
              `/api/models/hf/files?repo=${encodeURIComponent(repo)}`,
            );
            if (!response.ok) {
              storeOutput.textContent = apiFailure("Hugging Face", response);
              return;
            }
            const value = asRecord(response.value);
            if (value.ok === false) {
              storeOutput.textContent = asText(value.error) || L(
                "Не удалось получить файлы.",
                "Could not load the files.",
              );
              return;
            }
            renderHfFiles(filesBox, repo, rowsOf(value.files));
          });
        });
        const autoButton = h("button", {
          class: "primary-button",
          text: L("Подобрать квант", "Pick a quant"),
          attrs: { type: "button" },
        }) as HTMLButtonElement;
        autoButton.addEventListener("click", () => {
          void busy(autoButton, L("Подбираю квант", "Picking a quant"), storeOutput, () =>
            downloadHf(repo, "", "", repo),
          );
        });
        searchResults.append(
          h(
            "div",
            { class: "model-row" },
            h(
              "div",
              { class: "model-copy" },
              h("b", { text: repo }),
              h("small", {
                text: `${L("скачиваний", "downloads")}: ${asNumber(item.downloads, 0).toLocaleString()} · ${
                  fresh
                    ? L("свежая", "fresh")
                    : age >= 0
                      ? `${L("обновлена", "updated")} ${age} ${L("дн. назад", "days ago")}`
                      : L("дата неизвестна", "date unknown")
                }`,
              }),
            ),
            h("div", { class: "model-actions" }, autoButton, filesButton),
          ),
          filesBox,
        );
      }
    };

    const renderLocalModels = (): void => {
      localBox.replaceChildren();
      if (storeLocal.length === 0) {
        localBox.append(h("p", { class: "empty", text: L(
          "В папке моделей пока нет .gguf.",
          "There are no .gguf files in the model folder yet.",
        ) }));
        return;
      }
      for (const entry of storeLocal) {
        const path = asText(entry.path);
        const name = asText(entry.name) || path.split(/[\\/]/).pop() || path;
        const selectButton = h("button", {
          class: "secondary-button",
          text: L("Выбрать", "Select"),
          attrs: { type: "button" },
        }) as HTMLButtonElement;
        selectButton.addEventListener("click", () => {
          void busy(selectButton, L("Выбираю", "Selecting"), storeOutput, async () => {
            const response = await api.post<Record<string, unknown>>("/api/models/select", { path });
            if (!response.ok) {
              storeOutput.textContent = apiFailure("Select", response);
              return;
            }
            const value = asRecord(response.value);
            if (value.ok === false) {
              storeOutput.textContent = asText(value.error) || L(
                "Модель не выбрана.",
                "The model was not selected.",
              );
              return;
            }
            modelPath.value = path;
            storeOutput.textContent = `${L("Выбрана модель", "Selected model")}: ${path}`;
            await refreshStore();
          });
        });
        const deleteButton = h("button", {
          class: "ghost-button",
          text: L("Удалить", "Delete"),
          attrs: { type: "button" },
        }) as HTMLButtonElement;
        deleteButton.addEventListener("click", () => {
          void busy(deleteButton, L("Удаляю", "Deleting"), storeOutput, async () => {
            const title = L("Удалить модель?", "Delete the model?");
            const message = asText(entry.path);
            const detail = L(
              "Файл будет удалён с диска. Загрузку можно повторить из магазина.",
              "The file is removed from disk. You can download it again from the store.",
            );
            const confirmed =
              this.confirm !== undefined
                ? await this.confirm({
                    title,
                    message,
                    detail,
                    danger: true,
                    confirmText: L("Удалить", "Delete"),
                    cancelText: L("Отмена", "Cancel"),
                  })
                : window.confirm(`${title}\n\n${message}\n\n${detail}`);
            if (!confirmed) return;
            const response = await api.post<Record<string, unknown>>("/api/models/delete-local", {
              path,
            });
            if (!response.ok) {
              storeOutput.textContent = apiFailure("Delete", response);
              return;
            }
            const value = asRecord(response.value);
            if (value.ok === false) {
              storeOutput.textContent = asText(value.error) || L(
                "Файл не удалён.",
                "The file was not deleted.",
              );
              return;
            }
            storeOutput.textContent = `${L("Удалено", "Deleted")}: ${path}`;
            await refreshStore();
          });
        });
        localBox.append(
          h(
            "div",
            { class: "model-row" },
            h(
              "div",
              { class: "model-copy" },
              h("b", { text: name }),
              h("small", { text: path }),
              h("small", { text: formatStoreSize(asNumber(entry.size, 0)) }),
            ),
            h("div", { class: "model-actions" }, selectButton, deleteButton),
          ),
        );
      }
    };

    const refreshStore = async (): Promise<void> => {
      const response = await api.get<Record<string, unknown>>("/api/models/status");
      if (!response.ok) {
        storeOutput.textContent = apiFailure("Models", response);
        return;
      }
      const value = asRecord(response.value);
      storeRecommendations = rowsOf(value.recommendations);
      storeLocal = rowsOf(value.local);
      storeBudgetMb = asNumber(value.budget_mb, 0);
      const hardware = asRecord(value.hardware);
      for (const key of ["ram_mb", "vram_mb", "gpu", "cpu", "cpus"] as const) {
        storeHardware[key] = hardware[key];
      }
      if (asText(value.dir) !== "") storeDirInput.value = asText(value.dir);
      renderStoreHardware();
      renderStoreRecommendations();
      renderLocalModels();
      const paths = mergeModelPaths([
        ...parseModelPaths(aiStatusValue.models),
        ...storeLocal.map((entry) => asText(entry.path)),
        ...discoveredPaths,
      ]);
      fillModelOptions(paths, currentModel());
      updateModelNote(paths);
    };

    const refreshStoreButton = this.aiButton(L("Обновить магазин", "Refresh store"), (button) => {
      void busy(button, L("Обновляю магазин", "Refreshing store"), storeOutput, refreshStore);
    });

    const pickModelDir = this.aiButton(L("Выбрать папку", "Choose folder"), (button) => {
      void busy(button, L("Открываю выбор папки", "Opening folder picker"), storeOutput, async () => {
        let raw = "";
        try {
          raw = await this.run([
            "zenity",
            "--file-selection",
            "--directory",
            `--title=${L("InfinityOS: папка моделей", "InfinityOS: model folder")}`,
          ]);
        } catch {
          storeOutput.textContent = L(
            "Не удалось открыть диалог. Введите путь к папке вручную.",
            "Could not open the dialog. Type the folder path manually.",
          );
          return;
        }
        const path = raw.trim().split(/\r?\n/).pop() || "";
        if (!path.startsWith("/")) {
          storeOutput.textContent = L("Папка не выбрана.", "No folder selected.");
          return;
        }
        storeDirInput.value = path;
        storeOutput.textContent = `${L("Выбрана папка", "Selected folder")}: ${path}`;
      });
    });

    const saveModelDir = this.aiButton(L("Сохранить папку", "Save folder"), (button) => {
      void busy(button, L("Сохраняю папку", "Saving folder"), storeOutput, async () => {
        const response = await api.post<Record<string, unknown>>("/api/models/dir", {
          path: storeDirInput.value.trim(),
        });
        if (!response.ok) {
          storeOutput.textContent = apiFailure("Model folder", response);
          return;
        }
        const value = asRecord(response.value);
        if (value.ok === false) {
          storeOutput.textContent = asText(value.error) || L(
            "Папка не сохранена.",
            "The folder was not saved.",
          );
          return;
        }
        storeOutput.textContent = `${L("Папка моделей", "Model folder")}: ${asText(value.dir)}`;
        await refreshStore();
      });
    });

    const searchHfButton = this.aiButton(L("Найти на Hugging Face", "Search Hugging Face"), (button) => {
      void busy(button, L("Ищу модели", "Searching models"), storeOutput, async () => {
        const queryText = searchInput.value.trim();
        if (queryText === "") {
          searchResults.replaceChildren(h("p", { class: "empty", text: L(
            "Введите запрос: семейство, размер или имя модели.",
            "Enter a family, size or model name.",
          ) }));
          return;
        }
        const response = await api.get<Record<string, unknown>>(
          `/api/models/hf/search?q=${encodeURIComponent(queryText)}&limit=24`,
        );
        if (!response.ok) {
          storeOutput.textContent = apiFailure("Hugging Face", response);
          return;
        }
        const value = asRecord(response.value);
        if (value.ok === false) {
          storeOutput.textContent = asText(value.error) || L(
            "Поиск не удался.",
            "The search failed.",
          );
          return;
        }
        const items = rowsOf(value.items);
        renderHfResults(items);
        storeOutput.textContent = `${L("Найдено репозиториев", "Repositories found")}: ${items.length}`;
      });
    });
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        searchHfButton.click();
      }
    });

    const autostartStatusText = (value: Record<string, unknown>): string => {
      const unit = asText(value.unit) || "infinity-llama.service";
      const enabled = value.unit_enabled === true;
      const active = value.unit_active === true;
      const detail = asText(value.detail);
      return `${L("Юнит", "Unit")} ${unit}: ${
        enabled ? L("включён", "enabled") : L("выключен", "disabled")
      }, ${active ? L("запущен", "active") : L("остановлен", "inactive")}${
        asText(value.model) !== ""
          ? ` · ${asText(value.model)}${value.model_exists === true ? "" : ` (${L("файл не найден", "file missing")})`}`
          : ` · ${L("модель не выбрана", "no model selected")}`
      }${detail !== "" ? `\n${detail}` : ""}`;
    };
    autostart.checked =
      autostartStatus.ok && autostartValue.unit_enabled === true
        ? true
        : !autostartStatus.ok && asBool(ai.autostart, false);
    autostartNote.textContent = autostartStatus.ok
      ? autostartStatusText(autostartValue)
      : L(
          "Состояние systemd --user недоступно. Настройка сохранится и применится при следующем входе.",
          "systemd --user status is unavailable. The setting is saved and will apply at the next login.",
        );

    const applyAutostart = this.aiButton(
      L("Применить автозапуск", "Apply autostart"),
      (button) => {
        void busy(button, L("Настраиваю автозапуск", "Applying autostart"), storeOutput, async () => {
          const response = await api.post<Record<string, unknown>>("/api/models/autostart", {
            enabled: autostart.checked,
          });
          if (!response.ok) {
            storeOutput.textContent = apiFailure("Autostart", response);
            return;
          }
          const value = asRecord(response.value);
          autostartNote.textContent = autostartStatusText(value);
          storeOutput.textContent = autostartNote.textContent;
          if (value.systemctl_ok !== true) {
            storeOutput.textContent += `\n${L(
              "systemd --user недоступен; настройка сохранена и применится при следующем входе.",
              "systemd --user is unavailable; the setting is saved and will apply at the next login.",
            )}`;
          }
        });
      },
    );

    renderStoreHardware();
    renderStoreRecommendations();
    renderLocalModels();

    // ── Speech: TTS / STT ───────────────────────────────────────────────
    const ttsProvider = this.aiSelect(
      [
        ["local", L("Локально", "Local")],
        ["openai", "OpenAI"],
        ["elevenlabs", "ElevenLabs"],
        ["cloud", L("Облако (совместимый API)", "Cloud (compatible API)")],
        ["custom", L("Свой сервер", "Custom server")],
      ],
      (() => {
        const saved = asText(savedTts.provider);
        if (saved !== "" && saved !== "auto") return saved;
        const engine = asText(savedTts.engine);
        return ["openai", "elevenlabs", "cloud", "custom"].includes(engine)
          ? engine
          : "local";
      })(),
    );
    const ttsEngine = this.aiSelect([["auto", L("Авто", "Auto")]], asText(savedTts.engine) || "auto");
    const ttsModel = this.aiText(savedTts.model, "~/Models/tts/ru_RU-irina-medium.onnx");
    const ttsCloudModel = this.aiText(savedTts.cloud_model ?? "tts-1", "tts-1");
    const ttsVoice = this.aiText(
      asText(savedTts.voice) || asText(savedTts.speaker) || "xenia",
      "xenia / af_heart / voice",
    );
    const ttsRate = this.aiNumber(savedTts.rate != null ? savedTts.rate : 1, 1, {
      min: 0.5,
      max: 2,
      step: 0.1,
    });
    const ttsPitch = this.aiNumber(savedTts.pitch != null ? savedTts.pitch : 0, 0, {
      min: -12,
      max: 12,
    });
    const ttsUrl = this.aiText(savedTts.url, "http://127.0.0.1:8000/v1/audio/speech");
    const ttsKey = this.aiSecretControl(savedTts.api_key, L("необязательно", "optional"));
    const ttsCommand = this.aiText(savedTts.command, "my-tts --text {text} --out {out}");
    const ttsEnabled = this.aiCheck("tts.enabled", asBool(savedTts.enabled, true));
    const ttsTestText = this.aiText("InfinityOS", L("Фраза для проверки", "Test phrase"));
    const ttsAvailBox = h("div", { class: "ai-availability" });
    const ttsModelNote = h("p", { class: "settings-note" });
    const ttsPickButton = this.aiButton(L("Указать путь", "Pick path"), (button) => {
      void busy(button, L("Выбираю файл", "Picking file"), ttsOutput, async () => {
        const picked = await api.post<Record<string, unknown>>("/api/file/pick", {
          title: L("Выберите модель TTS", "Choose the TTS model"),
          start: "~",
        });
        if (!picked.ok) {
          ttsOutput.textContent = apiFailure("File pick", picked);
          return;
        }
        const pickValue = asRecord(picked.value);
        const path = asText(pickValue.path);
        if (path === "") {
          ttsOutput.textContent = L("Диалог закрыт без выбора.", "Dialog closed without a selection.");
          return;
        }
        const saved = await api.post<Record<string, unknown>>("/api/speech/models/path", {
          kind: "tts",
          path,
        });
        if (!saved.ok) {
          ttsOutput.textContent = apiFailure("Speech model path", saved);
          return;
        }
        const savedValue = asRecord(saved.value);
        if (savedValue.ok === false) {
          ttsOutput.textContent = asText(savedValue.error) || L("Путь не сохранён.", "Path was not saved.");
          return;
        }
        ttsModel.value = path;
        ttsOutput.textContent = `${L("Путь сохранён", "Path saved")}: ${path}`;
      });
    });

    const sttProvider = this.aiSelect(
      [
        ["local", L("Локально (Whisper)", "Local (Whisper)")],
        ["openai", "OpenAI Whisper API"],
        ["cloud", L("Облако (совместимый API)", "Cloud (compatible API)")],
        ["custom", L("Свой сервер", "Custom server")],
      ],
      (() => {
        const saved = asText(savedStt.provider);
        if (saved !== "" && saved !== "auto") return saved;
        const engine = asText(savedStt.engine);
        return ["openai", "cloud", "custom"].includes(engine) ? engine : "local";
      })(),
    );
    const sttEngine = this.aiSelect([["local", L("Whisper.cpp (локально)", "Whisper.cpp (local)")]], asText(savedStt.engine) || "local");
    const sttModel = this.aiText(savedStt.model, "~/Models/whisper/ggml-base.bin");
    const sttCloudModel = this.aiText(savedStt.cloud_model ?? "whisper-1", "whisper-1");
    const sttLanguage = this.aiSelect(
      [
        ["ru", "Русский"],
        ["en", "English"],
        ["auto", L("Определять автоматически", "Detect automatically")],
        ["de", "Deutsch"],
        ["fr", "Français"],
        ["es", "Español"],
        ["zh", "中文"],
      ],
      asText(savedStt.language) || "ru",
    );
    const sttUrl = this.aiText(savedStt.url, "http://127.0.0.1:8000/v1");
    const sttKey = this.aiSecretControl(savedStt.api_key, L("необязательно", "optional"));
    const sttCommand = this.aiText(savedStt.command, "my-stt {audio} --lang {lang}");
    const sttEnabled = this.aiCheck("stt.enabled", asBool(savedStt.enabled, true));
    const sttAvailBox = h("div", { class: "ai-availability" });
    const sttModelNote = h("p", { class: "settings-note" });
    const sttPickButton = this.aiButton(L("Указать путь", "Pick path"), (button) => {
      void busy(button, L("Выбираю файл", "Picking file"), sttOutput, async () => {
        const picked = await api.post<Record<string, unknown>>("/api/file/pick", {
          title: L("Выберите модель STT", "Choose the STT model"),
          start: "~",
        });
        if (!picked.ok) {
          sttOutput.textContent = apiFailure("File pick", picked);
          return;
        }
        const pickValue = asRecord(picked.value);
        const path = asText(pickValue.path);
        if (path === "") {
          sttOutput.textContent = L("Диалог закрыт без выбора.", "Dialog closed without a selection.");
          return;
        }
        const saved = await api.post<Record<string, unknown>>("/api/speech/models/path", {
          kind: "stt",
          path,
        });
        if (!saved.ok) {
          sttOutput.textContent = apiFailure("Speech model path", saved);
          return;
        }
        const savedValue = asRecord(saved.value);
        if (savedValue.ok === false) {
          sttOutput.textContent = asText(savedValue.error) || L("Путь не сохранён.", "Path was not saved.");
          return;
        }
        sttModel.value = path;
        sttOutput.textContent = `${L("Путь сохранён", "Path saved")}: ${path}`;
      });
    });

    const syncTtsProvider = (): void => {
      const local = ttsProvider.value === "local";
      ttsEngine.disabled = !local;
      ttsModel.disabled = !local;
      ttsCloudModel.disabled = local;
      ttsPickButton.disabled = !local;
    };
    const syncSttProvider = (): void => {
      const local = sttProvider.value === "local";
      sttEngine.disabled = !local;
      sttModel.disabled = !local;
      sttCloudModel.disabled = local;
      sttPickButton.disabled = !local;
    };
    ttsProvider.addEventListener("change", syncTtsProvider);
    sttProvider.addEventListener("change", syncSttProvider);
    syncTtsProvider();
    syncSttProvider();

    const fillEngineSelect = (
      select: HTMLSelectElement,
      extras: readonly (readonly [string, string])[],
      engines: SpeechEngineInfo[],
    ): void => {
      const current = select.value;
      select.replaceChildren();
      for (const [value, label] of extras) {
        select.append(h("option", { text: label, attrs: { value } }) as HTMLOptionElement);
      }
      for (const engine of engines) {
        const suffix = engine.available
          ? ""
          : ` — ${engine.reason || L("недоступен", "unavailable")}`;
        select.append(
          h("option", {
            text: `${engine.label}${suffix}`,
            attrs: { value: engine.id },
          }) as HTMLOptionElement,
        );
      }
      if (current !== "") {
        const exists = Array.from(select.options).some((option) => option.value === current);
        if (!exists) {
          select.append(h("option", { text: current, attrs: { value: current } }) as HTMLOptionElement);
        }
        select.value = current;
      }
    };

    const renderAvailability = (value: Record<string, unknown>): void => {
      availability = value;
      const enginesTts = parseSpeechEngines(value.tts_engines);
      const enginesStt = parseSpeechEngines(value.stt_engines);
      fillEngineSelect(ttsEngine, [["auto", L("Авто (piper → espeak)", "Auto (piper → espeak)")]], enginesTts);
      fillEngineSelect(
        sttEngine,
        [["local", L("Whisper.cpp (локально)", "Whisper.cpp (local)")]],
        enginesStt,
      );

      const renderBox = (
        box: HTMLElement,
        engines: SpeechEngineInfo[],
        probe: Record<string, unknown>,
        cloudKey: string,
        cloudLabel: string,
        localMode: boolean,
      ): void => {
        box.replaceChildren();
        const title = h("div", { class: "ai-availability-item" },
          h("b", { text: L("Доступные движки", "Available engines") }));
        box.append(title);
        for (const engine of engines) {
          box.append(
            h(
              "div",
              { class: `ai-availability-item ${engine.available ? "is-ready" : "is-missing"}` },
              h("b", { text: engine.label }),
              h("span", {
                text: engine.available
                  ? L("готов", "ready")
                  : engine.reason || L("недоступен", "unavailable"),
              }),
              engine.binary !== "" ? h("code", { text: engine.binary }) : null,
            ),
          );
        }
        const path = asText(probe.model_path);
        const exists = probe.model_exists === true;
        box.append(
          h(
            "div",
            { class: `ai-availability-item ${exists || !localMode ? "is-ready" : "is-missing"}` },
            h("b", { text: L("Модель", "Model") }),
            h("span", {
              text:
                path === ""
                  ? L("путь не задан", "no path configured")
                  : localMode
                    ? `${path} — ${exists ? L("файл найден", "file exists") : L("файл не найден", "file not found")}`
                    : `${path} (${L("облачная модель", "cloud model")})`,
            }),
          ),
        );
        box.append(
          h(
            "div",
            { class: "ai-chips" },
            h("span", {
              class: `ai-chip ${value[cloudKey] === true ? "is-ready" : "is-missing"}`,
              text: `${cloudLabel}: ${value[cloudKey] === true ? "✓" : "—"}`,
            }),
            h("span", {
              class: `ai-chip ${value.piper === true ? "is-ready" : "is-missing"}`,
              text: `piper: ${value.piper === true ? "✓" : "—"}`,
            }),
            h("span", {
              class: `ai-chip ${value.espeak === true ? "is-ready" : "is-missing"}`,
              text: `espeak: ${value.espeak === true ? "✓" : "—"}`,
            }),
            h("span", {
              class: `ai-chip ${value.whisper === true ? "is-ready" : "is-missing"}`,
              text: `whisper: ${value.whisper === true ? "✓" : "—"}`,
            }),
            h("span", {
              class: `ai-chip ${value.ffmpeg === true ? "is-ready" : "is-missing"}`,
              text: `ffmpeg: ${value.ffmpeg === true ? "✓" : "—"}`,
            }),
          ),
        );
      };

      renderBox(
        ttsAvailBox,
        enginesTts,
        asRecord(value.tts),
        "tts_cloud",
        L("облако TTS", "cloud TTS"),
        ttsProvider.value === "local",
      );
      renderBox(
        sttAvailBox,
        enginesStt,
        asRecord(value.stt),
        "stt_cloud",
        L("облако STT", "cloud STT"),
        sttProvider.value === "local",
      );

      const ttsLocal = enginesTts.some((engine) => engine.kind === "local" && engine.available);
      const sttLocal = enginesStt.some((engine) => engine.kind === "local" && engine.available);
      ttsModelNote.textContent = enginesTts.length === 0
        ? L("Движки TTS не сообщили о себе — проверьте сервер оболочки.", "TTS engines did not report — check the shell server.")
        : ttsLocal
          ? L(
              "Локальный TTS готов. Облачные движки требуют ключ и URL.",
              "Local TTS is ready. Cloud engines need a key and URL.",
            )
          : L(
              "Локальные движки TTS не найдены (piper/espeak). Установите пакет или выберите облако.",
              "No local TTS engine found (piper/espeak). Install a package or use a cloud provider.",
            );
      sttModelNote.textContent = enginesStt.length === 0
        ? L("Движки STT не сообщили о себе — проверьте сервер оболочки.", "STT engines did not report — check the shell server.")
        : sttLocal
          ? L(
              "Локальный STT готов. Язык и модель применяются к следующему распознаванию.",
              "Local STT is ready. Language and model apply to the next transcription.",
            )
          : L(
              "Локальный Whisper не найден. Установите whisper.cpp/whisper или выберите API.",
              "Local Whisper is missing. Install whisper.cpp/whisper or choose the API.",
            );
    };

    renderAvailability(availability);
    ttsProvider.addEventListener("change", () => renderAvailability(availability));
    sttProvider.addEventListener("change", () => renderAvailability(availability));

    const saveSpeech = async (): Promise<{ ok: boolean; message: string }> => {
      const ttsPayload = {
        ...savedTts,
        enabled: ttsEnabled.checked,
        provider: ttsProvider.value,
        engine: ttsEngine.value,
        model: ttsProvider.value === "local" ? ttsModel.value.trim() : ttsCloudModel.value.trim(),
        command: ttsCommand.value.trim(),
        speaker: ttsVoice.value.trim(),
        voice: ttsVoice.value.trim(),
        rate: this.inputNumber(ttsRate, 1),
        pitch: this.inputInt(ttsPitch, 0),
        url: ttsUrl.value.trim(),
        api_key: ttsKey.input.value,
      };
      const sttPayload = {
        ...savedStt,
        enabled: sttEnabled.checked,
        provider: sttProvider.value,
        engine: sttEngine.value,
        model: sttProvider.value === "local" ? sttModel.value.trim() : sttCloudModel.value.trim(),
        command: sttCommand.value.trim(),
        language: sttLanguage.value,
        url: sttUrl.value.trim(),
        api_key: sttKey.input.value,
      };
      const result = await api.post<Record<string, unknown>>("/api/settings/speech", {
        tts: ttsPayload,
        stt: sttPayload,
      });
      if (!result.ok) return { ok: false, message: apiFailure("Speech", result) };
      const value = asRecord(result.value);
      if (value.ok === false) {
        return {
          ok: false,
          message: `${L("Речь", "Speech")}: ${asText(value.error) || L("сервер отклонил настройки", "server rejected the settings")}`,
        };
      }
      savedTts = ttsPayload;
      savedStt = sttPayload;
      const refreshed = await api.get<Record<string, unknown>>("/api/settings/speech");
      if (refreshed.ok) {
        const refreshedValue = asRecord(refreshed.value);
        savedTts = asRecord(refreshedValue.tts);
        savedStt = asRecord(refreshedValue.stt);
        renderAvailability(asRecord(refreshedValue.availability));
      }
      return {
        ok: true,
        message: `${L("Настройки речи сохранены", "Speech settings saved")} (HTTP ${result.status}).`,
      };
    };

    const saveTtsButton = this.aiButton(L("Сохранить TTS", "Save TTS"), (button) => {
      void busy(button, L("Сохраняю TTS", "Saving TTS"), ttsOutput, async () => {
        const outcome = await saveSpeech();
        ttsOutput.textContent = outcome.message;
        sttOutput.textContent = outcome.message;
      });
    });

    const saveSttButton = this.aiButton(
      L("Сохранить настройки речи", "Save speech settings"),
      (button) => {
        void busy(button, L("Сохраняю речь", "Saving speech"), sttOutput, async () => {
          const outcome = await saveSpeech();
          ttsOutput.textContent = outcome.message;
          sttOutput.textContent = outcome.message;
        });
      },
      true,
    );

    const playerPath = async (): Promise<string> => {
      const output = await this.run([
        "sh",
        "-c",
        "command -v pw-play || command -v paplay || command -v mpv || command -v aplay || true",
      ]);
      return output.trim().split(/\r?\n/)[0] ?? "";
    };

    const testTtsButton = this.aiButton(L("Озвучить фразу", "Speak test phrase"), (button) => {
      void busy(button, L("Синтезирую речь", "Synthesizing speech"), ttsOutput, async () => {
        const outcome = await saveSpeech();
        if (!outcome.ok) {
          ttsOutput.textContent = outcome.message;
          return;
        }
        const text = ttsTestText.value.trim() || "InfinityOS";
        const query = new URLSearchParams({
          text,
          engine: ttsEngine.value,
          voice: ttsVoice.value.trim(),
          format: "wav",
        });
        const path = `/tmp/infinityos-tts-${Date.now()}.wav`;
        const result = await api.download(`/api/tts?${query.toString()}`, path, {
          timeoutSeconds: 60,
        });
        if (!result.ok) {
          ttsOutput.textContent = `TTS: ${result.error} (HTTP ${result.status})`;
          return;
        }
        const type = result.contentType.toLowerCase();
        if (type.includes("json") || type.includes("html") || type.includes("text/")) {
          let snippet = "";
          try {
            snippet = (await this.run(["sh", "-c", `head -c 500 ${shellQuote(path)} 2>/dev/null || true`])).trim();
          } catch {
            snippet = "";
          }
          ttsOutput.textContent = `TTS: ${L("сервер вернул не аудио", "server returned non-audio")} (${result.contentType})\n${snippet}`;
          return;
        }
        const player = await playerPath();
        if (player === "") {
          ttsOutput.textContent = `${L("TTS готов", "TTS OK")}: ${result.contentType || "audio/*"}, ${
            result.bytes
          } ${L("байт", "bytes")}.\n${L(
            "Проигрыватель не найден (pw-play/paplay/mpv/aplay); файл сохранён",
            "No player found (pw-play/paplay/mpv/aplay); file kept at",
          )} ${path}`;
          return;
        }
        const name = fileName(player);
        const playCommand =
          name === "mpv"
            ? `nohup ${shellQuote(player)} --no-video --really-quiet ${shellQuote(path)} >/dev/null 2>&1 &`
            : name === "aplay"
              ? `nohup ${shellQuote(player)} -q ${shellQuote(path)} >/dev/null 2>&1 &`
              : `nohup ${shellQuote(player)} ${shellQuote(path)} >/dev/null 2>&1 &`;
        try {
          await this.run(["sh", "-c", playCommand]);
        } catch {
          // The bytes are already on disk; the player failure is reported below.
        }
        ttsOutput.textContent = `${L("TTS готов", "TTS OK")}: ${result.contentType || "audio/*"}, ${
          result.bytes
        } ${L("байт", "bytes")}. ${L("Отправлено в проигрыватель", "Sent to player")}: ${name}.`;
      });
    });

    const testSttButton = this.aiButton(
      L("Записать 3 с и распознать", "Record 3 s and transcribe"),
      (button) => {
        void busy(button, L("Записываю 3 секунды", "Recording 3 seconds"), sttOutput, async () => {
          const outcome = await saveSpeech();
          if (!outcome.ok) {
            sttOutput.textContent = outcome.message;
            return;
          }
          const recorder = (
            await this.run(["sh", "-c", "command -v pw-record 2>/dev/null || true"])
          ).trim();
          if (recorder === "") {
            sttOutput.textContent = L(
              "pw-record не найден — запись с микрофона недоступна. Установите PipeWire-utils.",
              "pw-record is missing — microphone recording is unavailable. Install PipeWire utils.",
            );
            return;
          }
          const wav = `/tmp/infinityos-stt-${Date.now()}.wav`;
          try {
            sttOutput.textContent = L("Записываю 3 секунды с микрофона…", "Recording 3 seconds from the microphone…");
            await this.run([
              "sh",
              "-c",
              `timeout -s INT 3 ${shellQuote(recorder)} --rate 16000 --channels 1 --format s16 ${shellQuote(wav)} >/dev/null 2>&1 || true`,
            ]);
            const sizeText = await this.run([
              "sh",
              "-c",
              `stat -c %s ${shellQuote(wav)} 2>/dev/null || printf 0`,
            ]);
            const size = Number(sizeText.trim());
            if (!Number.isFinite(size) || size < 200) {
              sttOutput.textContent = L(
                "Запись пустая или короче 200 байт. Проверьте микрофон и PipeWire.",
                "Recording is empty or shorter than 200 bytes. Check the microphone and PipeWire.",
              );
              return;
            }
            sttOutput.textContent = `${L("Записано", "Recorded")} ${size} ${L(
              "байт. Отправляю в",
              "bytes. Sending to",
            )} /api/stt/transcribe…`;
            const result = await api.postForm<Record<string, unknown>>(
              "/api/stt/transcribe",
              {
                language: sttLanguage.value,
                model: (sttProvider.value === "local" ? sttModel.value : sttCloudModel.value).trim(),
              },
              {
                field: "file",
                path: wav,
                filename: "speech-test.wav",
                contentType: "audio/wav",
              },
              { timeoutSeconds: 180 },
            );
            if (!result.ok) {
              sttOutput.textContent = `STT: ${result.error} (HTTP ${result.status})`;
              return;
            }
            const value = asRecord(result.value);
            if (value.ok !== true) {
              sttOutput.textContent = `STT: ${asText(value.error) || L("распознавание не удалось", "transcription failed")}`;
              return;
            }
            sttOutput.textContent = `${L("Распознано", "Transcript")} (${asText(value.provider) || "?"}):\n${asText(value.text)}`;
          } finally {
            void this.run(["sh", "-c", `rm -f ${shellQuote(wav)}`]).catch(() => undefined);
          }
        });
      },
    );

    // ── Global speech ───────────────────────────────────────────────────
    const storedGlobal = this.speechGlobalEnabled();
    const backendGlobal = speechGlobalStatus.ok ? asBool(globalValue.enabled, storedGlobal) : storedGlobal;
    if (speechGlobalStatus.ok && backendGlobal !== storedGlobal) {
      this.setSpeechGlobalEnabled(backendGlobal);
    }
    const globalToggle = this.aiCheck("speechGlobal", backendGlobal);
    const globalNote = h("p", { class: "settings-note" });
    const renderGlobal = (value: Record<string, unknown> | null): void => {
      if (value === null) {
        globalNote.textContent = L(
          "Состояние глобальной речи недоступно: сервер оболочки не отвечает.",
          "Global speech status is unavailable: the shell server is not responding.",
        );
        return;
      }
      const parts = [
        `TTS: ${value.tts_available === true ? L("готов", "ready") : L("не настроен", "not configured")}`,
        `STT: ${value.stt_available === true ? L("готов", "ready") : L("не настроен", "not configured")}`,
        `wtype: ${value.paste_available === true ? "✓" : "—"}`,
        `pw-record: ${value.record_available === true ? "✓" : "—"}`,
        `${L("состояние", "state")}: ${asText(value.state) || "idle"}`,
      ];
      if (asText(value.error) !== "") parts.push(`${L("ошибка", "error")}: ${asText(value.error)}`);
      globalNote.textContent = parts.join(" · ");
    };
    renderGlobal(speechGlobalStatus.ok ? globalValue : null);

    const refreshGlobal = async (): Promise<void> => {
      const result = await api.get<Record<string, unknown>>("/api/speech/global");
      if (result.ok) {
        const value = asRecord(result.value);
        renderGlobal(value);
        globalOutput.textContent = prettyValue(value);
      } else {
        globalOutput.textContent = apiFailure("Global speech", result);
      }
    };

    globalToggle.addEventListener("change", () => {
      const enabled = globalToggle.checked;
      this.setSpeechGlobalEnabled(enabled);
      globalOutput.textContent = L("Отправляю состояние…", "Sending state…");
      void (async () => {
        const result = await api.post<Record<string, unknown>>("/api/speech/global/enabled", {
          enabled,
        });
        if (!result.ok) {
          globalToggle.checked = !enabled;
          this.setSpeechGlobalEnabled(!enabled);
          globalOutput.textContent = `${L("Infinity", "Infinity")}: speechGlobal=${enabled}. ${apiFailure(
            "Backend",
            result,
          )}`;
          return;
        }
        globalOutput.textContent = `${L("Infinity", "Infinity")}: speechGlobal=${enabled}. ${L(
          "Backend подтвердил",
          "Backend confirmed",
        )} (HTTP ${result.status}).\n${prettyValue(result.value)}`;
        renderGlobal(asRecord(result.value));
      })();
    });

    const globalReadButton = this.aiButton(L("Прочитать пробный текст", "Read test text"), (button) => {
      void busy(button, L("Читаю текст", "Reading text"), globalOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/speech/global", {
          action: "read",
          text: L(
            "Привет! Это проверка глобальной речи Infinity OS.",
            "Hello! This is the InfinityOS global speech test.",
          ),
        });
        if (!result.ok) {
          globalOutput.textContent = apiFailure("Global speech", result);
          return;
        }
        const value = asRecord(result.value);
        if (value.ok === false) {
          globalOutput.textContent = `${L("Глобальная речь", "Global speech")}: ${asText(value.error)}`;
          return;
        }
        globalOutput.textContent = prettyValue(value);
        window.setTimeout(() => {
          void refreshGlobal();
        }, 900);
      });
    });

    // ── Knowledge / Qdrant ──────────────────────────────────────────────
    const knowledgeEnabled = this.aiCheck("knowledge.enabled", asBool(knowledge.enabled, true));
    const knowledgeUrl = this.aiText(knowledge.url ?? "http://127.0.0.1:6333", "http://127.0.0.1:6333");
    const knowledgeCollection = this.aiText(knowledge.collection ?? "infinityos", "infinityos");
    const embedModel = this.aiText(
      knowledge.embed_model ?? "multilingual-e5-small-q8_0.gguf",
      "multilingual-e5-small-q8_0.gguf",
    );
    const autoIndex = this.aiCheck("knowledge.auto_index", asBool(knowledge.auto_index, true));
    const qdrantInfo = asRecord(qdrantValue.backend);
    const qdrantLifecycle = asRecord(qdrantValue.lifecycle);
    const qdrantLazy = asBool(qdrantLifecycle.lazy, false);
    const qdrantActive = qdrantLifecycle.active === true;
    const qdrantStateText = qdrantValue.available === true
      ? L("доступен", "available")
      : qdrantLazy && !qdrantActive
        ? L("спит, запустится при первом запросе", "idle, starts on demand")
        : L("недоступен", "unavailable");
    const qdrantNote = h("p", {
      class: "settings-note",
      text: qdrantStatus.ok
        ? `${L("Qdrant", "Qdrant")}: ${qdrantStateText}. ${
            asText(qdrantInfo.url) || knowledgeUrl.value
          } · ${asText(qdrantInfo.collection) || knowledgeCollection.value}`
        : `${L("Qdrant", "Qdrant")}: ${qdrantStatus.error}`,
    });

    const checkKnowledge = this.aiButton(L("Проверить Qdrant", "Check Qdrant"), (button) => {
      void busy(button, L("Проверяю Qdrant", "Checking Qdrant"), knowledgeOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/qdrant/test", {
          url: knowledgeUrl.value.trim(),
        });
        if (!result.ok) {
          knowledgeOutput.textContent = apiFailure("Qdrant", result);
          return;
        }
        knowledgeOutput.textContent = prettyValue(result.value);
      });
    });

    const saveKnowledgeButton = this.aiButton(L("Сохранить базу знаний", "Save knowledge base"), (button) => {
      void busy(button, L("Сохраняю базу знаний", "Saving knowledge base"), knowledgeOutput, async () => {
        const result = await api.post<Record<string, unknown>>("/api/qdrant/config", {
          url: knowledgeUrl.value.trim(),
          collection: knowledgeCollection.value.trim(),
          auto_index: autoIndex.checked,
        });
        if (!result.ok) {
          knowledgeOutput.textContent = apiFailure("Qdrant config", result);
          return;
        }
        const value = asRecord(result.value);
        if (value.ok === false) {
          knowledgeOutput.textContent = asText(value.error) || L("Настройки не сохранены.", "Settings were not saved.");
          return;
        }
        await this.saveShellSection("knowledge", {
          enabled: knowledgeEnabled.checked,
          embed_model: embedModel.value.trim(),
          auto_index: autoIndex.checked,
        });
        knowledgeOutput.textContent = `${L("Сохранено", "Saved")} (HTTP ${result.status}).\n${prettyValue(value.config)}`;
      });
    });

    const restartQdrant = this.aiButton(L("Перезапустить Qdrant", "Restart Qdrant"), (button) => {
      void busy(button, L("Перезапускаю Qdrant", "Restarting Qdrant"), knowledgeOutput, async () => {
        knowledgeOutput.textContent = await this.command(["pkexec", "systemctl", "restart", "qdrant"]);
      });
    });

    // ── Cards ───────────────────────────────────────────────────────────
    const providerCard = aiCard(
      L("Провайдер модели / Model provider", "Model provider"),
      this.aiRow(L("Где выполнять запросы", "Where to run requests"), provider),
      this.aiRow(L("Base URL (облако)", "Cloud base URL"), baseUrl),
      this.aiRow(L("Модель облака", "Cloud model"), cloudModel),
      this.aiRow(L("API-ключ", "API key"), apiKeyRow.control),
      this.aiRow(L("При ошибке облака использовать локальный", "Fall back to local on cloud failure"), fallbackLocal),
      h("p", {
        class: "settings-note",
        text: L(
          "Облачные модели подхватываются агентом, «Заметками», «Книгами» и ZIM так же, как локальные. Ключи хранятся только в локальном shell.json.",
          "Cloud models are used by the agent, Notes, Books and ZIM just like local ones. Keys are stored only in the local shell.json.",
        ),
      }),
    );

    const engineCard = aiCard(
      L("Движок llama.cpp / llama.cpp engine", "llama.cpp engine"),
      this.aiRow(L("URL OpenAI-совместимого API (локальный)", "Local OpenAI-compatible URL"), aiUrl),
      this.aiRow(L("Порт llama-server", "llama-server port"), aiPort),
      this.aiRow(L("Модель .gguf", ".gguf model"), modelSelect),
      this.aiRow(L("Свой путь к модели", "Custom model path"), modelPath, true),
      modelNote,
      this.aiRow(
        L("Список моделей", "Model discovery"),
        refreshModelsButton,
        true,
      ),
      this.aiRow(
        L("Действия с движком", "Engine actions"),
        h("div", { class: "ai-actions" }, testUrl, startEngine, stopEngine),
        true,
      ),
      engineOutput,
      h("p", {
        class: "settings-note",
        text: L(
          "Перед запуском текущие настройки AI сохраняются. Hermes Agent использует этот же URL и модель.",
          "Current AI settings are saved before starting. Hermes Agent uses the same URL and model.",
        ),
      }),
    );

    const storeCard = aiCard(
      L("Магазин моделей / Model store", "Model store"),
      this.aiRow(
        L("Папка моделей", "Model folder"),
        h("div", { class: "ai-inline" }, storeDirInput, pickModelDir, saveModelDir),
        true,
      ),
      storeDirNote,
      storeHardwareNote,
      this.aiRow(
        L("Каталог и обновление", "Catalogue and refresh"),
        h("div", { class: "ai-actions" }, refreshStoreButton),
        true,
      ),
      h("h3", {
        class: "ai-subtitle",
        text: L("Рекомендации под это железо", "Recommended for this hardware"),
      }),
      recommendationsBox,
      h("h3", {
        class: "ai-subtitle",
        text: L("Поиск и загрузка с Hugging Face", "Search and download from Hugging Face"),
      }),
      h("div", { class: "ai-inline" }, searchInput, searchHfButton),
      searchResults,
      h("h3", {
        class: "ai-subtitle",
        text: L("Локальные модели", "Local models"),
      }),
      localBox,
      this.aiRow(
        L("Запускать llama.cpp при входе (systemd)", "Start llama.cpp at login (systemd)"),
        autostart,
      ),
      h("div", { class: "ai-actions" }, applyAutostart),
      autostartNote,
      storeOutput,
      h("p", {
        class: "settings-note",
        text: L(
          "Поиск идёт по Hugging Face API, а рекомендации — по актуальным семействам Qwen 3.5/3.8 и Gemma 4. Каждый файл проверяется по LFS SHA256. Квант подбирается по свободному бюджету RAM/VRAM; кнопка «Подобрать квант» делает это автоматически.",
          "Search uses the Hugging Face API; recommendations use the current Qwen 3.5/3.8 and Gemma 4 families. Every file is checked against its LFS SHA256. The quant is chosen from the available RAM/VRAM budget; “Pick a quant” does it automatically.",
        ),
      }),
    );

    const generationCard = aiCard(
      L("Генерация и сэмплирование / Generation & sampling", "Generation & sampling"),
      this.aiRow("top-p", topP),
      this.aiRow("top-k", topK),
      this.aiRow("repeat penalty", repeatPenalty),
      this.aiRow(L("seed (−1 — случайный)", "seed (−1 — random)"), seed),
      this.aiRow("min-p", minP),
      this.aiRow("typical-p", typicalP),
      this.aiRow(L("repeat last N (−1 — весь контекст)", "repeat last N (−1 — full context)"), repeatLastN),
      this.aiRow(L("Температура", "Temperature"), temperature),
      this.aiRow(L("Макс. токенов ответа", "Max response tokens"), maxTokens),
      this.aiRow(L("Токенов за ответ (--n-predict, −1 — без лимита)", "Tokens per response (--n-predict, −1 — no limit)"), nPredict),
      this.aiRow(L("Оставить токенов при сдвиге (--keep)", "Keep tokens on shift (--keep)"), keep),
      this.aiRow(L("Бюджет рассуждений (--reasoning-budget)", "Reasoning budget (--reasoning-budget)"), reasoningBudget),
      this.aiRow(L("Диапазон dynatemp (--dynatemp-range)", "dynatemp range (--dynatemp-range)"), dynatempRange),
      this.aiRow(L("Экспонента dynatemp (--dynatemp-exp)", "dynatemp exponent (--dynatemp-exp)"), dynatempExp),
      this.aiRow("XTC probability", xtcProbability),
      this.aiRow("XTC threshold", xtcThreshold),
      this.aiRow(L("Не останавливаться на EOS (--ignore-eos)", "Do not stop at EOS (--ignore-eos)"), ignoreEos),
      this.aiRow(L("Масштаб RoPE (--rope-scaling)", "RoPE scaling (--rope-scaling)"), ropeScaling),
      this.aiRow(L("RoPE freq base (--rope-freq-base)", "RoPE freq base (--rope-freq-base)"), ropeFreqBase),
      this.aiRow(L("RoPE freq scale (--rope-freq-scale)", "RoPE freq scale (--rope-freq-scale)"), ropeFreqScale),
    );

    const memoryCard = aiCard(
      L("Память, кэш и сервер / Memory, cache & server", "Memory, cache & server"),
      this.aiRow(L("Мультимодальный проектор (--mmproj)", "Multimodal projector (--mmproj)"), mmproj),
      this.aiRow(L("Прогрев модели (--no-warmup отключает)", "Warm up the model (--no-warmup disables)"), warmup),
      this.aiRow(L("Не выгружать KV-кэш на GPU (--no-kv-offload)", "Keep KV cache off GPU (--no-kv-offload)"), noKvOffload),
      this.aiRow(L("Единый KV-кэш (--kv-unified)", "Unified KV cache (--kv-unified)"), kvUnified),
      this.aiRow(L("Переиспользование кэша (--cache-reuse, 0 — выкл.)", "Cache reuse (--cache-reuse, 0 — off)"), cacheReuse),
      this.aiRow(L("Не сдвигать контекст (--no-context-shift)", "Do not shift context (--no-context-shift)"), noContextShift),
      this.aiRow(L("Полный SWA-кэш (--swa-full)", "Full SWA cache (--swa-full)"), swaFull),
      this.aiRow(L("Тип KV-кэша K", "KV cache type K"), cacheTypeK),
      this.aiRow(L("Тип KV-кэша V", "KV cache type V"), cacheTypeV),
      this.aiRow(L("Потоков на батч (−1 — авто)", "Batch threads (−1 — auto)"), threadsBatch),
      this.aiRow(L("Потоков HTTP (0 — авто)", "HTTP threads (0 — auto)"), threadsHttp),
      this.aiRow(L("Псевдоним модели (--alias)", "Model alias (--alias)"), alias),
      this.aiRow(L("Ключ API сервера (--api-key)", "Server API key (--api-key)"), serverKey.control),
      this.aiRow(L("Таймаут запроса, с (--timeout)", "Request timeout, s (--timeout)"), serverTimeout),
      this.aiRow(L("Метрики Prometheus (--metrics)", "Prometheus metrics (--metrics)"), metrics),
      this.aiRow(L("Слоты /v1/slots (--no-slots отключает)", "Slots /v1/slots (--no-slots disables)"), slots),
      this.aiRow(L("Без встроенного web-UI (--no-webui)", "No built-in web UI (--no-webui)"), noWebui),
      this.aiRow(L("Непрерывный батчинг (--cont-batching)", "Continuous batching (--cont-batching)"), contBatching),
      this.aiRow(L("Jinja-шаблон чата (--jinja)", "Jinja chat template (--jinja)"), jinja),
      this.aiRow(L("Любые другие флаги (в argv как есть)", "Any other flags (passed to argv as-is)"), customCmd),
    );

    const gpuCard = aiCard(
      L("GPU и CPU / GPU & CPU", "GPU & CPU"),
      this.aiRow(L("Контекст, токенов", "Context, tokens"), ctx),
      this.aiRow(L("Слоёв на GPU", "GPU layers"), gpuLayers),
      this.aiRow(L("Потоков CPU (0 — авто)", "CPU threads (0 — auto)"), threads),
      this.aiRow(L("Размер батча", "Batch size"), batch),
      this.aiRow(L("Микробатч (ubatch)", "Micro-batch (ubatch)"), ubatch),
      this.aiRow(L("Параллельных слотов", "Parallel slots"), parallel),
      this.aiRow("Flash Attention", flashAttn),
      this.aiRow(L("Загрузка модели (--load-mode)", "Model loading (--load-mode)"), loadMode),
      this.aiRow("NUMA", numa),
      this.aiRow(L("Разделение тензоров (--tensor-split)", "Tensor split (--tensor-split)"), tensorSplit),
      this.aiRow(L("Основной GPU (--main-gpu)", "Main GPU (--main-gpu)"), mainGpu),
      this.aiRow(L("Режим разделения (--split-mode)", "Split mode (--split-mode)"), splitMode),
      this.aiRow(L("Приоритет процесса (--prio)", "Process priority (--prio)"), prio),
      this.aiRow(L("Приоритет батча (--prio-batch)", "Batch priority (--prio-batch)"), prioBatch),
    );

    const agentCard = aiCard(
      L("Агент и Hermes / Agent & Hermes", "Agent & Hermes"),
      this.aiRow(L("Агент включён", "Agent enabled"), agentEnabled),
      this.aiRow(L("Модель агента", "Agent model"), agentModel),
      this.aiRow(L("Порт агента", "Agent port"), agentPort),
      this.aiRow(L("Системная инструкция", "System prompt"), agentPrompt, true),
      h("p", {
        class: "settings-note",
        text: L(
          "Hermes использует тот же локальный URL и модель, что и AI выше. Порт задаёт HTTP-интерфейс агента; пустая модель означает «как у AI».",
          "Hermes uses the same local URL and model as AI above. The port is the agent HTTP interface; an empty model means “use the AI model”.",
        ),
      }),
      h("div", { class: "ai-actions" }, saveAiButton),
    );

    const diagnosticsCard = aiCard(
      L("Диагностика llama.cpp / llama.cpp diagnostics", "llama.cpp diagnostics"),
      h(
        "div",
        { class: "ai-actions" },
        previewCommand,
        showLog,
        showHelp,
        refreshHelp,
        checkServices,
        checkMic,
      ),
      aiOutput,
      h("p", {
        class: "settings-note",
        text: L(
          "Команда собирается из полей выше. Список флагов читается из установленного llama-server --help, журнал — из ~/.local/share/infinityos/llama-server.log.",
          "The command is built from the fields above. Flags come from the installed llama-server --help; the log from ~/.local/share/infinityos/llama-server.log.",
        ),
      }),
    );

    const ttsCard = aiCard(
      L("TTS — синтез речи / Text to speech", "Text to speech"),
      this.aiRow(L("Озвучивание включено", "TTS enabled"), ttsEnabled),
      this.aiRow(L("Провайдер", "Provider"), ttsProvider),
      this.aiRow(L("Движок", "Engine"), ttsEngine),
      this.aiRow(
        L("Путь к локальной модели", "Local model path"),
        h("div", { class: "ai-inline" }, ttsModel, ttsPickButton),
        true,
      ),
      this.aiRow(L("Модель облака", "Cloud model"), ttsCloudModel),
      this.aiRow(L("Голос / диктор", "Voice / speaker"), ttsVoice),
      this.aiRow(L("Скорость", "Rate"), ttsRate),
      this.aiRow(L("Высота тона", "Pitch"), ttsPitch),
      this.aiRow(L("URL сервера TTS", "TTS server URL"), ttsUrl),
      this.aiRow(L("API-ключ", "API key"), ttsKey.control),
      this.aiRow(L("Команда TTS (шаблон)", "TTS command (template)"), ttsCommand),
      ttsAvailBox,
      ttsModelNote,
      this.aiRow(L("Фраза для проверки", "Test phrase"), ttsTestText),
      h(
        "div",
        { class: "ai-actions" },
        testTtsButton,
        saveTtsButton,
      ),
      ttsOutput,
      h("p", {
        class: "settings-note",
        text: L(
          "Проверка сохраняет настройки речи и запрашивает /api/tts. Аудио сохраняется во временный WAV и проигрывается через pw-play/mpv, если он установлен.",
          "The test saves speech settings and calls /api/tts. Audio is saved to a temporary WAV and played with pw-play/mpv when available.",
        ),
      }),
    );

    const sttCard = aiCard(
      L("STT — распознавание речи / Speech to text", "Speech to text"),
      this.aiRow(L("Распознавание включено", "STT enabled"), sttEnabled),
      this.aiRow(L("Провайдер", "Provider"), sttProvider),
      this.aiRow(L("Движок", "Engine"), sttEngine),
      this.aiRow(
        L("Путь к локальной модели", "Local model path"),
        h("div", { class: "ai-inline" }, sttModel, sttPickButton),
        true,
      ),
      this.aiRow(L("Модель облака", "Cloud model"), sttCloudModel),
      this.aiRow(L("Язык", "Language"), sttLanguage),
      this.aiRow(L("URL сервера STT", "STT server URL"), sttUrl),
      this.aiRow(L("API-ключ", "API key"), sttKey.control),
      this.aiRow(L("Команда STT (шаблон)", "STT command (template)"), sttCommand),
      sttAvailBox,
      sttModelNote,
      h("div", { class: "ai-actions" }, testSttButton, saveSttButton),
      sttOutput,
      h("p", {
        class: "settings-note",
        text: L(
          "Тест записывает 3 секунды через pw-record (16 кГц, моно, s16) и отправляет WAV в /api/stt/transcribe. Если whisper/piper не установлены, панель честно покажет ошибку движка.",
          "The test records 3 seconds with pw-record (16 kHz, mono, s16) and uploads the WAV to /api/stt/transcribe. Missing whisper/piper engines produce a real engine error.",
        ),
      }),
    );

    const globalCard = aiCard(
      L("Глобальная речь / Global speech", "Global speech"),
      this.aiRow(L("Глобальные горячие клавиши (Infinity speechGlobal)", "Global hotkeys (Infinity speechGlobal)"), globalToggle),
      h("p", {
        class: "settings-note",
        text: L(
          "Это мастер-флаг глобальной речи: пока он выключен, бинды молчат и микрофон не пишется. Переключатель сохраняется в настройке Infinity speechGlobal и отправляется в /api/speech/global/enabled.",
          "This is the global speech master switch: while off, hotkeys stay silent and the microphone is not recorded. The toggle is stored in the Infinity speechGlobal setting and sent to /api/speech/global/enabled.",
        ),
      }),
      globalNote,
      h(
        "div",
        { class: "ai-actions" },
        globalReadButton,
        this.aiButton(L("Обновить состояние", "Refresh status"), (button) => {
          void busy(button, L("Обновляю", "Refreshing"), globalOutput, refreshGlobal);
        }),
      ),
      globalOutput,
      h("p", {
        class: "settings-note",
        text: L(
          "Горячие клавиши: SUPER+Alt+T — прочитать выделенное, SUPER+Alt+V — голосовой ввод. Вставка требует wtype, запись — pw-record.",
          "Hotkeys: SUPER+Alt+T reads the selection, SUPER+Alt+V starts dictation. Pasting needs wtype, recording needs pw-record.",
        ),
      }),
    );

    const knowledgeCard = aiCard(
      L("База знаний / Knowledge (Qdrant)", "Knowledge (Qdrant)"),
      this.aiRow(L("База знаний включена", "Knowledge enabled"), knowledgeEnabled),
      this.aiRow("URL", knowledgeUrl),
      this.aiRow(L("Коллекция", "Collection"), knowledgeCollection),
      this.aiRow(L("Модель эмбеддингов", "Embedding model"), embedModel),
      this.aiRow(L("Автоиндексация", "Auto-index"), autoIndex),
      qdrantNote,
      h("div", { class: "ai-actions" }, checkKnowledge, saveKnowledgeButton, restartQdrant),
      knowledgeOutput,
      h("p", {
        class: "settings-note",
        text: L(
          "Векторная база используется агентом для поиска по заметкам, книгам и ZIM. Проверка вызывает /api/qdrant/test, сохранение — /api/qdrant/config, затем обновляется секция knowledge.",
          "The vector store is used by the agent to search notes, books and ZIM. Check calls /api/qdrant/test; save calls /api/qdrant/config and then updates the knowledge section.",
        ),
      }),
    );

    const shortSectionTitle = (title: string): string =>
      title.split("/")[0]?.replace(/\s+—\s+.*$/, "").trim() || title;
    const aiNav = h(
      "nav",
      { class: "ai-section-nav", attrs: { "aria-label": L("Разделы AI", "AI sections") } },
      ...aiSections.map(({ node, title }) =>
        h(
          "button",
          {
            class: "ai-nav-chip",
            attrs: { type: "button", title },
            on: {
              click: () => {
                node.scrollIntoView({ behavior: "smooth", block: "start" });
              },
            },
          },
          h("span", { text: shortSectionTitle(title) }),
        ),
      ),
    );
    replace(
      body,
      banner,
      aiNav,
      providerCard,
      engineCard,
      storeCard,
      generationCard,
      memoryCard,
      gpuCard,
      agentCard,
      diagnosticsCard,
      ttsCard,
      sttCard,
      globalCard,
      knowledgeCard,
    );
  }

  /**
   * One-click installers for the optional heavy backends.  Every download is
   * verified (SHA256 for bundled packages, the backend's own checks for
   * upstream releases), and every step is idempotent: pressing the button on
   * an already configured system only refreshes the missing pieces.
   */
  private async loadBackends(body: HTMLElement): Promise<void> {
    const api = this.shellApi();
    const rowsOf = (value: unknown): Record<string, unknown>[] =>
      Array.isArray(value) ? (value as unknown[]).map(asRecord) : [];
    const delay = (ms: number): Promise<void> =>
      new Promise((resolve) => window.setTimeout(resolve, ms));
    // Backend installs legitimately take minutes; do not apply the 25 s status
    // timeout from command() to them.
    const runShell = (script: string): Promise<string> => this.run(["sh", "-c", script]);
    const fileExists = async (path: string): Promise<boolean> =>
      (await runShell(`test -f ${shellQuote(path)} && echo yes || echo no`)).trim() === "yes";
    const binaryExists = async (name: string): Promise<boolean> =>
      (await runShell(`command -v ${shellQuote(name)} >/dev/null 2>&1 && echo yes || echo no`)).trim() === "yes";
    const verifyFile = async (path: string, sha: string): Promise<void> => {
      const output = await runShell(`sha256sum ${shellQuote(path)} 2>/dev/null || true`);
      const actual = (output.trim().split(/\s+/)[0] ?? "").toLowerCase();
      if (actual !== sha.toLowerCase()) {
        throw new Error(
          this.bi(
            `Контрольная сумма не совпала: ${path}`,
            `Checksum mismatch: ${path}`,
          ),
        );
      }
    };
    const runChecked = async (script: string, label: string): Promise<string> => {
      const output = await runShell(`${script} 2>&1; rc=$?; printf '\\n__INFINITY_EXIT:%s' "$rc"`);
      const match = /__INFINITY_EXIT:(\d+)/.exec(output);
      if (match === null || match[1] !== "0") {
        const detail = output.replace(/__INFINITY_EXIT:\d+\s*$/s, "").trim();
        throw new Error(`${label}: ${detail || this.bi("команда завершилась с ошибкой", "command failed")}`);
      }
      return output.replace(/__INFINITY_EXIT:\d+\s*$/s, "").trim();
    };
    const installPackages = async (
      files: readonly { path: string; sha: string }[],
      log: (line: string) => void,
    ): Promise<void> => {
      for (const file of files) {
        if (!(await fileExists(file.path))) {
          throw new Error(
            this.bi(
              `В образе нет пакета ${file.path}. Пересоберите ISO или установите пакет вручную.`,
              `The image does not contain ${file.path}. Rebuild the ISO or install the package manually.`,
            ),
          );
        }
        await verifyFile(file.path, file.sha);
        log(this.bi(`SHA256 проверен: ${file.path.split("/").pop()}`, `SHA256 verified: ${file.path.split("/").pop()}`));
      }
      const paths = files.map((file) => shellQuote(file.path)).join(" ");
      // Bundled packages are verified above.  Use a temporary pacman config
      // with SigLevel=Never because they are local files, not a signed repo.
      const script =
        'tmp=$(mktemp /tmp/infinityos-pacman.XXXXXX.conf); ' +
        'sed "s/^SigLevel.*/SigLevel = Never/" /etc/pacman.conf > "$tmp"; ' +
        `pkexec pacman --config "$tmp" -U --noconfirm --needed ${paths}; ` +
        'rc=$?; rm -f "$tmp"; exit $rc';
      log(this.bi("Устанавливаю пакеты…", "Installing packages…"));
      await runChecked(script, "pacman");
    };

    const [updatesResult, qdrantResult, modelsResult, speechResult, portprotonResult] = await Promise.all([
      api.get<Record<string, unknown>>("/api/updates/status"),
      api.get<Record<string, unknown>>("/api/qdrant/status"),
      api.get<Record<string, unknown>>("/api/models/status"),
      api.get<Record<string, unknown>>("/api/speech/models"),
      api.get<Record<string, unknown>>("/api/portproton"),
    ]);
    const updates = asRecord(updatesResult.value);
    const components = asRecord(updates.components);
    const hermes = asRecord(components.hermes);
    const llama = asRecord(components.llama);
    const qdrant = asRecord(qdrantResult.value);
    const models = asRecord(modelsResult.value);
    const speech = asRecord(speechResult.value);
    const portproton = asRecord(portprotonResult.value);
    const recommendations = rowsOf(models.recommendations);
    const speechModels = rowsOf(speech.models);
    const piperVoice = speechModels.find((entry) => asText(entry.voice_id) === PIPER_VOICE);
    const whisperModel = speechModels.find((entry) => asText(entry.id) === WHISPER_MODEL);
    const [qdrantPkg, hadQdrant, hadWhisper] = await Promise.all([
      fileExists(QDRANT_PACKAGE),
      binaryExists("qdrant"),
      binaryExists("whisper-cli"),
    ]);
    const piperReady = asText(speech.piper_bin) !== "" && piperVoice?.installed === true;

    const output = this.output("");
    const buttons: HTMLButtonElement[] = [];
    let busy = false;
    const setBusy = (value: boolean): void => {
      busy = value;
      for (const button of buttons) button.disabled = value;
    };
    const logLine = (line: string): void => {
      output.textContent = `${output.textContent ?? ""}${line}\n`;
      output.scrollTop = output.scrollHeight;
    };
    const run = async (label: string, action: (log: (line: string) => void) => Promise<void>): Promise<void> => {
      if (busy) return;
      output.textContent = "";
      setBusy(true);
      logLine(`${label}…`);
      try {
        await action(logLine);
        logLine(this.bi("Готово.", "Done."));
      } catch (error) {
        logLine(`${this.bi("Ошибка", "Error")}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        setBusy(false);
      }
    };
    const button = (label: string, primary: boolean, action: (log: (line: string) => void) => Promise<void>): HTMLElement => {
      const node = h("button", {
        class: primary ? "primary-button" : "secondary-button",
        attrs: { type: "button" },
        text: label,
        on: { click: () => void run(label, action) },
      }) as HTMLButtonElement;
      buttons.push(node);
      return node;
    };

    const waitSpeechModel = async (
      id: string,
      log: (line: string) => void,
    ): Promise<void> => {
      let sawProgress = false;
      for (let attempt = 0; attempt < 900; attempt += 1) {
        const response = await api.get<Record<string, unknown>>(
          `/api/speech/models/progress?id=${encodeURIComponent(id)}`,
        );
        if (!response.ok) throw new Error(response.error);
        const job = asRecord(asRecord(response.value).progress);
        const state = asText(job.state);
        if (state !== "") sawProgress = true;
        if (state === "done") return;
        if (state === "error") throw new Error(asText(job.error) || id);
        if (state === "" && !sawProgress) return;
        if (attempt % 15 === 0) {
          const percent = asNumber(job.percent, 0);
          log(`${id}: ${state || this.bi("загрузка", "downloading")}${percent > 0 ? ` ${Math.round(percent)}%` : ""}`);
        }
        await delay(1000);
      }
      throw new Error(this.bi(`Таймаут загрузки ${id}`, `Timed out downloading ${id}`));
    };

    const installHermes = async (log: (line: string) => void): Promise<void> => {
      log(this.bi("Hermes: проверяю обновления (только backend, без GUI)…", "Hermes: checking updates (backend only, no GUI)…"));
      const check = await api.post<Record<string, unknown>>(
        "/api/updates/check",
        { component: "hermes" },
        { timeoutSeconds: 180 },
      );
      if (!check.ok) throw new Error(check.error);
      const apply = await api.post<Record<string, unknown>>(
        "/api/updates/apply",
        { component: "hermes" },
        { timeoutSeconds: 1900 },
      );
      if (!apply.ok) throw new Error(apply.error);
      log(prettyValue(apply.value));
      log(this.bi("Hermes backend готов; GUI не устанавливается.", "Hermes backend is ready; no GUI is installed."));
    };

    const installLlama = async (log: (line: string) => void): Promise<void> => {
      log(this.bi("llama.cpp: проверяю upstream Vulkan-сборку…", "llama.cpp: checking the upstream Vulkan build…"));
      const check = await api.post<Record<string, unknown>>(
        "/api/updates/check",
        { component: "llama" },
        { timeoutSeconds: 180 },
      );
      if (!check.ok) throw new Error(check.error);
      const apply = await api.post<Record<string, unknown>>(
        "/api/updates/apply",
        { component: "llama" },
        { timeoutSeconds: 1900 },
      );
      if (!apply.ok) throw new Error(apply.error);
      log(this.bi("Движок llama.cpp установлен.", "The llama.cpp engine is installed."));
      const status = await api.get<Record<string, unknown>>("/api/models/status");
      if (!status.ok) throw new Error(status.error);
      const catalogue = rowsOf(asRecord(status.value).recommendations);
      const entry =
        catalogue.find((item) => asText(item.fit) === "fits" && item.installed !== true) ??
        catalogue.find((item) => item.installed === true) ??
        catalogue[0];
      if (entry === undefined) throw new Error(this.bi("Каталог моделей пуст", "The model catalogue is empty"));
      const id = asText(entry.id);
      const title = asText(entry.title) || id;
      log(this.bi(`Модель: ${title}`, `Model: ${title}`));
      if (entry.installed !== true) {
        const download = await api.post<Record<string, unknown>>("/api/models/download", { id });
        if (!download.ok) throw new Error(download.error);
        for (let attempt = 0; attempt < 2400; attempt += 1) {
          const progress = await api.get<Record<string, unknown>>(
            `/api/models/progress?id=${encodeURIComponent(id)}`,
          );
          if (!progress.ok) throw new Error(progress.error);
          const job = asRecord(asRecord(progress.value).job);
          const state = asText(job.state);
          if (state === "done") break;
          if (state === "error") throw new Error(asText(job.error) || id);
          if (attempt % 30 === 0) {
            log(`${title}: ${Math.round(asNumber(job.percent, 0))}%`);
          }
          await delay(1000);
        }
      }
      const applied = await api.post<Record<string, unknown>>("/api/models/apply", { id });
      if (!applied.ok) throw new Error(applied.error);
      const path = asText(asRecord(applied.value).path) || asText(entry.target);
      const started = await api.post<Record<string, unknown>>("/api/ai/start", { model: path });
      if (!started.ok) {
        log(`${this.bi("Модель выбрана, но llama-server не запустился", "Model selected, but llama-server did not start")}: ${started.error}`);
      } else {
        log(this.bi("llama-server запущен.", "llama-server is running."));
      }
    };

    const installQdrant = async (log: (line: string) => void): Promise<void> => {
      log(this.bi("Qdrant: устанавливаю пакет из образа…", "Qdrant: installing the bundled package…"));
      await installPackages([{ path: QDRANT_PACKAGE, sha: QDRANT_SHA }], log);
      await runShell("pkexec systemd-sysusers /usr/lib/sysusers.d/qdrant.conf 2>&1 || true");
      await runChecked("pkexec systemctl enable --now qdrant.service", "Qdrant service");
      let available = false;
      for (let attempt = 0; attempt < 90; attempt += 1) {
        const status = await api.get<Record<string, unknown>>("/api/qdrant/status");
        if (status.ok && asRecord(status.value).available === true) {
          available = true;
          break;
        }
        await delay(1000);
      }
      if (!available) throw new Error(this.bi("Qdrant не поднялся за 90 секунд", "Qdrant did not start within 90 seconds"));
      log(this.bi("Qdrant запущен. Скачиваю модель эмбеддингов…", "Qdrant is running. Downloading the embedding model…"));
      const download = await api.post<Record<string, unknown>>("/api/qdrant/download-model", {});
      if (!download.ok) throw new Error(download.error);
      if (asRecord(download.value).already !== true) {
        for (let attempt = 0; attempt < 1800; attempt += 1) {
          const status = await api.get<Record<string, unknown>>("/api/qdrant/download-model/status");
          if (!status.ok) throw new Error(status.error);
          const job = asRecord(status.value);
          if (job.running !== true) {
            if (asText(job.error) !== "") throw new Error(asText(job.error));
            break;
          }
          if (attempt % 20 === 0) {
            log(`${this.bi("Эмбеддинги", "Embeddings")}: ${asText(job.stage) || "…"} ${Math.round(asNumber(job.progress, 0))}%`);
          }
          await delay(1000);
        }
      }
      const config = await api.post<Record<string, unknown>>("/api/qdrant/config", {
        url: "http://127.0.0.1:6333",
        collection: "infinityos",
        auto_index: true,
        index_notes: true,
        index_books: true,
        index_zim: true,
        index_settings: true,
      });
      if (!config.ok) throw new Error(config.error);
      const refresh = await api.post<Record<string, unknown>>("/api/qdrant/refresh", {});
      if (!refresh.ok) throw new Error(refresh.error);
      log(this.bi("База знаний настроена; индексация запущена.", "Knowledge base configured; indexing started."));
    };

    const installPiper = async (log: (line: string) => void): Promise<void> => {
      log(this.bi("Piper: скачиваю движок и русский голос…", "Piper: downloading the engine and Russian voice…"));
      const result = await api.post<Record<string, unknown>>(
        `/api/tts/install-piper?voice=${encodeURIComponent(PIPER_VOICE)}`,
        {},
      );
      if (!result.ok) throw new Error(result.error);
      const value = asRecord(result.value);
      if (value.ok === false) throw new Error(asText(value.error) || "Piper");
      await waitSpeechModel("piper-core", log);
      await waitSpeechModel(PIPER_VOICE_ID, log);
      const apply = await api.post<Record<string, unknown>>("/api/speech/models/apply", { id: PIPER_VOICE_ID });
      if (!apply.ok) throw new Error(apply.error);
      log(this.bi("Piper готов.", "Piper is ready."));
    };

    const installWhisper = async (log: (line: string) => void): Promise<void> => {
      log(this.bi("Whisper: устанавливаю движок и модель…", "Whisper: installing the engine and model…"));
      await installPackages(WHISPER_PACKAGES, log);
      const download = await api.post<Record<string, unknown>>("/api/speech/models/download", { id: WHISPER_MODEL });
      if (!download.ok) throw new Error(download.error);
      await waitSpeechModel(WHISPER_MODEL, log);
      const apply = await api.post<Record<string, unknown>>("/api/speech/models/apply", { id: WHISPER_MODEL });
      if (!apply.ok) throw new Error(apply.error);
      log(this.bi("Whisper готов.", "Whisper is ready."));
    };

    const installPortProton = async (log: (line: string) => void): Promise<void> => {
      log(this.bi("PortProton: синхронизирую pacman и multilib…", "PortProton: syncing pacman and multilib…"));
      await runChecked("pkexec pacman -Sy --noconfirm", "pacman -Sy");
      log(this.bi("PortProton: ставлю пакет и 32-битные зависимости…", "PortProton: installing the package and 32-bit dependencies…"));
      await runChecked("pkexec pacman -S --needed --noconfirm portproton", "PortProton");
      log(this.bi(
        "PortProton установлен. При первом запуске он докачает Wine/Proton-компоненты.",
        "PortProton is installed. It will download Wine/Proton components on first launch.",
      ));
    };

    const installGeProton = async (log: (line: string) => void): Promise<void> => {
      log(this.bi("GE-Proton: запрашиваю последний релиз…", "GE-Proton: checking the latest release…"));
      const started = await api.post<Record<string, unknown>>("/api/portproton/download", {});
      if (!started.ok) throw new Error(started.error);
      const value = asRecord(started.value);
      if (value.ok === false) throw new Error(asText(value.error) || "GE-Proton");
      if (value.already === true) {
        log(this.bi("GE-Proton уже установлен.", "GE-Proton is already installed."));
        return;
      }
      for (let attempt = 0; attempt < 1800; attempt += 1) {
        const status = await api.get<Record<string, unknown>>("/api/portproton/job");
        if (!status.ok) throw new Error(status.error);
        const job = asRecord(asRecord(status.value).job);
        const percent = Math.round(asNumber(job.percent, 0));
        const phase = asText(job.phase);
        if (attempt % 5 === 0 && phase !== "") log(`${phase} ${percent}%`);
        if (asText(job.error) !== "") throw new Error(asText(job.error));
        if (job.active !== true) {
          log(this.bi("GE-Proton установлен.", "GE-Proton is installed."));
          return;
        }
        await delay(1000);
      }
      throw new Error(this.bi("Таймаут загрузки GE-Proton", "GE-Proton download timed out"));
    };

    const installAll = async (log: (line: string) => void): Promise<void> => {
      const confirmed = this.confirm === undefined
        ? window.confirm(this.bi(
            "Скачать Hermes, llama.cpp, Qdrant, Piper и Whisper? Это несколько гигабайт и может занять время.",
            "Download Hermes, llama.cpp, Qdrant, Piper and Whisper? This is several gigabytes and can take a while.",
          ))
        : await this.confirm({
            title: this.bi("Установить все бекенды", "Install all backends"),
            message: this.bi(
              "Будут установлены только backend-компоненты, без десктопных приложений. После установки база знаний будет проиндексирована.",
              "Only backend components will be installed, without desktop apps. The knowledge base will be indexed afterwards.",
            ),
            confirmText: this.bi("Установить", "Install"),
            cancelText: this.i18n.t("common.cancel"),
          });
      if (!confirmed) return;
      const steps: [string, (log: (line: string) => void) => Promise<void>][] = [
        ["Hermes", installHermes],
        ["llama.cpp", installLlama],
        ["Qdrant", installQdrant],
        ["Piper", installPiper],
        ["Whisper", installWhisper],
      ];
      let failed = 0;
      for (const [name, step] of steps) {
        try {
          await step(log);
        } catch (error) {
          failed += 1;
          log(`${name}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      log(this.bi(
        failed === 0 ? "Все бекенды установлены." : `Завершено; ошибок: ${failed}.`,
        failed === 0 ? "All backends installed." : `Finished with ${failed} error(s).`,
      ));
    };

    const statusRow = (label: string, value: string, good = false): HTMLElement =>
      h(
        "div",
        { class: "setting-row ss-status-row" },
        h("span", { class: "setting-label", text: label }),
        h("div", { class: "setting-control" }, this.chip(value, good ? "ok" : "muted")),
      );
    const card = (
      iconName: string,
      title: string,
      note: string,
      ...children: (Node | string | null)[]
    ): HTMLElement =>
      this.iconCard(
        iconName,
        title,
        h("p", { class: "settings-note", text: note }),
        h("div", { class: "ss-status-list" }, ...children),
      );
    const whisperReady = hadWhisper || whisperModel?.installed === true;
    const summaryChips = h(
      "div",
      { class: "ss-summary-chips" },
      this.chip(
        `Hermes: ${asText(hermes.current) !== "" ? this.bi("готов", "ready") : this.bi("не установлен", "not installed")}`,
        asText(hermes.current) !== "" ? "ok" : "muted",
      ),
      this.chip(
        `llama.cpp: ${asText(llama.current) !== "" ? this.bi("готов", "ready") : this.bi("не установлен", "not installed")}`,
        asText(llama.current) !== "" ? "ok" : "muted",
      ),
      this.chip(
        `Qdrant: ${qdrant.available === true ? this.bi("доступен", "available") : this.bi("не установлен", "not installed")}`,
        qdrant.available === true ? "ok" : "muted",
      ),
      this.chip(
        `Piper: ${piperReady ? this.bi("готов", "ready") : this.bi("не установлен", "not installed")}`,
        piperReady ? "ok" : "muted",
      ),
      this.chip(
        `Whisper: ${whisperReady ? this.bi("готов", "ready") : this.bi("не установлен", "not installed")}`,
        whisperReady ? "ok" : "muted",
      ),
      this.chip(
        `PortProton: ${portproton.installed === true ? this.bi("установлен", "installed") : this.bi("не установлен", "not installed")}`,
        portproton.installed === true ? "ok" : "muted",
      ),
    );

    replace(
      body,
      this.iconCard(
        "spark",
        this.bi("AI-бекенды в один клик", "One-click AI backends"),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Устанавливаются только backend-компоненты: Hermes без GUI, llama.cpp, Qdrant, Piper и Whisper. После установки база знаний индексирует заметки, книги, ZIM и настройки.",
            "Only backend components are installed: Hermes without GUI, llama.cpp, Qdrant, Piper and Whisper. Afterwards the knowledge base indexes notes, books, ZIM and settings.",
          ),
        }),
        summaryChips,
      ),
      card(
        "spark",
        "Hermes Agent (backend)",
        this.bi("Только серверная часть Hermes, десктопное приложение не устанавливается.", "Hermes server side only; the desktop app is not installed."),
        statusRow(this.bi("Версия", "Version"), asText(hermes.current) || this.bi("не установлен", "not installed"), asText(hermes.current) !== ""),
        statusRow(this.bi("Состояние", "State"), hermes.running === true ? this.bi("запущен", "running") : this.bi("остановлен", "stopped"), hermes.running === true),
        h("div", { class: "custom-inline-actions" }, button(this.bi("Установить / обновить Hermes", "Install / update Hermes"), true, installHermes)),
      ),
      card(
        "chip",
        "llama.cpp + модель",
        this.bi("Vulkan-сборка upstream, выбранная модель и запуск llama-server. Модель скачивается с SHA256.", "Upstream Vulkan build, a selected model and llama-server startup. The model is downloaded with SHA256 verification."),
        statusRow(this.bi("Движок", "Engine"), asText(llama.current) || this.bi("не установлен", "not installed"), asText(llama.current) !== ""),
        statusRow(this.bi("Сервер", "Server"), llama.running === true ? this.bi("запущен", "running") : this.bi("остановлен", "stopped"), llama.running === true),
        statusRow(this.bi("Модель", "Model"), asText(models.selected) || this.bi("не выбрана", "not selected"), asText(models.selected) !== ""),
        h("div", { class: "custom-inline-actions" }, button(this.bi("Установить llama.cpp + модель", "Install llama.cpp + model"), true, installLlama)),
      ),
      card(
        "database",
        "Qdrant + модель эмбеддингов",
        this.bi("Пакет Qdrant уже в образе; установщик проверяет SHA256, поднимает qdrant.service, скачивает модель и индексирует знания.", "The Qdrant package is in the image; the installer verifies SHA256, starts qdrant.service, downloads the model and indexes knowledge."),
        statusRow(this.bi("Пакет в образе", "Package in image"), qdrantPkg ? this.bi("есть", "present") : this.bi("нет", "missing"), qdrantPkg),
        statusRow(this.bi("Qdrant", "Qdrant"), qdrant.available === true ? this.bi("доступен", "available") : hadQdrant ? this.bi("установлен, не запущен", "installed, not running") : this.bi("не установлен", "not installed"), qdrant.available === true),
        h("div", { class: "custom-inline-actions" }, button(this.bi("Установить Qdrant + модель", "Install Qdrant + model"), true, installQdrant)),
      ),
      card(
        "mic",
        "Piper + Whisper",
        this.bi("Piper — нейронный TTS с русским голосом; Whisper — локальное распознавание речи. Оба работают без облака.", "Piper is neural TTS with a Russian voice; Whisper is local speech recognition. Both work without the cloud."),
        statusRow("Piper", piperReady ? this.bi("готов", "ready") : this.bi("не установлен", "not installed"), piperReady),
        statusRow("Whisper", whisperReady ? this.bi("готов", "ready") : this.bi("не установлен", "not installed"), whisperReady),
        h("div", { class: "custom-inline-actions" },
          button(this.bi("Установить Piper + русский голос", "Install Piper + Russian voice"), false, installPiper),
          button(this.bi("Установить Whisper + модель", "Install Whisper + model"), false, installWhisper),
        ),
      ),
      card(
        "play",
        this.bi("Игры: PortProton + GE-Proton", "Games: PortProton + GE-Proton"),
        this.bi(
          "PortProton — Wine/Proton-лаунчер для Windows-игр; GE-Proton — свежая сборка GloriousEggroll. Пакет PortProton и multilib ставятся по кнопке, GE-Proton скачивается отдельно.",
          "PortProton is a Wine/Proton launcher for Windows games; GE-Proton is the latest GloriousEggroll build. The PortProton package and multilib install by button; GE-Proton downloads separately.",
        ),
        statusRow("PortProton", portproton.installed === true ? this.bi("установлен", "installed") : this.bi("не установлен", "not installed"), portproton.installed === true),
        statusRow(this.bi("Сборки Proton", "Proton builds"), String(asNumber(portproton.version_count, 0)), asNumber(portproton.version_count, 0) > 0),
        h("div", { class: "custom-inline-actions" },
          button(this.bi("Установить PortProton", "Install PortProton"), true, installPortProton),
          button(this.bi("Установить GE-Proton", "Install GE-Proton"), false, installGeProton),
        ),
      ),
      this.iconCard(
        "layers",
        this.bi("Всё сразу", "Install everything"),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Последовательно установит Hermes, llama.cpp, Qdrant, Piper и Whisper. Если один компонент не установится, остальные продолжат работу, а ошибка останется в журнале.",
            "Installs Hermes, llama.cpp, Qdrant, Piper and Whisper sequentially. If one component fails, the rest continue and the error stays in the log.",
          ),
        }),
        h("div", { class: "custom-inline-actions" },
          button(this.bi("Установить все бекенды", "Install all backends"), true, installAll),
          h("button", {
            class: "secondary-button",
            attrs: { type: "button" },
            on: { click: () => void this.refreshCurrent() },
          },
          icon("refresh", 14),
          h("span", { text: this.bi("Обновить статус", "Refresh status") }),
          ),
        ),
        output,
      ),
    );
  }

  private async loadPeripherals(body: HTMLElement): Promise<void> {
    const [usb, pci, cameras, scanners, gamepads, ups] = await Promise.all([
      this.command(["lsusb"]),
      this.command(["lspci"]),
      this.command(["sh", "-c", "v4l2-ctl --list-devices 2>/dev/null || true"]),
      this.command(["sh", "-c", "sane-find-scanner 2>/dev/null | head -40 || true"]),
      this.command(["sh", "-c", "ls -1 /dev/input/js* /dev/input/by-id/*joystick* /dev/input/by-id/*gamepad* 2>/dev/null | head -20 || true"]),
      this.command([
        "sh",
        "-c",
        "for d in $(upower -e 2>/dev/null | grep -i ups); do upower -i \"$d\" | sed -n '1,14p'; done",
      ]),
    ]);
    const splitLines = (text: string): string[] =>
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== "");
    const usbLines = splitLines(usb);
    const pciLines = splitLines(pci);
    const cameraLines = splitLines(cameras);
    const scannerLines = splitLines(scanners);
    const gamepadLines = splitLines(gamepads);
    const upsLines = splitLines(ups);
    const codeList = (lines: string[]): HTMLElement =>
      h(
        "div",
        { class: "ss-code-lines" },
        ...lines.map((line) => h("div", { class: "ss-code-line", text: line })),
      );
    const deviceCard = (
      iconName: string,
      title: string,
      lines: string[],
      emptyTitle: string,
      emptyHint: string,
    ): HTMLElement =>
      this.iconCard(
        iconName,
        title,
        lines.length === 0
          ? this.emptyState(iconName, emptyTitle, emptyHint, { compact: true })
          : codeList(lines),
      );
    replace(
      body,
      deviceCard(
        "layers",
        "USB",
        usbLines,
        this.bi("USB-устройства не найдены", "No USB devices found"),
        this.bi(
          "Подключите устройство или проверьте, что утилита lsusb доступна.",
          "Connect a device or make sure the lsusb utility is available.",
        ),
      ),
      deviceCard(
        "chip",
        "PCI",
        pciLines,
        this.bi("PCI-устройства не найдены", "No PCI devices found"),
        this.bi(
          "Список PCI пуст — возможно, утилита lspci недоступна в этой среде.",
          "The PCI list is empty — lspci may be unavailable in this environment.",
        ),
      ),
      deviceCard(
        "camera",
        this.bi("Камеры", "Cameras"),
        cameraLines,
        this.bi("Камеры не найдены", "No cameras found"),
        this.bi(
          "Подключите веб-камеру или проверьте устройства v4l2.",
          "Connect a webcam or check the v4l2 devices.",
        ),
      ),
      deviceCard(
        "doc",
        this.bi("Сканеры", "Scanners"),
        scannerLines,
        this.bi("Сканеры не найдены", "No scanners found"),
        this.bi(
          "Подключите сканер или проверьте поддержку SANE.",
          "Connect a scanner or check SANE support.",
        ),
      ),
      deviceCard(
        "play",
        this.bi("Геймпады и джойстики", "Gamepads and joysticks"),
        gamepadLines,
        this.bi("Геймпады не найдены", "No gamepads found"),
        this.bi(
          "Подключите контроллер — он появится в /dev/input.",
          "Connect a controller and it will appear in /dev/input.",
        ),
      ),
      deviceCard(
        "battery",
        this.bi("ИБП / UPS", "UPS"),
        upsLines,
        this.bi("ИБП не найден", "No UPS found"),
        this.bi(
          "Источник бесперебойного питания не обнаружен через upower.",
          "No uninterruptible power supply was found via upower.",
        ),
      ),
      this.iconCard(
        "spark",
        this.bi("Быстрые действия", "Quick actions"),
        h(
          "div",
          { class: "ss-quick-grid" },
          this.action(this.bi("Принтеры", "Printers"), ["system-config-printer"], undefined, "printer"),
          this.action(this.bi("Сканирование", "Scanning"), ["simple-scan"], undefined, "doc"),
          this.action("Bluetooth", ["blueman-manager"], undefined, "bluetooth"),
          this.action(this.bi("Диски", "Disks"), ["gnome-disks"], undefined, "database"),
          this.action(this.t("cameraTest"), [
            "sh",
            "-c",
            "timeout 20 mpv --no-audio --really-quiet av://v4l2:/dev/video0 2>/dev/null || true",
          ], undefined, "camera"),
          this.action(this.t("micTest"), [
            "sh",
            "-c",
            "arecord -d 3 -f cd /tmp/infinity-mic.wav 2>/dev/null && mpv --really-quiet /tmp/infinity-mic.wav 2>/dev/null; rm -f /tmp/infinity-mic.wav",
          ], undefined, "mic"),
        ),
      ),
    );
  }

  private action(
    label: string,
    argv: string[],
    after?: () => void,
    iconName?: string,
    danger = false,
  ): HTMLElement {
    const button = h(
      "button",
      {
        class: `secondary-button${danger ? " danger" : ""}`,
        attrs: { type: "button" },
        ...(iconName === undefined ? { text: label } : {}),
        on: {
          click: () => {
            void this.command(argv)
              .then((text) => {
                if (this.body !== null && text.trim() !== "") {
                  this.body.prepend(this.card(this.t("result"), this.output(text)));
                }
              })
              .catch((error) => {
                if (this.body !== null) {
                  this.body.prepend(this.card(
                    this.t("result"),
                    this.output(error instanceof Error ? error.message : String(error)),
                  ));
                }
              })
              .finally(() => after?.());
          },
        },
      },
      iconName === undefined ? null : icon(iconName, 14),
      iconName === undefined ? null : h("span", { text: label }),
    );
    return button;
  }

  private expansionLanguage(): "ru" | "en" {
    const language = this.settings?.get().language ?? this.getLanguage?.() ?? "ru";
    return language === "ru" ? "ru" : "en";
  }

  private expansionStore(): SettingsStore {
    if (this.settings !== undefined) return this.settings;
    const self = this;
    return {
      get: () =>
        ({
          extensions: self.fallbackExpansions.extensions,
          widgets: self.fallbackExpansions.widgets,
          language: self.expansionLanguage(),
        }) as unknown as Settings,
      set: (patch: Partial<Settings>) => {
        if (patch.extensions !== undefined) self.fallbackExpansions.extensions = patch.extensions;
        if (patch.widgets !== undefined) self.fallbackExpansions.widgets = patch.widgets;
      },
    } as unknown as SettingsStore;
  }

  private expansionExtensions(): ExtensionDef[] {
    return this.expansionStore().get().extensions;
  }

  private updateExpansionsNavBadge(): void {
    const item = this.element?.querySelector<HTMLElement>(
      '.custom-nav-item[data-tab="expansions"]',
    );
    if (item === null || item === undefined) return;
    const count = this.expansionExtensions().length;
    const existing = item.querySelector<HTMLElement>(".custom-nav-count");
    if (count <= 0) {
      existing?.remove();
      return;
    }
    if (existing === null || existing === undefined) {
      item.append(h("span", { class: "custom-nav-count", text: String(count) }));
    } else {
      existing.textContent = String(count);
    }
  }

  private redrawExpansions(): void {
    this.updateExpansionsNavBadge();
    if (this.element !== null && this.body !== null && this.tab === "expansions") {
      this.loadExpansions(this.body);
    }
  }

  private hashExpansionId(value: string): number {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
    }
    return hash;
  }

  private loadExpansions(body: HTMLElement): void {
    const store = this.expansionStore();
    const lang = this.expansionLanguage();
    const extensions = store.get().extensions;
    const metaMap = readExtensionMeta();
    const curatedByInstallId = new Map<string, ExtensionCatalogEntry>();
    for (const entry of EXTENSION_CATALOG) {
      curatedByInstallId.set(catalogExtensionInstallId(entry.id), entry);
    }
    const activeCount = extensions.filter((extension) => extension.enabled).length;

    const bannerButton = h(
      "button",
      {
        class: "exp-primary-btn",
        attrs: { type: "button" },
        on: {
          click: () => {
            const extension = createBlankShellExtension(store, lang);
            this.report(this.bi("Расширение создано", "Extension created"));
            this.updateExpansionsNavBadge();
            this.close();
            window.dispatchEvent(
              new CustomEvent("infinityos:open-catalog", {
                detail: { section: "extensions", detailId: extension.id },
              }),
            );
          },
        },
      },
      icon("plus", 14),
      h("span", { text: this.t("expansions.create") }),
    );
    const banner = h(
      "section",
      { class: "exp-banner" },
      h(
        "div",
        { class: "exp-banner-copy" },
        h(
          "div",
          { class: "exp-banner-title" },
          h("h2", { text: this.t("expansions.hotReload") }),
          h("span", { class: "exp-live-pill", text: "Live" }),
        ),
        h("p", { text: this.t("expansions.hotReloadHint") }),
      ),
      bannerButton,
    );

    const rows: HTMLElement[] = [];
    for (const extension of extensions) {
      const curated = curatedByInstallId.get(extension.id);
      const meta = metaMap[extension.id];
      const description =
        curated !== undefined
          ? curated.description[lang]
          : meta?.description !== undefined && meta.description !== ""
            ? meta.description
            : this.bi(
                "Пользовательское расширение оболочки",
                "Custom shell extension",
              );
      const gradient =
        curated?.gradient ??
        CATALOG_GRADIENT_IDS[
          this.hashExpansionId(extension.id) % CATALOG_GRADIENT_IDS.length
        ] ??
        "blue";
      const iconName = curated?.icon ?? "spark";
      const title = curated !== undefined ? curated.name[lang] : extension.name;
      const badge =
        curated?.badge !== undefined
          ? CATALOG_BADGE_LABELS[curated.badge][lang]
          : `v${meta?.version !== undefined && meta.version !== "" ? meta.version : "1.0.0"}`;
      const toggle = h(
        "button",
        {
          class: `exp-toggle ${extension.enabled ? "on" : ""}`.trim(),
          attrs: {
            type: "button",
            role: "switch",
            "aria-checked": extension.enabled ? "true" : "false",
            "aria-label": this.bi("Включено", "Enabled"),
            title: this.bi("Включено", "Enabled"),
          },
          on: {
            click: () => {
              setExtensionEnabled(store, extension.id, !extension.enabled);
              this.redrawExpansions();
            },
          },
        },
        h("span", { class: "exp-toggle-knob" }),
      );
      rows.push(
        h(
          "div",
          { class: "exp-ext-row" },
          h("span", { class: `exp-ext-icon grad-${gradient}` }, icon(iconName, 17)),
          h(
            "div",
            { class: "exp-ext-copy" },
            h(
              "div",
              { class: "exp-ext-title" },
              h("b", { text: title }),
              h("span", { class: "exp-ext-badge", text: badge }),
            ),
            h("small", { text: description }),
          ),
          h("div", { class: "exp-ext-action" }, toggle),
        ),
      );
    }
    const maxRows = 4;
    if (extensions.length < maxRows) {
      const uninstalled = EXTENSION_CATALOG.filter(
        (entry) =>
          !extensions.some(
            (extension) => extension.id === catalogExtensionInstallId(entry.id),
          ),
      ).slice(0, maxRows - extensions.length);
      for (const entry of uninstalled) {
        const install = h(
          "button",
          {
            class: "exp-install-btn",
            attrs: { type: "button" },
            text: this.i18n.t("catalog.install"),
            on: {
              click: () => {
                installCatalogExtension(store, entry);
                this.report(
                  this.bi(
                    `Расширение «${entry.name.ru}» установлено`,
                    `Extension “${entry.name.en}” installed`,
                  ),
                );
                this.redrawExpansions();
              },
            },
          },
        );
        rows.push(
          h(
            "div",
            { class: "exp-ext-row" },
            h(
              "span",
              { class: `exp-ext-icon grad-${entry.gradient}` },
              icon(entry.icon, 17),
            ),
            h(
              "div",
              { class: "exp-ext-copy" },
              h(
                "div",
                { class: "exp-ext-title" },
                h("b", { text: entry.name[lang] }),
                h("span", {
                  class: "exp-ext-badge",
                  text:
                    entry.badge !== undefined
                      ? CATALOG_BADGE_LABELS[entry.badge][lang]
                      : `v${entry.version}`,
                }),
              ),
              h("small", { text: entry.description[lang] }),
            ),
            h("div", { class: "exp-ext-action" }, install),
          ),
        );
      }
    }
    const totalCatalog =
      EXTENSION_CATALOG.length +
      extensions.filter((extension) => !curatedByInstallId.has(extension.id)).length;
    const showAll = h(
      "button",
      {
        class: "exp-more-btn",
        attrs: { type: "button" },
        text: this.t("expansions.showAll", { count: totalCatalog }),
        on: {
          click: () => {
            this.close();
            window.dispatchEvent(
              new CustomEvent("infinityos:open-catalog", {
                detail: { section: "extensions" },
              }),
            );
          },
        },
      },
    );
    const leftPanel = h(
      "section",
      { class: "exp-panel exp-installed-panel" },
      h(
        "div",
        { class: "exp-panel-head" },
        h("h2", { text: this.t("expansions.installedExtensions") }),
        h("span", {
          class: "exp-panel-badge",
          text: `${activeCount} ${this.t("expansions.active")}`,
        }),
      ),
      h("div", { class: "exp-ext-list" }, ...rows),
      showAll,
    );

    const miniCard = (entry: WidgetCatalogEntry | undefined, art: HTMLElement): HTMLElement | null => {
      if (entry === undefined) return null;
      const installed = catalogWidgetInstalled(store, entry);
      const enabled = catalogWidgetEnabled(store, entry);
      return h(
        "button",
        {
          class: `exp-widget-card grad-${entry.gradient} ${installed && enabled ? "installed" : ""}`.trim(),
          attrs: { type: "button", title: entry.name[lang] },
          on: {
            click: () => {
              if (installed && enabled) {
                this.report(
                  this.bi("Виджет уже на рабочем столе", "Widget is already on the desktop"),
                );
                return;
              }
              if (installed && !enabled) setCatalogWidgetEnabled(store, entry, true);
              else installCatalogWidget(store, entry);
              this.report(
                this.bi(
                  `Виджет «${entry.name.ru}» добавлен`,
                  `Widget “${entry.name.en}” added`,
                ),
              );
              this.redrawExpansions();
            },
          },
        },
        art,
        installed && enabled
          ? h("span", { class: "exp-widget-check" }, icon("check", 12))
          : null,
      );
    };
    const widgetLabel = (entry: WidgetCatalogEntry | undefined, iconName: string): HTMLElement =>
      h(
        "span",
        { class: "exp-widget-label" },
        icon(iconName, 12),
        h("span", { text: entry?.name[lang] ?? "" }),
      );
    const findWidget = (id: string): WidgetCatalogEntry | undefined =>
      WIDGET_CATALOG.find((entry) => entry.id === id);

    const clockEntry = findWidget("catalog-clock");
    const weatherEntry = findWidget("catalog-weather");
    const systemEntry = findWidget("catalog-system");
    const calendarEntry = findWidget("catalog-calendar");
    const musicEntry = findWidget("catalog-music");

    const clockArt = h(
      "div",
      { class: "exp-widget-art" },
      widgetLabel(clockEntry, "clock"),
      h("b", { class: "exp-widget-clock", text: "14:32" }),
      h("small", { class: "exp-widget-sub", text: this.bi("Чт · 17 дек", "Thu · Dec 17") }),
    );
    const weatherArt = h(
      "div",
      { class: "exp-widget-art" },
      widgetLabel(weatherEntry, "sun"),
      h(
        "div",
        { class: "exp-widget-weather" },
        h("b", { class: "exp-widget-temp", text: "21°" }),
        h("div", { class: "exp-widget-weather-copy" },
          h("span", { text: this.bi("Ясно", "Clear") }),
          h("small", { text: this.bi("Москва", "Moscow") }),
        ),
      ),
    );
    const barRow = (label: string, value: number): HTMLElement =>
      h(
        "div",
        { class: "exp-bar-row" },
        h("span", { text: label }),
        h(
          "div",
          { class: "exp-bar-track" },
          h("i", { style: { width: `${value}%` } }),
        ),
        h("b", { text: `${value}%` }),
      );
    const systemArt = h(
      "div",
      { class: "exp-widget-art" },
      widgetLabel(systemEntry, "monitor"),
      barRow("CPU", 34),
      barRow("RAM", 62),
      barRow(this.bi("Диск", "Disk"), 48),
    );
    const calendarDots = h("div", { class: "exp-cal-dots" });
    for (let index = 0; index < 21; index += 1) {
      calendarDots.append(
        h("span", {
          class: `exp-cal-dot ${[1, 2, 6, 9, 10, 15, 18].includes(index) ? "on" : ""}`.trim(),
        }),
      );
    }
    const calendarArt = h(
      "div",
      { class: "exp-widget-art" },
      widgetLabel(calendarEntry, "calendar"),
      h("b", { class: "exp-widget-month", text: "Dec 2026" }),
      calendarDots,
    );
    const musicArt = h(
      "div",
      { class: "exp-widget-art" },
      widgetLabel(musicEntry, "volume"),
      h(
        "div",
        { class: "exp-widget-music" },
        h("span", { class: "exp-album-art", attrs: { "aria-hidden": "true" } }),
        h(
          "div",
          { class: "exp-widget-music-copy" },
          h("b", { text: "Afterglow" }),
          h("small", { text: "Now Playing" }),
        ),
        h(
          "span",
          { class: "exp-eq", attrs: { "aria-hidden": "true" } },
          h("i", {}),
          h("i", {}),
          h("i", {}),
          h("i", {}),
        ),
      ),
    );
    const createTile = h(
      "button",
      {
        class: "exp-widget-card exp-widget-create",
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            window.dispatchEvent(
              new CustomEvent("infinityos:open-catalog", {
                detail: { section: "widgets" },
              }),
            );
          },
        },
      },
      h("span", { class: "exp-widget-create-icon" }, icon("plus", 16)),
      h("b", { text: this.t("expansions.createWidget") }),
      h("small", { text: this.t("expansions.createWidgetHint") }),
    );
    const galleryCards = [
      miniCard(clockEntry, clockArt),
      miniCard(weatherEntry, weatherArt),
      miniCard(systemEntry, systemArt),
      miniCard(calendarEntry, calendarArt),
      miniCard(musicEntry, musicArt),
      createTile,
    ].filter((card): card is HTMLElement => card !== null);
    const rightPanel = h(
      "section",
      { class: "exp-panel exp-gallery-panel" },
      h(
        "div",
        { class: "exp-panel-head" },
        h("h2", { text: this.t("expansions.widgetGallery") }),
        h("span", {
          class: "exp-panel-badge",
          text: `${WIDGET_CATALOG.length} ${this.t("expansions.available")}`,
        }),
      ),
      h("div", { class: "exp-widget-grid" }, ...galleryCards),
      h(
        "p",
        { class: "exp-gallery-note" },
        icon("info", 12),
        h("span", { text: this.t("expansions.galleryNote") }),
      ),
    );

    replace(
      body,
      h("div", { class: "exp-page" }, banner, h("div", { class: "exp-columns" }, leftPanel, rightPanel)),
    );
    this.updateExpansionsNavBadge();
  }

  private async refreshCurrent(): Promise<void> {
    if (this.element === null || this.body === null) return;
    await this.load(this.body);
  }
}

