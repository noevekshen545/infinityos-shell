import type { AppCatalog, AppRecord } from "./apps";
import { copyText } from "./clipboard";
import {
  DEFAULT_SETTINGS,
  DEFAULT_SHORTCUTS,
  EXTENSION_PERMISSIONS,
  MANUAL_UI_KEYS,
  TITLEBAR_ACTIONS,
  WIDGET_TYPES,
  clamp,
  isSafeShortcut,
  resultOr,
  type AppRule,
  type DomicileLike,
  type CompanionMacro,
  type CompanionMacroAction,
  type ExtensionDef,
  type ExtensionPermission,
  type ExtraDesignLayer,
  type Settings,
  type SettingsStore,
  type ShortcutMap,
  type TitlebarButton,
  type TitlebarButtonAction,
  type WidgetInstance,
  type WidgetType,
  type WindowAction,
  type GradientOptions,
  type GradientStyle,
  type GradientSurface,
  type LockDesignId,
  SOUND_EVENTS,
  SOUND_PRESETS,
  type SoundEvent,
  type SoundPreset,
} from "./core";
import {
  LOCK_DESIGN_META,
  lockDesignById,
  lockDesignModified,
} from "./lock-designs";
import {
  CONSTRUCTOR_THEMES_KEY,
  deleteConstructorTheme,
  readConstructorThemes,
  type SavedConstructorTheme,
} from "./constructor-themes";
import { companionEmbedUrl } from "./companion-protocol";
import { h, icon, replace, shellIcon } from "./dom";
import {
  MANUAL_SHELL_DESIGNS,
  SHELL_DESIGNS_META,
  THEME_ADAPTIVE_DESIGNS,
  applyShellDesign,
  designThemeMode,
  type ShellDesign,
} from "./design-packs";
import { WallpaperFilePicker, loadWallpaperLibrary, urlForPath } from "./wallpaper-picker";
import { ShellBackups, type BackupEntry } from "./backups";
import { ShellApi } from "./shell-api";
import { ShellSounds } from "./sounds";
import { normalizeChord, physicalKeyFromCode } from "./keyboard-chords";
import { validateCustomAnimation } from "./animation-script";
import {
  createCustomShader,
  deleteCustomShader,
  loadCustomShaders,
  notifyCustomShadersChanged,
  saveCustomShaders,
  type CustomShader,
  type CustomShaderMesh,
} from "./custom-shaders";
import type { I18n } from "./i18n";
import { ModalHost } from "./modal";
import {
  WIDGET_CATEGORIES,
  WIDGET_PRESETS,
  createWidget,
  normaliseWidgetCode,
  readWidgetCode,
  readWidgetCodeMap,
  removeWidgetCode,
  widgetIconName,
  widgetLabelKey,
  writeWidgetCode,
  writeWidgetCodeMap,
  type CustomWidgetCode,
  type WidgetCategoryId,
  type WidgetPreset,
} from "./widgets";
import { applyInspectorStyles, readInspectorState, writeInspectorState } from "./inspector";
import {
  deleteDesignPart,
  readDesignParts,
  removeDesignPartRules,
} from "./design-parts";
import {
  RepositoryBrowser,
  extensionFromRepository,
  extensionHasRepositoryOrigin,
  widgetFromRepository,
  widgetHasRepositoryOrigin,
} from "./repositories";
import "./sidebars.css";

const GRADIENT_PALETTES: readonly { id: string; colors: readonly [string, string] }[] = [
  { id: "aurora", colors: ["#5ee7df", "#7aa2ff"] },
  { id: "sunset", colors: ["#ff7e5f", "#feb47b"] },
  { id: "ocean", colors: ["#2193b0", "#6dd5ed"] },
  { id: "forest", colors: ["#11998e", "#38ef7d"] },
  { id: "candy", colors: ["#ff7ab6", "#7aa2ff"] },
  { id: "fire", colors: ["#f12711", "#f5af19"] },
  { id: "violet", colors: ["#b58cff", "#6a5cff"] },
  { id: "graphite", colors: ["#2b3245", "#11151f"] },
];

type AppearanceTheme = { id: string; name: string };

const FALLBACK_ICON_THEMES: readonly AppearanceTheme[] = [
  { id: "Adwaita", name: "Adwaita" },
  { id: "InfinityOS", name: "InfinityOS" },
  { id: "hicolor", name: "hicolor" },
];

const FALLBACK_CURSOR_THEMES: readonly AppearanceTheme[] = [
  { id: "InfinityOS", name: "InfinityOS" },
  { id: "InfinityOS-Light", name: "InfinityOS Light" },
  { id: "InfinityOS-Neon", name: "InfinityOS Neon" },
  { id: "InfinityOS-Mint", name: "InfinityOS Mint" },
  { id: "InfinityOS-Rose", name: "InfinityOS Rose" },
  { id: "InfinityOS-Gold", name: "InfinityOS Gold" },
  { id: "InfinityOS-Ocean", name: "InfinityOS Ocean" },
  { id: "InfinityOS-Mono", name: "InfinityOS Mono" },
  { id: "InfinityOS-Pixel", name: "InfinityOS Pixel" },
  { id: "InfinityOS-Shadow", name: "InfinityOS Shadow" },
  { id: "InfinityOS-Ice", name: "InfinityOS Ice" },
  { id: "InfinityOS-Crimson", name: "InfinityOS Crimson" },
  { id: "Adwaita", name: "Adwaita" },
];

/** LUMEN species ids, in the same order as companions.html. */
const COMPANION_SPECIES: readonly { id: string; name: string }[] = [
  { id: "plasma", name: "Плазма" },
  { id: "ion", name: "Ион" },
  { id: "aurora", name: "Аврора" },
  { id: "reactor", name: "Реактор" },
  { id: "nebula", name: "Небула" },
  { id: "prism", name: "Призма" },
  { id: "phoenix", name: "Феникс" },
  { id: "medusa", name: "Медуза" },
  { id: "pulsar", name: "Пульсар" },
  { id: "helix", name: "Геликс" },
  { id: "vortex", name: "Вихрь" },
  { id: "lotus", name: "Лотос" },
  { id: "crystal", name: "Кристалл" },
  { id: "comet", name: "Комета" },
  { id: "shadow", name: "Тень" },
  { id: "cyber", name: "Кибер" },
  { id: "dragon", name: "Дракон" },
  { id: "echo", name: "Эхо" },
  { id: "coral", name: "Коралл" },
  { id: "frost", name: "Мороз" },
  { id: "mycelium", name: "Гриб" },
  { id: "firefly", name: "Светляк" },
  { id: "whale", name: "Кит" },
  { id: "cat", name: "Кот" },
  { id: "hummingbird", name: "Колибри" },
  { id: "clockwork", name: "Шестерёнка" },
  { id: "cactus", name: "Кактус" },
  { id: "moon", name: "Луна" },
  { id: "octopus", name: "Осьминог" },
  { id: "volcano", name: "Вулкан" },
  { id: "moth", name: "Мотылёк" },
  { id: "fox", name: "Лис" },
  { id: "infinity", name: "Бесконечность" },
];

const FALLBACK_FONT_FAMILIES: readonly string[] = [
  "Inter, Noto Sans, DejaVu Sans, system-ui, sans-serif",
  "Noto Sans, sans-serif",
  "Noto Serif, serif",
  "DejaVu Sans, sans-serif",
  "DejaVu Serif, serif",
  "DejaVu Sans Mono, monospace",
  "Liberation Sans, sans-serif",
  "Liberation Serif, serif",
  "Liberation Mono, monospace",
  "system-ui, sans-serif",
];

const TITLEBAR_ICON_NAMES = [
  "pin",
  "maximize",
  "restore",
  "minus",
  "close",
  "grid",
  "layers",
  "monitor",
  "terminal",
  "settings",
  "refresh",
  "search",
  "file",
  "clipboard",
  "folder",
  "camera",
  "lock",
  "moon",
  "sun",
  "globe",
  "play",
  "pause",
  "mic",
  "bell",
  "eye",
  "home",
  "power",
] as const;

const TITLEBAR_ACTION_LABELS: Record<TitlebarButtonAction, { ru: string; en: string }> = {
  pin: { ru: "Закрепить поверх окон", en: "Always on top" },
  fullscreen: { ru: "Полный экран", en: "Fullscreen" },
  maximize: { ru: "Развернуть / восстановить", en: "Maximize / restore" },
  minimize: { ru: "Свернуть", en: "Minimize" },
  close: { ru: "Закрыть окно", en: "Close window" },
  "tile-left": { ru: "Прикрепить влево", en: "Snap left" },
  "tile-right": { ru: "Прикрепить вправо", en: "Snap right" },
  center: { ru: "Центрировать окно", en: "Center window" },
  "workspace-1": { ru: "На рабочий стол 1", en: "To workspace 1" },
  "workspace-2": { ru: "На рабочий стол 2", en: "To workspace 2" },
  "workspace-3": { ru: "На рабочий стол 3", en: "To workspace 3" },
  "workspace-4": { ru: "На рабочий стол 4", en: "To workspace 4" },
  custom: { ru: "Свой скрипт (JavaScript)", en: "Custom script (JavaScript)" },
};

const TITLEBAR_ACTION_ICONS: Record<TitlebarButtonAction, string> = {
  pin: "pin",
  fullscreen: "maximize",
  maximize: "maximize",
  minimize: "minus",
  close: "close",
  "tile-left": "grid",
  "tile-right": "grid",
  center: "restore",
  "workspace-1": "layers",
  "workspace-2": "layers",
  "workspace-3": "layers",
  "workspace-4": "layers",
  custom: "settings",
};

const GRADIENT_SURFACES: readonly {
  surface: GradientSurface;
  gradientKey: "panelGradient" | "dockGradient" | "windowGradient" | "launcherGradient" | "popoverGradient" | "borderGradient";
  colorKey: "panel" | "dock" | "window" | "launcher" | "popover" | "border";
  labelKey: string;
}[] = [
  { surface: "panel", gradientKey: "panelGradient", colorKey: "panel", labelKey: "custom.themePanelGradient" },
  { surface: "dock", gradientKey: "dockGradient", colorKey: "dock", labelKey: "custom.themeDockGradient" },
  { surface: "window", gradientKey: "windowGradient", colorKey: "window", labelKey: "custom.themeWindowGradient" },
  { surface: "launcher", gradientKey: "launcherGradient", colorKey: "launcher", labelKey: "custom.themeLauncherGradient" },
  { surface: "popover", gradientKey: "popoverGradient", colorKey: "popover", labelKey: "custom.themePopoverGradient" },
  { surface: "border", gradientKey: "borderGradient", colorKey: "border", labelKey: "custom.themeBorderGradient" },
];

type ExtensionMeta = {
  version: string;
  author: string;
  description: string;
  icon: string;
};

const EXTENSION_META_KEY = "infinityos.domicile.extension-meta.v1";

const emptyExtensionMeta = (): ExtensionMeta => ({
  version: "1.0.0",
  author: "",
  description: "",
  icon: "✦",
});

const readExtensionMeta = (): Record<string, ExtensionMeta> => {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(EXTENSION_META_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== "object") return {};
    const result: Record<string, ExtensionMeta> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (id.length === 0 || id.length > 80) continue;
      if (id === "__proto__" || id === "constructor" || id === "prototype") continue;
      const source = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
      result[id] = {
        version: typeof source.version === "string" ? source.version.slice(0, 40) : "1.0.0",
        author: typeof source.author === "string" ? source.author.slice(0, 120) : "",
        description:
          typeof source.description === "string" ? source.description.slice(0, 600) : "",
        icon: typeof source.icon === "string" ? source.icon.slice(0, 24) : "✦",
      };
    }
    return result;
  } catch {
    return {};
  }
};

const writeExtensionMeta = (meta: Record<string, ExtensionMeta>): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(EXTENSION_META_KEY, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
};

const EXTENSION_TEMPLATES: readonly {
  id: string;
  label: { ru: string; en: string };
  description: { ru: string; en: string };
  icon: string;
  css: string;
  html: string;
  js?: string;
  permissions?: ExtensionPermission[];
}[] = [
  {
    id: "accent-glow",
    label: { ru: "Акцентное свечение", en: "Accent glow" },
    description: { ru: "Мягкий ореол вокруг активного окна", en: "Soft halo around the focused window" },
    icon: "◈",
    css: ".window.focused{box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 45%,transparent),0 18px 60px color-mix(in srgb,var(--accent) 24%,transparent)!important}",
    html: "",
  },
  {
    id: "panel-line",
    label: { ru: "Линия панели", en: "Panel line" },
    description: { ru: "Тонкий градиентный акцент на панели", en: "A thin gradient accent on the panel" },
    icon: "▬",
    css: ".panel{border-bottom:1px solid color-mix(in srgb,var(--accent) 55%,var(--border))!important}.panel::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,var(--accent),transparent);opacity:.7}",
    html: "",
  },
  {
    id: "window-pill",
    label: { ru: "Пилюли в заголовке", en: "Titlebar pills" },
    description: { ru: "Более мягкие кнопки окна", en: "Softer window controls" },
    icon: "◍",
    css: ".window .titlebar button{width:14px;height:14px;border-radius:999px;background:color-mix(in srgb,var(--text) 22%,transparent)!important}.window .titlebar button:hover{background:var(--accent)!important}",
    html: "",
  },
  {
    id: "dock-lift",
    label: { ru: "Подъём дока", en: "Dock lift" },
    description: { ru: "Док чуть выше и с усиленным стеклом", en: "A subtle lift with stronger glass" },
    icon: "▰",
    css: ".dock{transform:translateY(-4px);box-shadow:0 18px 50px rgba(0,0,0,.34)!important;background:color-mix(in srgb,var(--glass-strong) 82%,var(--accent) 6%)!important}",
    html: "",
  },
  {
    id: "corner-mark",
    label: { ru: "Угловой знак", en: "Corner mark" },
    description: { ru: "HTML-подпись в углу рабочего стола", en: "An HTML signature in the desktop corner" },
    icon: "✦",
    css: ".ext-corner{position:fixed;right:16px;bottom:16px;z-index:40;padding:6px 10px;border-radius:999px;background:color-mix(in srgb,var(--glass-strong) 80%,transparent);border:1px solid var(--border);color:var(--text-dim);font:10px/1.4 var(--font);letter-spacing:.14em;text-transform:uppercase;opacity:.7;pointer-events:none}",
    html: '<div class="ext-corner">InfinityOS</div>',
  },
  {
    id: "live-clock",
    label: { ru: "Живые часы", en: "Live clock" },
    description: { ru: "Обновляют HTML расширения из sandbox", en: "Update extension HTML from the sandbox" },
    icon: "◷",
    css: ".ext-live-clock{position:fixed;right:18px;top:54px;z-index:40;padding:8px 12px;border-radius:12px;background:color-mix(in srgb,var(--glass-strong) 86%,transparent);border:1px solid var(--border);color:var(--text);font:600 14px/1.2 var(--font);font-variant-numeric:tabular-nums;pointer-events:none;letter-spacing:.04em}",
    html: '<div class="ext-live-clock" data-role="clock">--:--</div>',
    js: "const tick=()=>infinity.set('clock',new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'}));tick();setInterval(tick,1000);",
    permissions: [],
  },
  {
    id: "pomodoro",
    label: { ru: "Помодоро", en: "Pomodoro" },
    description: { ru: "Таймер 25/5 с уведомлениями", en: "25/5 timer with notifications" },
    icon: "◔",
    css: ".ext-pomodoro{position:fixed;left:18px;bottom:18px;z-index:40;display:flex;align-items:center;gap:9px;padding:8px 11px;border-radius:12px;background:color-mix(in srgb,var(--glass-strong) 88%,transparent);border:1px solid var(--border);color:var(--text);font:11px/1.2 var(--font);pointer-events:none}.ext-pomodoro b{font-size:16px;font-variant-numeric:tabular-nums;color:var(--accent)}.ext-pomodoro span{color:var(--text-faint);font-size:9px;text-transform:uppercase;letter-spacing:.12em}",
    html: '<div class="ext-pomodoro"><b data-role="timer">25:00</b><span data-role="mode">focus</span></div>',
    js: "let left=25*60;let focus=true;const draw=()=>{const m=String(Math.floor(left/60)).padStart(2,'0');const s=String(left%60).padStart(2,'0');infinity.set('timer',m+':'+s);infinity.set('mode',focus?'focus':'break')};const tick=()=>{left-=1;if(left<=0){focus=!focus;left=focus?25*60:5*60;infinity.notify(focus?'Focus session started':'Break time')}draw()};draw();setInterval(tick,1000);",
    permissions: [],
  },
  {
    id: "quick-actions",
    label: { ru: "Быстрые команды", en: "Quick commands" },
    description: { ru: "Кнопки запускают приложения через API", en: "Buttons launch apps through the API" },
    icon: "⌘",
    css: ".ext-quick{position:fixed;left:50%;bottom:78px;transform:translateX(-50%);z-index:40;display:flex;gap:5px;padding:5px;border-radius:999px;background:color-mix(in srgb,var(--glass-strong) 88%,transparent);border:1px solid var(--border);pointer-events:auto}.ext-quick button{height:24px;padding:0 9px;border-radius:999px;border:0;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--text);font:10px var(--font)}.ext-quick button:hover{background:color-mix(in srgb,var(--accent) 24%,transparent)}",
    html: '<div class="ext-quick"><button data-infinity-app="files">Files</button><button data-infinity-app="store">Store</button><button data-infinity-app="settings">Settings</button></div>',
    permissions: [],
  },
];

const gradientCss = (style: GradientStyle, angle: number, from: string, to: string): string => {
  if (style === "radial") {
    const positions = ["50% 0%", "100% 0%", "100% 50%", "100% 100%", "50% 100%", "0% 100%", "0% 50%", "0% 0%"];
    const position = positions[Math.round((((angle % 360) + 360) % 360) / 45) % 8];
    return `radial-gradient(circle at ${position}, ${from} 0%, ${to} 100%)`;
  }
  if (style === "conic") {
    return `conic-gradient(from ${angle}deg at 50% 50%, ${from}, ${to}, ${from})`;
  }
  return `linear-gradient(${angle}deg, ${from} 0%, ${to} 100%)`;
};

type SectionId =
  | "appearance"
  | "design"
  | "panel"
  | "control"
  | "popovers"
  | "desktop"
  | "dock"
  | "windows"
  | "animations"
  | "sounds"
  | "tiling"
  | "workspaces"
  | "launcher"
  | "notifications"
  | "osd"
  | "clock"
  | "lock"
  | "apps"
  | "rules"
  | "shortcuts"
  | "widgets"
  | "companion"
  | "extensions"
  | "inspector"
  | "code"
  | "backups"
  | "advanced"
  | "about";

type Choice = readonly [value: string, labelKey: string];

type Definition = {
  key: keyof Settings;
  section: SectionId;
  labelKey: string;
  kind: "toggle" | "range" | "select" | "color";
  min?: number;
  max?: number;
  step?: number;
  /** Display value = stored value * factor; on input divides. */
  factor?: number;
  unit?: "px" | "%" | "s" | "ms";
  options?: readonly Choice[];
};

const SECTIONS: readonly { id: SectionId; icon: string }[] = [
  { id: "appearance", icon: "sun" },
  { id: "design", icon: "layers" },
  { id: "panel", icon: "layers" },
  { id: "control", icon: "monitor" },
  { id: "popovers", icon: "layers" },
  { id: "desktop", icon: "monitor" },
  { id: "dock", icon: "apps" },
  { id: "windows", icon: "maximize" },
  { id: "animations", icon: "pointer" },
  { id: "sounds", icon: "volume" },
  { id: "tiling", icon: "grid" },
  { id: "workspaces", icon: "layers" },
  { id: "launcher", icon: "search" },
  { id: "notifications", icon: "bell" },
  { id: "osd", icon: "monitor" },
  { id: "clock", icon: "clock" },
  { id: "lock", icon: "lock" },
  { id: "apps", icon: "folder" },
  { id: "rules", icon: "pointer" },
  { id: "shortcuts", icon: "keyboard" },
  { id: "widgets", icon: "grid" },
  { id: "companion", icon: "apps" },
  { id: "extensions", icon: "layers" },
  { id: "inspector", icon: "pointer" },
  { id: "code", icon: "terminal" },
  { id: "backups", icon: "restart" },
  { id: "advanced", icon: "settings" },
  { id: "about", icon: "info" },
];

const sectionKey = (section: SectionId): string => `custom.tab.${section}`;

/**
 * Settings that a ready-made shell design supplies itself. Once one of those
 * designs is active, the classic-shell controls would either do nothing or
 * fight the pack, so the UI locks them and explains why.
 *
 * `MANUAL_UI_KEYS` is the authoritative list of geometry overrides that the
 * manual UI layer may otherwise force over a pack; lock the same controls so
 * the two surfaces cannot disagree about what a design owns.
 */
const DESIGN_FIXED_KEYS: ReadonlySet<keyof Settings> = new Set<keyof Settings>([
  ...MANUAL_UI_KEYS,
  "themeMode",
  "accent",
  "autoThemeFromWallpaper",
  "wallpaperDim",
  "wallpaperAnimated",
  "panelShadow",
  "panelClockCentered",
  "windowShadow",
  "titlebarStyle",
  "windowButtons",
  "windowButtonSide",
  "launcherLayout",
  "launcherStyle",
]);

/** Panel shape/material keys follow the panel component design, not the shell. */
const PANEL_MATERIAL_KEYS: ReadonlySet<keyof Settings> = new Set<keyof Settings>([
  "panelPosition",
  "panelHeight",
  "panelSideWidth",
  "panelOpacity",
  "panelBlur",
  "panelRadius",
  "panelLiquidGlass",
  "panelSaturation",
  "panelBorder",
  "panelShadowStrength",
  "panelShadow",
  "panelClockCentered",
]);

const DESIGN_LOCKED_SECTIONS: ReadonlySet<SectionId> = new Set<SectionId>([
  "appearance",
  "panel",
  "dock",
  "windows",
  "launcher",
]);

/** Paint the live desktop immediately; the settings store also notifies the shell. */
const applyShellDesignOnShell = (
  element: HTMLElement | null,
  id: Settings["shellDesign"],
): void => {
  const root =
    element?.closest<HTMLElement>(".desktop") ??
    (typeof document === "undefined" ? null : document.documentElement);
  if (root !== null) applyShellDesign(root, id);
};

const DEFINITIONS: readonly Definition[] = [
  // Appearance
  {
    key: "themeMode",
    section: "appearance",
    labelKey: "custom.themeMode",
    kind: "select",
    options: [
      ["auto", "custom.themeAuto"],
      ["light", "custom.themeLight"],
      ["dark", "custom.themeDark"],
      ["custom", "custom.themeCustom"],
    ],
  },
  { key: "accent", section: "appearance", labelKey: "custom.accent", kind: "color" },
  {
    key: "wallpaper",
    section: "appearance",
    labelKey: "custom.wallpaper",
    kind: "select",
    options: [
      ["start", "Infinity Start"],
      ["aurora", "Aurora"],
      ["midnight", "Midnight"],
      ["graphite", "Graphite"],
      ["ocean", "Ocean"],
    ],
  },
  {
    key: "wallpaperFit",
    section: "appearance",
    labelKey: "custom.wallpaperFit",
    kind: "select",
    options: [
      ["cover", "custom.wallpaperFitCover"],
      ["contain", "custom.wallpaperFitContain"],
      ["stretch", "custom.wallpaperFitStretch"],
      ["center", "custom.wallpaperFitCenter"],
      ["tile", "custom.wallpaperFitTile"],
    ],
  },
  {
    key: "autoThemeFromWallpaper",
    section: "appearance",
    labelKey: "custom.autoThemeFromWallpaper",
    kind: "toggle",
  },
  {
    key: "wallpaperDim",
    section: "appearance",
    labelKey: "custom.wallpaperDim",
    kind: "range",
    min: 0,
    max: 80,
    unit: "%",
  },
  {
    key: "wallpaperAnimated",
    section: "appearance",
    labelKey: "custom.wallpaperAnimated",
    kind: "toggle",
  },
  {
    key: "wallpaperPauseOnBattery",
    section: "appearance",
    labelKey: "custom.wallpaperPauseOnBattery",
    kind: "toggle",
  },
  {
    key: "wallpaperHtmlScripts",
    section: "appearance",
    labelKey: "custom.wallpaperHtmlScripts",
    kind: "toggle",
  },
  { key: "animations", section: "appearance", labelKey: "custom.animations", kind: "toggle" },
  {
    key: "inputFocusRing",
    section: "appearance",
    labelKey: "custom.inputFocusRing",
    kind: "toggle",
  },
  {
    key: "reducedMotion",
    section: "appearance",
    labelKey: "custom.reducedMotion",
    kind: "toggle",
  },

  // Panel
  {
    key: "panelPosition",
    section: "panel",
    labelKey: "custom.panelPosition",
    kind: "select",
    options: [
      ["top", "custom.top"],
      ["bottom", "custom.bottom"],
      ["left", "custom.left"],
      ["right", "custom.right"],
    ],
  },
  {
    key: "panelHeight",
    section: "panel",
    labelKey: "custom.panelHeight",
    kind: "range",
    min: 36,
    max: 96,
    unit: "px",
  },
  {
    key: "panelSideWidth",
    section: "panel",
    labelKey: "custom.panelSideWidth",
    kind: "range",
    min: 48,
    max: 320,
    unit: "px",
  },
  {
    key: "panelOpacity",
    section: "panel",
    labelKey: "custom.panelOpacity",
    kind: "range",
    min: 0,
    max: 100,
    unit: "%",
    factor: 100,
  },
  {
    key: "panelBlur",
    section: "panel",
    labelKey: "custom.panelBlur",
    kind: "range",
    min: 0,
    max: 80,
    unit: "px",
  },
  {
    key: "panelSaturation",
    section: "panel",
    labelKey: "custom.panelSaturation",
    kind: "range",
    min: 100,
    max: 200,
    unit: "%",
    factor: 100,
  },
  {
    key: "panelLiquidGlass",
    section: "panel",
    labelKey: "custom.panelLiquidGlass",
    kind: "toggle",
  },
  {
    key: "panelBorder",
    section: "panel",
    labelKey: "custom.panelBorder",
    kind: "toggle",
  },
  {
    key: "panelRadius",
    section: "panel",
    labelKey: "custom.panelRadius",
    kind: "range",
    min: 0,
    max: 40,
    unit: "px",
  },
  { key: "panelShadow", section: "panel", labelKey: "custom.panelShadow", kind: "toggle" },
  {
    key: "panelShadowStrength",
    section: "panel",
    labelKey: "custom.panelShadowStrength",
    kind: "range",
    min: 0,
    max: 100,
    unit: "%",
  },
  { key: "panelShowBrand", section: "panel", labelKey: "custom.showBrand", kind: "toggle" },
  {
    key: "panelShowWorkspaces",
    section: "panel",
    labelKey: "custom.showWorkspaces",
    kind: "toggle",
  },
  {
    key: "panelShowActiveTitle",
    section: "panel",
    labelKey: "custom.showActiveTitle",
    kind: "toggle",
  },
  { key: "panelShowMacMenus", section: "panel", labelKey: "custom.showMacMenus", kind: "toggle" },
  { key: "panelShowClock", section: "panel", labelKey: "custom.showClock", kind: "toggle" },
  { key: "panelShowTray", section: "panel", labelKey: "custom.showTray", kind: "toggle" },
  { key: "panelShowNetwork", section: "panel", labelKey: "custom.showNetwork", kind: "toggle" },
  { key: "panelShowVolume", section: "panel", labelKey: "custom.showVolume", kind: "toggle" },
  { key: "panelShowBattery", section: "panel", labelKey: "custom.showBattery", kind: "toggle" },
  {
    key: "showLayoutIndicator",
    section: "panel",
    labelKey: "custom.showLayoutIndicator",
    kind: "toggle",
  },
  {
    key: "panelShowNotifications",
    section: "panel",
    labelKey: "custom.showNotifications",
    kind: "toggle",
  },
  { key: "panelShowOverview", section: "panel", labelKey: "custom.showOverview", kind: "toggle" },
  { key: "panelShowControl", section: "panel", labelKey: "custom.showControl", kind: "toggle" },
  { key: "panelShowPower", section: "panel", labelKey: "custom.showPower", kind: "toggle" },
  {
    key: "panelClockCentered",
    section: "panel",
    labelKey: "custom.clockCentered",
    kind: "toggle",
  },
  {
    key: "win11MenuLeft",
    section: "panel",
    labelKey: "custom.win11MenuLeft",
    kind: "toggle",
  },
  {
    key: "panelHoverPopovers",
    section: "panel",
    labelKey: "custom.panelHoverPopovers",
    kind: "toggle",
  },
  {
    key: "panelAutoHide",
    section: "panel",
    labelKey: "custom.panelAutoHide",
    kind: "toggle",
  },
  {
    key: "panelSmartHide",
    section: "panel",
    labelKey: "custom.panelSmartHide",
    kind: "toggle",
  },
  {
    key: "panelPopoverMerge",
    section: "panel",
    labelKey: "custom.panelPopoverMerge",
    kind: "toggle",
  },

  // Desktop
  {
    key: "desktopAllowModify",
    section: "desktop",
    labelKey: "custom.desktopAllow",
    kind: "toggle",
  },
  {
    key: "desktopIconSize",
    section: "desktop",
    labelKey: "custom.desktopIconSize",
    kind: "range",
    min: 40,
    max: 96,
    unit: "px",
  },
  {
    key: "desktopSort",
    section: "desktop",
    labelKey: "custom.desktopSort",
    kind: "select",
    options: [
      ["name", "custom.sortName"],
      ["size", "custom.sortSize"],
      ["type", "custom.sortType"],
      ["date", "custom.sortDate"],
      ["none", "custom.sortNone"],
    ],
  },

  // Dock
  {
    key: "dock",
    section: "dock",
    labelKey: "custom.dockPosition",
    kind: "select",
    options: [
      ["bottom", "custom.bottom"],
      ["left", "custom.left"],
      ["off", "custom.buttonsNone"],
    ],
  },
  {
    key: "dockScope",
    section: "dock",
    labelKey: "custom.dockScope",
    kind: "select",
    options: [
      ["primary", "custom.dockPrimary"],
      ["active", "custom.dockActive"],
      ["all", "custom.dockAll"],
    ],
  },
  {
    key: "dockSize",
    section: "dock",
    labelKey: "custom.dockSize",
    kind: "range",
    min: 36,
    max: 96,
    unit: "px",
  },
  {
    key: "dockOffset",
    section: "dock",
    labelKey: "custom.dockOffset",
    kind: "range",
    min: 0,
    max: 160,
    unit: "px",
  },
  {
    key: "dockOpacity",
    section: "dock",
    labelKey: "custom.dockOpacity",
    kind: "range",
    min: 10,
    max: 100,
    unit: "%",
    factor: 100,
  },
  {
    key: "dockRadius",
    section: "dock",
    labelKey: "custom.dockRadius",
    kind: "range",
    min: 0,
    max: 40,
    unit: "px",
  },
  { key: "dockAutoHide", section: "dock", labelKey: "custom.dockAutoHide", kind: "toggle" },
  {
    key: "dockSmartHide",
    section: "dock",
    labelKey: "custom.dockSmartHide",
    kind: "toggle",
  },
  { key: "dockMagnify", section: "dock", labelKey: "custom.dockMagnify", kind: "toggle" },
  {
    key: "dockShowRunning",
    section: "dock",
    labelKey: "custom.dockShowRunning",
    kind: "toggle",
  },
  {
    key: "dockShowLauncher",
    section: "dock",
    labelKey: "custom.dockShowLauncher",
    kind: "toggle",
  },
  { key: "dockSeparator", section: "dock", labelKey: "custom.dockSeparator", kind: "toggle" },
  { key: "dockEqualizer", section: "dock", labelKey: "custom.dockEqualizer", kind: "toggle" },
  {
    key: "dockEqualizerBars",
    section: "dock",
    labelKey: "custom.dockEqualizerBars",
    kind: "range",
    min: 8,
    max: 64,
    step: 1,
  },
  {
    key: "dockEqualizerHeight",
    section: "dock",
    labelKey: "custom.dockEqualizerHeight",
    kind: "range",
    min: 4,
    max: 32,
    unit: "px",
  },
  {
    key: "dockEqualizerOpacity",
    section: "dock",
    labelKey: "custom.dockEqualizerOpacity",
    kind: "range",
    min: 10,
    max: 100,
    unit: "%",
    factor: 100,
  },

  // Windows
  { key: "gaps", section: "windows", labelKey: "custom.gaps", kind: "range", min: 0, max: 64, unit: "px" },
  {
    key: "windowRadius",
    section: "windows",
    labelKey: "custom.windowRadius",
    kind: "range",
    min: 0,
    max: 32,
    unit: "px",
  },
  {
    key: "windowOpacity",
    section: "windows",
    labelKey: "custom.windowOpacity",
    kind: "range",
    min: 50,
    max: 100,
    unit: "%",
    factor: 100,
  },
  {
    key: "windowBlur",
    section: "windows",
    labelKey: "custom.windowBlur",
    kind: "range",
    min: 0,
    max: 50,
    unit: "px",
  },
  {
    key: "windowBorderWidth",
    section: "windows",
    labelKey: "custom.windowBorder",
    kind: "range",
    min: 0,
    max: 4,
    unit: "px",
  },
  {
    key: "inactiveDim",
    section: "windows",
    labelKey: "custom.inactiveDim",
    kind: "range",
    min: 0,
    max: 70,
    unit: "%",
  },
  {
    key: "inactiveBlur",
    section: "windows",
    labelKey: "custom.inactiveBlur",
    kind: "range",
    min: 0,
    max: 8,
    unit: "px",
  },
  {
    key: "inactiveDesaturate",
    section: "windows",
    labelKey: "custom.inactiveDesaturate",
    kind: "range",
    min: 0,
    max: 100,
    unit: "%",
  },
  { key: "windowShadow", section: "windows", labelKey: "custom.windowShadow", kind: "toggle" },
  {
    key: "windowsOverBars",
    section: "windows",
    labelKey: "custom.windowsOverBars",
    kind: "toggle",
  },
  {
    key: "titlebarHeight",
    section: "windows",
    labelKey: "custom.titlebarHeight",
    kind: "range",
    min: 28,
    max: 56,
    unit: "px",
  },
  {
    key: "titlebarStyle",
    section: "windows",
    labelKey: "custom.titlebarStyle",
    kind: "select",
    options: [
      ["glass", "custom.titlebarGlass"],
      ["solid", "custom.titlebarSolid"],
      ["minimal", "custom.titlebarMinimal"],
    ],
  },
  {
    key: "windowButtons",
    section: "windows",
    labelKey: "custom.windowButtons",
    kind: "select",
    options: [
      ["all", "custom.buttonsAll"],
      ["close", "custom.buttonsClose"],
      ["none", "custom.buttonsNone"],
    ],
  },
  {
    key: "windowButtonSide",
    section: "windows",
    labelKey: "custom.buttonSide",
    kind: "select",
    options: [
      ["right", "custom.right"],
      ["left", "custom.left"],
    ],
  },
  {
    key: "macosWindowButtonSide",
    section: "windows",
    labelKey: "custom.macosButtonSide",
    kind: "select",
    options: [
      ["left", "custom.left"],
      ["right", "custom.right"],
    ],
  },
  {
    key: "macosStandardWindowButtons",
    section: "windows",
    labelKey: "custom.macosStandardButtons",
    kind: "toggle",
  },
  { key: "snapEnabled", section: "windows", labelKey: "custom.snapEnabled", kind: "toggle" },
  {
    key: "snapThreshold",
    section: "windows",
    labelKey: "custom.snapThreshold",
    kind: "range",
    min: 4,
    max: 48,
    unit: "px",
  },
  {
    key: "focusFollowsMouse",
    section: "windows",
    labelKey: "custom.focusFollowsMouse",
    kind: "toggle",
  },
  {
    key: "doubleClickMaximize",
    section: "windows",
    labelKey: "custom.doubleClickMaximize",
    kind: "toggle",
  },
  {
    key: "activeBorder",
    section: "windows",
    labelKey: "custom.activeBorder",
    kind: "range",
    min: 0,
    max: 4,
    unit: "px",
  },

  // Tiling
  { key: "tilingMode", section: "tiling", labelKey: "custom.tilingMode", kind: "toggle" },
  {
    key: "tilingLayout",
    section: "tiling",
    labelKey: "custom.tilingLayout",
    kind: "select",
    options: [
      ["dwindle", "custom.tilingDwindle"],
      ["master", "custom.tilingMaster"],
      ["columns", "custom.tilingColumns"],
      ["grid", "custom.tilingGrid"],
      ["scroll", "custom.tilingScroll"],
    ],
  },
  {
    key: "tilingRatio",
    section: "tiling",
    labelKey: "custom.tilingRatio",
    kind: "range",
    min: 30,
    max: 80,
    unit: "%",
    factor: 100,
  },
  {
    key: "tilingScrollWidth",
    section: "tiling",
    labelKey: "custom.tilingScrollWidth",
    kind: "range",
    min: 25,
    max: 80,
    unit: "%",
    factor: 100,
  },

  // Workspaces
  {
    key: "workspaceButtonMode",
    section: "workspaces",
    labelKey: "custom.workspaceButtonMode",
    kind: "select",
    options: [
      ["overview", "custom.workspaceOverview"],
      ["numbers", "custom.workspaceNumbers"],
    ],
  },
  {
    key: "workspaces",
    section: "workspaces",
    labelKey: "custom.workspaces",
    kind: "range",
    min: 1,
    max: 9,
  },
  {
    key: "overviewStyle",
    section: "workspaces",
    labelKey: "custom.overviewStyle",
    kind: "select",
    options: [
      ["grid", "custom.overviewGrid"],
      ["stack", "custom.overviewStack"],
    ],
  },
  {
    key: "overviewColumns",
    section: "workspaces",
    labelKey: "custom.overviewColumns",
    kind: "range",
    min: 1,
    max: 5,
  },

  // Launcher
  {
    key: "launcherLayout",
    section: "launcher",
    labelKey: "custom.launcherLayout",
    kind: "select",
    options: [
      ["modern", "custom.launcherModern"],
      ["classic", "custom.launcherClassic"],
      ["grid", "custom.launcherGrid"],
      ["sidebar", "custom.launcherSidebar"],
      ["spotlight", "custom.launcherSpotlight"],
    ],
  },
  {
    key: "launcherStyle",
    section: "launcher",
    labelKey: "custom.launcherStyle",
    kind: "select",
    options: [
      ["full", "custom.launcherFull"],
      ["compact", "custom.launcherCompact"],
    ],
  },
  {
    key: "launcherWidth",
    section: "launcher",
    labelKey: "custom.launcherWidth",
    kind: "range",
    min: 560,
    max: 1400,
    unit: "px",
  },
  {
    key: "launcherColumns",
    section: "launcher",
    labelKey: "custom.launcherColumns",
    kind: "range",
    min: 2,
    max: 8,
  },
  {
    key: "launcherIconSize",
    section: "launcher",
    labelKey: "custom.launcherIconSize",
    kind: "range",
    min: 32,
    max: 72,
    unit: "px",
  },
  {
    key: "launcherOpacity",
    section: "launcher",
    labelKey: "custom.launcherOpacity",
    kind: "range",
    min: 30,
    max: 100,
    unit: "%",
    factor: 100,
  },
  {
    key: "launcherBlur",
    section: "launcher",
    labelKey: "custom.launcherBlur",
    kind: "range",
    min: 0,
    max: 60,
    unit: "px",
  },
  {
    key: "launcherShowComments",
    section: "launcher",
    labelKey: "custom.launcherShowComments",
    kind: "toggle",
  },
  {
    key: "launcherShowPinned",
    section: "launcher",
    labelKey: "custom.launcherShowPinned",
    kind: "toggle",
  },
  {
    key: "launcherShowRecent",
    section: "launcher",
    labelKey: "custom.launcherShowRecent",
    kind: "toggle",
  },
  {
    key: "launcherShowSystemApps",
    section: "launcher",
    labelKey: "custom.launcherShowSystemApps",
    kind: "toggle",
  },
  // Notifications
  {
    key: "notificationEnabled",
    section: "notifications",
    labelKey: "custom.notificationEnabled",
    kind: "toggle",
  },
  {
    key: "notificationTimeout",
    section: "notifications",
    labelKey: "custom.notificationTimeout",
    kind: "range",
    min: 2,
    max: 30,
    unit: "s",
  },
  {
    key: "notificationPosition",
    section: "notifications",
    labelKey: "custom.notificationPosition",
    kind: "select",
    options: [
      ["top-right", "custom.topRight"],
      ["top-left", "custom.topLeft"],
      ["bottom-right", "custom.bottomRight"],
      ["bottom-left", "custom.bottomLeft"],
    ],
  },
  {
    key: "notificationMax",
    section: "notifications",
    labelKey: "custom.notificationMax",
    kind: "range",
    min: 1,
    max: 8,
  },
  {
    key: "notificationShowBody",
    section: "notifications",
    labelKey: "custom.notificationShowBody",
    kind: "toggle",
  },
  {
    key: "notificationDoNotDisturb",
    section: "notifications",
    labelKey: "custom.notificationDnd",
    kind: "toggle",
  },

  // OSD
  { key: "osdEnabled", section: "osd", labelKey: "custom.osdEnabled", kind: "toggle" },
  {
    key: "osdPosition",
    section: "osd",
    labelKey: "custom.osdPosition",
    kind: "select",
    options: [
      ["center", "custom.center"],
      ["bottom", "custom.bottom"],
      ["top", "custom.top"],
    ],
  },
  {
    key: "osdTimeout",
    section: "osd",
    labelKey: "custom.osdTimeout",
    kind: "range",
    min: 600,
    max: 6000,
    step: 100,
    unit: "ms",
  },
  {
    key: "osdStyle",
    section: "osd",
    labelKey: "custom.osdStyle",
    kind: "select",
    options: [
      ["bar", "custom.osdBar"],
      ["ring", "custom.osdRing"],
    ],
  },

  // Clock
  { key: "clockSeconds", section: "clock", labelKey: "custom.clockSeconds", kind: "toggle" },
  {
    key: "clockFormat",
    section: "clock",
    labelKey: "custom.clockFormat",
    kind: "select",
    options: [
      ["24h", "24h"],
      ["12h", "12h"],
    ],
  },
  {
    key: "weekStart",
    section: "clock",
    labelKey: "custom.weekStart",
    kind: "select",
    options: [
      ["monday", "custom.monday"],
      ["sunday", "custom.sunday"],
    ],
  },

  // Lock
  {
    key: "lockBlur",
    section: "lock",
    labelKey: "custom.lockBlur",
    kind: "range",
    min: 0,
    max: 60,
    unit: "px",
  },
  {
    key: "lockDim",
    section: "lock",
    labelKey: "custom.lockDim",
    kind: "range",
    min: 0,
    max: 80,
    unit: "%",
  },
  { key: "lockShowClock", section: "lock", labelKey: "custom.lockShowClock", kind: "toggle" },
  { key: "lockShowDate", section: "lock", labelKey: "custom.lockShowDate", kind: "toggle" },
  { key: "lockShowUser", section: "lock", labelKey: "custom.lockShowUser", kind: "toggle" },
  { key: "lockShowAvatar", section: "lock", labelKey: "custom.lockShowAvatar", kind: "toggle" },
  {
    key: "lockClockSeconds",
    section: "lock",
    labelKey: "custom.lockClockSeconds",
    kind: "toggle",
  },
  {
    key: "lockShowWidgets",
    section: "lock",
    labelKey: "custom.lockShowWidgets",
    kind: "toggle",
  },
  {
    key: "lockShowActions",
    section: "lock",
    labelKey: "custom.lockShowActions",
    kind: "toggle",
  },
  {
    key: "lockShowNotifications",
    section: "lock",
    labelKey: "custom.lockShowNotifications",
    kind: "toggle",
  },
  {
    key: "lockLayout",
    section: "lock",
    labelKey: "custom.lockLayout",
    kind: "select",
    options: [
      ["center", "custom.lockLayoutCenter"],
      ["split", "custom.lockLayoutSplit"],
    ],
  },
  {
    key: "lockBackground",
    section: "lock",
    labelKey: "custom.lockBackground",
    kind: "select",
    options: [
      ["wallpaper", "custom.lockBgWallpaper"],
      ["dark", "custom.lockBgDark"],
      ["accent", "custom.lockBgAccent"],
    ],
  },
];

type CustomizationOptions = {
  settings: SettingsStore;
  i18n: I18n;
  catalog: AppCatalog;
  domicile: DomicileLike;
  host: HTMLElement;
  run?: (argv: string[]) => Promise<string>;
  backups?: ShellBackups;
  onClose?: () => void;
  onNotify?: (message: string) => void;
  /** Host hook for the shell edit mode. Absent hosts get an explanatory note. */
  onOpenInspector?: () => void;
  /** Host hook for the full-screen shell constructor. */
  onOpenConstructor?: () => void;
  onOpenWallpaperPicker?: () => void;
  onOpenFractalis?: () => void;
};

export class CustomizationCenter {
  private readonly settings: SettingsStore;
  private readonly i18n: I18n;
  private readonly catalog: AppCatalog;
  private readonly domicile: DomicileLike;
  private readonly host: HTMLElement;
  private readonly run: ((argv: string[]) => Promise<string>) | undefined;
  private readonly backups: ShellBackups | undefined;
  private wallpaperPicker: WallpaperFilePicker | null = null;
  private readonly modal: ModalHost;
  /** `null` = closed, empty string = new macro, otherwise the edited id. */
  private companionMacroEditor: string | null = null;
  private readonly onClose: (() => void) | undefined;
  private readonly onNotify: ((message: string) => void) | undefined;
  private readonly onOpenInspector: (() => void) | undefined;
  private readonly onOpenConstructor: (() => void) | undefined;
  private readonly onOpenWallpaperPicker: (() => void) | undefined;
  private readonly onOpenFractalis: (() => void) | undefined;
  private soundTester: ShellSounds | null = null;
  private appearanceApi: ShellApi | null = null;
  private appearanceThemesPromise: Promise<{ icons: AppearanceTheme[]; cursors: AppearanceTheme[] }> | null = null;
  private appearanceFonts: string[] | null = null;
  private element: HTMLElement | null = null;
  private section: SectionId = "appearance";
  private query = "";
  private appQuery = "";
  private widgetQuery = "";
  private widgetCategory: WidgetCategoryId | "all" = "all";
  private readonly onConstructorThemesChanged = (): void => {
    if (this.element !== null) this.renderContent();
  };

  constructor(options: CustomizationOptions) {
    this.settings = options.settings;
    this.i18n = options.i18n;
    this.catalog = options.catalog;
    this.domicile = options.domicile;
    this.host = options.host;
    this.run = options.run;
    this.backups = options.backups;
    this.modal = new ModalHost(this.host);
    this.onClose = options.onClose;
    this.onNotify = options.onNotify;
    this.onOpenInspector = options.onOpenInspector;
    this.onOpenConstructor = options.onOpenConstructor;
    this.onOpenWallpaperPicker = options.onOpenWallpaperPicker;
    this.onOpenFractalis = options.onOpenFractalis;
    window.addEventListener("infinity-constructor-themes-changed", this.onConstructorThemesChanged);
  }

  get isOpen(): boolean {
    return this.element !== null;
  }

  open(section?: SectionId): void {
    const requested = section ?? this.section;
    if (!this.developerEnabled() && (requested === "code" || requested === "extensions")) {
      this.onNotify?.(
        this.bi(
          "Раздел доступен в режиме разработчика. Включите его в «Дополнительно».",
          "This section requires developer mode. Enable it in Advanced.",
        ),
      );
      section = "advanced";
    }
    this.section = section ?? this.section;
    this.query = "";
    this.render();
    this.element?.querySelector<HTMLInputElement>(".custom-search input")?.focus();
  }

  close(): void {
    this.modal.close();
    this.wallpaperPicker?.close();
    this.wallpaperPicker = null;
    this.soundTester?.destroy();
    this.soundTester = null;
    this.element?.remove();
    this.element = null;
    this.body = null;
    this.onClose?.();
  }

  private t(key: string, values?: Record<string, string | number>): string {
    return this.i18n.t(key, values);
  }

  /** Inline bilingual copy for the new builder sections (i18n.ts is owned elsewhere). */
  private bi(ru: string, en: string): string {
    return this.settings.get().language === "ru" ? ru : en;
  }

  private codeBytes(count: number): string {
    if (this.settings.get().language === "ru") {
      const mod10 = count % 10;
      const mod100 = count % 100;
      const word =
        mod10 === 1 && mod100 !== 11
          ? "символ"
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? "символа"
            : "символов";
      return `${count} ${word}`;
    }
    return `${count} ${count === 1 ? "character" : "characters"}`;
  }

  private sectionLabel(section: SectionId): string {
    if (section === "inspector") return this.bi("Инспектор", "Inspector");
    return this.t(sectionKey(section));
  }

  private developerEnabled(): boolean {
    return this.settings.get().developerMode === true;
  }

  /** Ready-made packs own their palette and proportions. */
  private designOverridesLook(): boolean {
    return !MANUAL_SHELL_DESIGNS.has(this.settings.get().shellDesign);
  }

  private activeDesign(): ShellDesign | undefined {
    const id = this.settings.get().shellDesign;
    return SHELL_DESIGNS_META.find((design) => design.id === id);
  }

  private activeDesignName(): string {
    const design = this.activeDesign();
    if (design === undefined) return "Infinity";
    return this.settings.get().language === "ru" ? design.nameRu : design.nameEn;
  }

  /** macOS menu-bar items are only meaningful when a macOS panel is in use. */
  private hasMacPanel(): boolean {
    const settings = this.settings.get();
    const mainPanel =
      settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
    return (
      mainPanel === "macos" ||
      settings.extraPanels.some(
        (layer) =>
          (layer.design === "inherit" ? settings.shellDesign : layer.design) === "macos",
      )
    );
  }

  private hasMacWindows(): boolean {
    const settings = this.settings.get();
    const design =
      settings.windowDesign === "inherit" ? settings.shellDesign : settings.windowDesign;
    return design === "macos";
  }

  private effectivePanelDesign(): Settings["panelDesign"] {
    const settings = this.settings.get();
    return settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
  }

  private effectivePanelDesignName(): string {
    const design = SHELL_DESIGNS_META.find((item) => item.id === this.effectivePanelDesign());
    if (design === undefined) return this.activeDesignName();
    return this.settings.get().language === "ru" ? design.nameRu : design.nameEn;
  }

  private panelLocked(): boolean {
    return !MANUAL_SHELL_DESIGNS.has(this.effectivePanelDesign());
  }

  private designSupportsTheme(): boolean {
    return (
      !this.designOverridesLook() ||
      THEME_ADAPTIVE_DESIGNS.has(this.settings.get().shellDesign)
    );
  }

  /**
   * A fixed pack cannot share the custom theme or the wallpaper accent: those
   * inline `--custom-*` values sit above the pack in the cascade and leave
   * random surfaces on the previous theme. Resolve the custom palette to the
   * pack's own light/dark variant and let the shell clear the old variables.
   */
  private designThemePatch(id: Settings["shellDesign"]): Partial<Settings> {
    if (MANUAL_SHELL_DESIGNS.has(id)) return {};
    const settings = this.settings.get();
    const patch: Partial<Settings> = { autoThemeFromWallpaper: false };
    const design = SHELL_DESIGNS_META.find((item) => item.id === id);
    const mode =
      design?.appearance ??
      designThemeMode(id, settings.themeMode, settings.customTheme.background);
    if (mode !== undefined) patch.themeMode = mode;
    return patch;
  }

  private designLocks(key: keyof Settings): boolean {
    if (this.designSupportsTheme() && (key === "themeMode" || key === "autoThemeFromWallpaper")) {
      return false;
    }
    const settings = this.settings.get();
    const panelDesign =
      settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
    if (PANEL_MATERIAL_KEYS.has(key)) return !MANUAL_SHELL_DESIGNS.has(panelDesign);
    return this.designOverridesLook() && DESIGN_FIXED_KEYS.has(key);
  }

  private lockBadge(size = 11): HTMLElement {
    return h(
      "span",
      { class: "custom-lock-badge", attrs: { "aria-hidden": "true" } },
      icon("lock", size),
    );
  }

  /** A whole feature card that the active design supplies: visible but inert. */
  private designLockedCard(title: string, key: keyof Settings, hint: string): HTMLElement {
    const heading = h("h2", { text: title });
    heading.append(this.lockBadge(12));
    const card = h(
      "section",
      {
        class: "custom-card design-fixed-card",
        attrs: { role: "button", tabindex: "0", "aria-disabled": "true" },
      },
      heading,
      h("p", { class: "settings-note", text: hint }),
    );
    const explain = (event: Event): void => {
      event.preventDefault();
      event.stopPropagation();
      void this.showDesignLockNotice(key);
    };
    card.addEventListener("click", explain, true);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") explain(event);
    });
    return card;
  }

  private designLockCard(section: SectionId): HTMLElement {
    const adaptive = this.designSupportsTheme();
    const designName =
      section === "panel" ? this.effectivePanelDesignName() : this.activeDesignName();
    const subject = adaptive
      ? this.bi("палитру и форму", "the palette and surface shape")
      : section === "appearance"
        ? this.bi("палитру и прозрачность", "the palette and glass")
        : this.bi("форму, расположение, размеры и материалы", "the shape, layout, dimensions and materials");
    return h(
      "section",
      { class: "custom-card design-lock-card" },
      icon("lock", 16),
      h(
        "div",
        {},
        h("b", {
          text: this.bi(
            `Дизайн «${designName}» задаёт ${subject} сам`,
            `The «${designName}» design supplies ${subject} itself`,
          ),
        }),
        h("p", {
          class: "settings-note",
          text:
            section === "panel"
              ? this.bi(
                  "Форму, положение и материалы задаёт дизайн, но видимость часов, лотка, меню и других пунктов панели можно менять ниже.",
                  "The pack supplies the bar's shape, position and materials, but you can still toggle the clock, tray, menus and other panel items below.",
                )
              : adaptive
                ? this.bi(
                    "Светлая и тёмная тема переключаются, но отключённые пункты не применяются к активному дизайну. Для ручной настройки выберите дизайн «Infinity».",
                    "Light and dark themes still switch, but the disabled options do not apply to the active design. Choose the «Infinity» design for manual control.",
                  )
                : this.bi(
                    "Отключённые пункты не применяются к активному дизайну. Чтобы вернуть ручную настройку, выберите дизайн «Infinity».",
                    "Disabled options do not apply to the active design. Choose the «Infinity» design to restore manual control.",
                  ),
        }),
      ),
    );
  }

  private async showDesignLockNotice(key?: keyof Settings): Promise<void> {
    const panelKey = key !== undefined && PANEL_MATERIAL_KEYS.has(key);
    if (panelKey) {
      if (!this.panelLocked()) return;
    } else if (!this.designOverridesLook()) {
      return;
    }
    const definition = key === undefined ? undefined : DEFINITIONS.find((item) => item.key === key);
    const subject = definition === undefined ? "" : this.t(definition.labelKey);
    const design = panelKey ? this.effectivePanelDesignName() : this.activeDesignName();
    const theme = key === "themeMode";
    await this.modal.confirm({
      title: theme
        ? this.bi("Тема зафиксирована", "Theme is fixed")
        : this.bi("Настройка недоступна", "Setting unavailable"),
      message: theme
        ? this.bi(
            `В дизайне «${design}» переключение темы отключено: палитра задана самим оформлением. Выберите дизайн «Infinity», чтобы менять тему вручную.`,
            `Theme switching is off in the «${design}» design because the pack supplies its own palette. Choose the «Infinity» design to change themes manually.`,
          )
        : this.bi(
            `Параметр «${subject}» не применяется к дизайну «${design}»: оформление задаёт его само. Выберите дизайн «Infinity», чтобы изменить его вручную.`,
            `«${subject}» does not apply to the «${design}» design because the pack defines it. Choose the «Infinity» design to edit it manually.`,
          ),
      confirmText: this.bi("Понятно", "Got it"),
      confirmOnly: true,
    });
  }

  private sidebarToggleLabel(collapsed: boolean): string {
    return collapsed
      ? this.bi("Развернуть панель", "Expand sidebar")
      : this.bi("Свернуть панель", "Collapse sidebar");
  }

  /** Collapse or expand the section rail without rebuilding the center. */
  private toggleSidebar(): void {
    const sidebar = this.element?.querySelector<HTMLElement>(".custom-sidebar");
    if (sidebar === null || sidebar === undefined) return;
    const collapsed = !sidebar.classList.contains("sidebar-collapsed");
    sidebar.classList.toggle("sidebar-collapsed", collapsed);
    this.settings.set({ customNavCollapsed: collapsed });
    const button = sidebar.querySelector<HTMLButtonElement>(".custom-sidebar-toggle");
    if (button === null) return;
    const label = this.sidebarToggleLabel(collapsed);
    button.setAttribute("title", label);
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-expanded", String(!collapsed));
    replace(button, icon(collapsed ? "chevronRight" : "chevronLeft", 16));
  }

  private render(): void {
    const previous = this.element;
    if (!this.developerEnabled() && (this.section === "code" || this.section === "extensions")) {
      this.section = "advanced";
    }
    const overlay = h("div", { class: "customization", attrs: { role: "dialog", "aria-modal": "true" } });
    const collapsed = this.settings.get().customNavCollapsed;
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
    const brand = h(
      "div",
      { class: "custom-brand" },
      icon("infinity", 26),
      h(
        "div",
        { class: "custom-brand-text" },
        h("b", { text: this.t("custom.title") }),
        h("small", { text: this.t("app.tagline") }),
      ),
      toggle,
    );
    const search = h(
      "label",
      { class: "custom-search" },
      icon("search", 16),
      h("input", {
        attrs: {
          type: "search",
          placeholder: this.t("custom.search"),
          value: this.query,
          "aria-label": this.t("custom.search"),
        },
      }),
    );
    const searchInput = search.querySelector("input") as HTMLInputElement;
    searchInput.addEventListener("input", () => {
      this.query = searchInput.value;
      this.renderContent();
    });
    const nav = h("nav", { class: "custom-nav" });
    for (const section of SECTIONS) {
      if (
        !this.developerEnabled() &&
        (section.id === "code" || section.id === "extensions")
      ) {
        continue;
      }
      nav.append(
        h(
          "button",
          {
            class: `custom-nav-item ${section.id === this.section ? "active" : ""}`,
            dataset: { section: section.id },
            attrs: { title: this.sectionLabel(section.id) },
            on: {
              click: () => this.selectSection(section.id),
            },
          },
          icon(section.icon, 18),
          h("span", { text: this.sectionLabel(section.id) }),
        ),
      );
    }
    sidebar.append(brand, search, nav);
    const content = h("main", { class: "custom-content" });
    const header = h(
      "header",
      { class: "custom-header" },
      h(
        "div",
        {},
        h("h1", { text: this.sectionLabel(this.section) }),
        h("p", { text: this.t("custom.subtitle") }),
      ),
      h(
        "button",
        {
          class: "custom-close",
          attrs: { "aria-label": this.t("custom.close"), title: this.t("custom.close") },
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
    );
    const body = h("div", { class: "custom-body" });
    content.append(header, body);
    overlay.append(sidebar, content);
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) this.close();
    });
    this.host.append(overlay);
    this.element = overlay;
    this.body = body;
    this.renderContent();
    // A throttled compositor may never deliver the first animation frame.
    // A microtask makes the overlay visible even then, while the frame keeps
    // the normal fade-in when it does run.
    queueMicrotask(() => this.element?.classList.add("visible"));
    requestAnimationFrame(() => this.element?.classList.add("visible"));
    this.element?.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.close();
      }
    });
    this.element?.setAttribute("tabindex", "-1");
    this.element?.focus();
    previous?.remove();
  }

  private body: HTMLElement | null = null;

  private selectSection(section: SectionId): void {
    if (!this.developerEnabled() && (section === "code" || section === "extensions")) {
      section = "advanced";
    }
    if (section === this.section) return;
    this.section = section;
    this.query = "";
    this.appQuery = "";
    const search = this.element?.querySelector<HTMLInputElement>(".custom-search input");
    if (search !== null && search !== undefined) search.value = "";
    for (const button of this.element?.querySelectorAll<HTMLElement>(".custom-nav-item") ?? []) {
      button.classList.toggle("active", button.dataset.section === section);
    }
    const title = this.element?.querySelector<HTMLElement>(".custom-header h1");
    if (title !== null && title !== undefined) title.textContent = this.sectionLabel(section);
    this.renderContent();
    if (this.body !== null) this.body.scrollTop = 0;
  }

  private renderContent(): void {
    const body = this.body;
    if (body === null) return;
    if (!this.developerEnabled() && (this.section === "code" || this.section === "extensions")) {
      this.section = "advanced";
    }
    const scrollTop = body.scrollTop;
    const query = this.query.trim().toLowerCase();
    const definitions =
      query === ""
        ? DEFINITIONS.filter((definition) => definition.section === this.section)
        : DEFINITIONS.filter((definition) =>
            this.t(definition.labelKey).toLowerCase().includes(query),
          );
    const visibleDefinitions = definitions.filter(
      (definition) =>
        (definition.key !== "wallpaperHtmlScripts" || this.developerEnabled()) &&
        (definition.key !== "panelShowMacMenus" || this.hasMacPanel()) &&
        (definition.key !== "win11MenuLeft" ||
          this.effectivePanelDesign() === "windows11") &&
        ((definition.key !== "macosWindowButtonSide" &&
          definition.key !== "macosStandardWindowButtons") ||
          this.hasMacWindows()),
    );
    const fragments: HTMLElement[] = [];
    const lockSection =
      this.section === "panel" ? this.panelLocked() : this.designOverridesLook();
    if (query === "" && lockSection && DESIGN_LOCKED_SECTIONS.has(this.section)) {
      fragments.push(this.designLockCard(this.section));
    }
    if (this.section === "lock" && (query === "" || this.lockSearchMatches(query))) {
      fragments.push(this.lockDesignSection());
    }
    if (this.section === "design") {
      fragments.push(this.designGallerySection(query));
    } else if (this.section === "animations") {
      fragments.push(this.animationsSection());
    } else if (query === "" && this.section === "sounds") {
      fragments.push(this.soundsSection());
    } else if (query === "" && this.section === "apps") {
      fragments.push(this.pinnedSection(), this.addAppSection());
    } else if (query === "" && this.section === "rules") {
      fragments.push(this.rulesSection());
    } else if (query === "" && this.section === "shortcuts") {
      fragments.push(this.shortcutsSection());
    } else if (query === "" && this.section === "widgets") {
      fragments.push(this.widgetsSection());
    } else if (query === "" && this.section === "extensions") {
      fragments.push(this.extensionsSection());
    } else if (query === "" && this.section === "control") {
      fragments.push(this.controlCenterSection());
    } else if (query === "" && this.section === "popovers") {
      fragments.push(this.popoversSection());
    } else if (query === "" && this.section === "inspector") {
      fragments.push(this.inspectorSection());
    } else if (this.section === "backups") {
      fragments.push(this.backupsSection());
    } else if (query === "" && this.section === "code") {
      fragments.push(this.codeSection());
    } else if (query === "" && this.section === "advanced") {
      fragments.push(this.advancedSection());
    } else if (query === "" && this.section === "about") {
      fragments.push(this.aboutSection());
    } else if (query === "" && this.section === "companion") {
      fragments.push(this.companionSection());
    } else if (visibleDefinitions.length === 0) {
      fragments.push(h("p", { class: "custom-empty", text: this.t("custom.noMatches") }));
    } else {
      let lastSection: SectionId | undefined;
      for (const definition of visibleDefinitions) {
        if (query !== "" && definition.section !== lastSection) {
          lastSection = definition.section;
          fragments.push(
            h("h2", {
              class: "custom-group-title",
              text: this.t(sectionKey(definition.section)),
            }),
          );
        }
        fragments.push(this.definitionRow(definition));
      }
      if (query === "" && this.section === "appearance") {
        fragments.push(this.wallpaperLibrarySection());
        if (this.designOverridesLook()) {
          const design = this.activeDesignName();
          fragments.push(
            this.designLockedCard(
              this.t("custom.customTheme"),
              "themeMode",
              this.bi(
                `Дизайн «${design}» задаёт палитру, поэтому своя тема к нему не применяется. Выберите дизайн «Infinity», чтобы изменить цвета.`,
                `The «${design}» design supplies its own palette, so a custom theme does not apply. Choose the «Infinity» design to edit colours.`,
              ),
            ),
            this.appearanceFontsSection(),
          );
        } else if (this.settings.get().themeMode === "custom") {
          fragments.push(this.themeDesignSection());
        } else {
          fragments.push(this.appearanceFontsSection());
          fragments.push(
            h(
              "section",
              { class: "custom-card" },
              h("h2", { text: this.t("custom.customTheme") }),
              h("p", { class: "settings-note", text: this.t("custom.customThemeHint") }),
              h("button", {
                class: "secondary-button",
                text: this.t("custom.themeCustom"),
                on: {
                  click: () => {
                    this.settings.set({ themeMode: "custom" });
                    this.render();
                  },
                },
              }),
            ),
          );
        }
      }
      if (query === "" && this.section === "launcher") {
        fragments.push(
          h(
            "section",
            { class: "custom-card launcher-layout-note" },
            h("h2", { text: this.bi("Меню из дизайнов", "Menus from designs") }),
            h("p", {
              class: "settings-note",
              text: this.bi(
                "Классический Infinity даёт папки и список приложений. Готовые стили Windows 11, macOS и других наборов можно применить только к меню приложений: Дизайн оболочки → «Применить…» на карточке → «Только меню приложений».",
                "Classic Infinity adds folders and an application list. Ready-made Windows 11, macOS and other menu styles can be applied on their own: Shell design → Apply… on a card → Application menu only.",
              ),
            }),
          ),
        );
      }
      if (query === "" && this.section === "windows") {
        fragments.push(this.titlebarButtonsSection(), this.windowIconSection());
      }
      if (query === "" && this.section === "desktop") {
        fragments.push(
          h(
            "section",
            { class: "custom-card custom-desktop-note" },
            icon("info", 16),
            h("p", { class: "settings-note", text: this.t("custom.desktopAllowHint") }),
          ),
        );
      }
      if (query === "" && this.section === "lock") {
        fragments.push(this.lockContentSection());
      }
      const resettable =
        this.section === "appearance" ||
        this.section === "lock" ||
        this.section === "sounds" ||
        DEFINITIONS.some((item) => item.section === this.section);
      if (query === "" && this.section !== "inspector" && resettable) {
        fragments.push(
          h(
            "div",
            { class: "custom-section-actions" },
            h(
              "button",
              {
                class: "text-button",
                text: this.t("custom.resetSection"),
                on: { click: () => this.resetSection(this.section) },
              },
            ),
          ),
        );
      }
    }
    replace(body, ...fragments);
    body.scrollTop = scrollTop;
  }

  private designGallerySection(query = ""): HTMLElement {
    const needle = query.trim().toLowerCase();
    const designs = SHELL_DESIGNS_META.filter((design) => {
      if (needle === "") return true;
      return `${design.id} ${design.nameRu} ${design.nameEn} ${design.descriptionRu} ${design.descriptionEn}`
        .toLowerCase()
        .includes(needle);
    });
    const current = this.settings.get().shellDesign;
    const customTheme = this.settings.get().themeMode === "custom";
    const designTheme = current !== "domicile";
    const adaptiveTheme = designTheme && THEME_ADAPTIVE_DESIGNS.has(current);
    const card = h("section", { class: "custom-card design-gallery-card" });
    card.append(
      h("h2", { text: this.bi("Наборы оформления", "Design packs") }),
      h("p", { class: "design-gallery-hint", text: this.t("custom.designHint") }),
      h(
        "p",
        { class: `design-gallery-note ${designTheme || customTheme ? "is-active" : ""}`.trim() },
        icon("info", 13),
        h("span", {
          text: adaptiveTheme
            ? this.bi(
                `Дизайн «${this.activeDesignName()}» поддерживает светлую и тёмную тему, но фиксирует палитру, обои и форму элементов. Остальные настройки оформления отключены.`,
                `The «${this.activeDesignName()}» design supports light and dark themes, but fixes its palette, wallpaper and element shapes. Other appearance settings are disabled.`,
              )
            : designTheme
              ? this.bi(
                  `Дизайн «${this.activeDesignName()}» фиксирует палитру, обои, форму и расположение элементов. Переключение темы и часть настроек оформления отключены.`,
                  `The «${this.activeDesignName()}» design fixes its palette, wallpaper, element shapes and layout. Theme switching and some appearance settings are disabled.`,
                )
              : customTheme
              ? this.bi(
                  "Выбрана кастомная тема: часть цветов, стекла и акцентов дизайна может не примениться — палитра берётся из вашей темы.",
                  "A custom theme is active: some design colours, glass and accents may not apply — the palette comes from your theme.",
                )
              : this.bi(
                  "Дизайн использует текущую тему. С кастомной темой часть цветов и материалов может остаться из неё.",
                  "The design uses the current theme. With a custom theme, some colours and materials may come from it instead.",
                ),
        }),
      ),
    );
    if (designs.length === 0) {
      card.append(
        h("p", { class: "custom-empty", text: this.t("custom.noMatches") }),
        this.constructorThemesGallery("design"),
      );
      return card;
    }
    const gallery = h("div", { class: "design-gallery" });
    const settings = this.settings.get();
    for (const design of designs) {
      const name = this.bi(design.nameRu, design.nameEn);
      const description = this.bi(design.descriptionRu, design.descriptionEn);
      const selected = design.id === current;
      const parts: string[] = [];
      if (settings.panelDesign === design.id) parts.push(this.bi("панель", "panel"));
      if (settings.dockDesign === design.id) parts.push(this.bi("док", "dock"));
      if (settings.launcherDesign === design.id) parts.push(this.bi("меню", "menu"));
      if (settings.windowDesign === design.id) parts.push(this.bi("окна", "windows"));
      const applyPart = (part: "all" | "panel" | "dock" | "launcher" | "window"): void => {
        this.applyDesignPart(design.id, part);
      };
      const menu = h(
        "div",
        { class: "design-apply-menu" },
        this.designApplyItem(this.bi("Весь дизайн", "Whole design"), () => applyPart("all")),
        this.designApplyItem(this.bi("Только панель", "Panel only"), () => applyPart("panel")),
        this.designApplyItem(this.bi("Только док", "Dock only"), () => applyPart("dock")),
        this.designApplyItem(this.bi("Только меню приложений", "Application menu only"), () => applyPart("launcher")),
        this.designApplyItem(this.bi("Только дизайн окон", "Window chrome only"), () => applyPart("window")),
      );
      const apply = h(
        "details",
        { class: "design-apply" },
        h("summary", {
          class: "design-apply-button",
          text: this.bi("Применить…", "Apply…"),
          attrs: { title: this.bi("Выбрать, что применить", "Choose what to apply") },
        }),
        menu,
      ) as HTMLDetailsElement;
      apply.addEventListener("pointerdown", (event) => event.stopPropagation());
      apply.addEventListener("click", (event) => event.stopPropagation());
      apply.addEventListener("toggle", () => {
        if (!apply.open) return;
        for (const other of this.element?.querySelectorAll<HTMLDetailsElement>(".design-apply[open]") ?? []) {
          if (other !== apply) other.open = false;
        }
      });
      for (const item of menu.querySelectorAll<HTMLButtonElement>(".design-apply-item")) {
        item.addEventListener("click", () => {
          apply.open = false;
        });
      }
      const card = h(
        "div",
        {
          class: `design-card ${selected ? "active" : ""} ${parts.length > 0 ? "has-parts" : ""}`.trim(),
          dataset: { design: design.id },
          attrs: {
            role: "button",
            tabindex: "0",
            "aria-pressed": String(selected),
            title: `${name} — ${description}`,
          },
          style: `--card-accent: ${design.accent ?? "var(--accent)"};`,
          on: {
            click: (event) => {
              if ((event.target as Element).closest(".design-apply") !== null) return;
              this.selectShellDesign(card, design.id);
            },
            keydown: (event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              if ((event.target as Element).closest(".design-apply") !== null) return;
              event.preventDefault();
              this.selectShellDesign(card, design.id);
            },
          },
        },
        this.designPreview(design),
        h(
          "span",
          { class: "design-card-head" },
          h("span", { class: "design-card-swatch" }),
          h("span", { class: "design-card-name", text: name }),
        ),
        h("span", { class: "design-card-desc", text: description }),
        parts.length > 0
          ? h("span", {
              class: "design-card-parts",
              text: `${this.bi("Применено", "Applied")}: ${parts.join(" · ")}`,
            })
          : null,
        apply,
      );
      gallery.append(card);
    }
    // Keep the live-layout state and its escape hatch above the design gallery:
    // when a custom layout hides the native panel, restoring it must not require
    // scrolling through every pack.
    card.append(this.constructorLiveCard());
    card.append(gallery, this.constructorThemesGallery("design"), this.designComponentsSummary());
    return card;
  }

  private constructorLiveCard(): HTMLElement {
    const settings = this.settings.get();
    const configured =
      settings.constructorLayoutEnabled === true && settings.constructorLayoutJson.trim() !== "";
    // The flag alone is not enough: an invalid or unmountable layout falls back
    // to the native shell while the stored settings still look enabled.
    const active =
      configured &&
      document.querySelector(".desktop.constructor-layout-active") !== null;
    const card = h("section", { class: "custom-card constructor-live-card" });
    card.append(
      h("h2", { text: this.bi("Живой макет конструктора", "Live constructor layout") }),
      h("p", {
        class: "settings-note",
        text: active
          ? this.bi(
              "Макет конструктора сейчас управляет панелью, доком и поповерами. Если что-то пошло не так, верните стандартную оболочку.",
              "A constructor layout currently controls the panel, dock and popovers. Restore the native shell if anything looks wrong.",
            )
          : configured
            ? this.bi(
                "Сохранённый макет применить не удалось, поэтому сейчас работает стандартная оболочка. Очистите его или примените заново из конструктора.",
                "The stored layout could not be applied, so the native shell is active. Clear it or apply it again from the constructor.",
              )
            : this.bi(
                "Макет можно применить из конструктора оболочки. Здесь появится кнопка возврата, когда он активен.",
                "Apply a layout from the shell constructor. A restore button appears here while it is active.",
              ),
      }),
    );
    if (configured) {
      const restore = h("button", {
        class: "text-button",
        attrs: { type: "button" },
        text: this.bi("Вернуть стандартную оболочку", "Restore the native shell"),
        on: {
          click: () => {
            this.settings.set({
              constructorLayoutEnabled: false,
              constructorLayoutJson: "",
            });
            this.onNotify?.(
              this.bi("Стандартная оболочка восстановлена", "The native shell was restored"),
            );
            this.renderContent();
          },
        },
      });
      card.append(
        h(
          "div",
          { class: "lock-design-foot" },
          h("span", {
            text: active ? this.bi("Активен", "Active") : this.bi("Не применён", "Not applied"),
          }),
          restore,
        ),
      );
    }
    return card;
  }

  private designApplyItem(label: string, action: () => void): HTMLElement {
    return h("button", {
      class: "design-apply-item",
      attrs: { type: "button" },
      text: label,
      on: { click: action },
    });
  }

  private applyDesignPart(
    id: Settings["shellDesign"],
    part: "all" | "panel" | "dock" | "launcher" | "window",
  ): void {
    if (part === "all") {
      this.settings.set({
        ...this.designThemePatch(id),
        shellDesign: id,
        panelDesign: "inherit",
        dockDesign: "inherit",
        launcherDesign: "inherit",
        windowDesign: "inherit",
        extraPanels: [],
        extraDocks: [],
        manualUi: [],
        wallpaperCustom: false,
        wallpaperMode: "builtin",
      });
      this.onNotify?.(this.bi("Дизайн применён целиком", "Design applied to the whole shell"));
    } else if (part === "panel") {
      this.settings.set({
        panelDesign: id,
        manualUi: this.settings
          .get()
          .manualUi.filter((key) => !PANEL_MATERIAL_KEYS.has(key as keyof Settings)),
      });
      this.onNotify?.(this.bi("Панель взята из дизайна", "Panel applied from the design"));
    } else if (part === "dock") {
      const keys: (keyof Settings)[] = [
        "dock",
        "dockSize",
        "dockOffset",
        "dockOpacity",
        "dockRadius",
      ];
      this.settings.set({
        dockDesign: id,
        manualUi: this.settings.get().manualUi.filter((key) => !keys.includes(key as keyof Settings)),
      });
      this.onNotify?.(this.bi("Док взят из дизайна", "Dock applied from the design"));
    } else if (part === "window") {
      const keys: (keyof Settings)[] = [
        "windowRadius",
        "windowOpacity",
        "windowBlur",
        "windowBorderWidth",
        "activeBorder",
        "titlebarHeight",
      ];
      this.settings.set({
        windowDesign: id,
        manualUi: this.settings.get().manualUi.filter((key) => !keys.includes(key as keyof Settings)),
      });
      this.onNotify?.(this.bi("Стиль окон взят из дизайна", "Window chrome applied from the design"));
    } else {
      const keys: (keyof Settings)[] = [
        "launcherWidth",
        "launcherColumns",
        "launcherIconSize",
        "launcherOpacity",
        "launcherBlur",
      ];
      this.settings.set({
        launcherDesign: id,
        launcherLayout: "modern",
        launcherStyle: id === "compact" ? "compact" : "full",
        manualUi: this.settings.get().manualUi.filter((key) => !keys.includes(key as keyof Settings)),
      });
      this.onNotify?.(this.bi("Меню приложений взято из дизайна", "Application menu applied from the design"));
    }
    this.renderContent();
  }

  private designComponentsSummary(): HTMLElement {
    const settings = this.settings.get();
    const nameFor = (choice: Settings["panelDesign"]): string => {
      if (choice === "inherit") return this.bi("Как в наборе", "From the pack");
      const design = SHELL_DESIGNS_META.find((item) => item.id === choice);
      return design === undefined
        ? choice
        : this.bi(design.nameRu, design.nameEn);
    };
    const rows: [
      string,
      Settings["panelDesign"],
      "panelDesign" | "dockDesign" | "launcherDesign" | "windowDesign",
    ][] = [
      [this.bi("Панель", "Panel"), settings.panelDesign, "panelDesign"],
      [this.bi("Док", "Dock"), settings.dockDesign, "dockDesign"],
      [this.bi("Меню приложений", "Application menu"), settings.launcherDesign, "launcherDesign"],
      [this.bi("Окна", "Window chrome"), settings.windowDesign, "windowDesign"],
    ];
    const card = h(
      "div",
      { class: "design-components" },
      h("b", { class: "design-components-title", text: this.bi("Отдельные части оформления", "Individual design parts") }),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Можно взять из любого набора только панель, док, меню приложений или стиль окон. Дополнительно можно добавить несколько панелей и доков от разных дизайнов.",
          "Take only the panel, dock, application menu or window chrome from any pack. You can also add several panels and docks from different designs.",
        ),
      }),
    );
    for (const [label, value, key] of rows) {
      card.append(
        h(
          "div",
          { class: "design-components-row" },
          h("span", { text: label }),
          h("b", { text: nameFor(value) }),
          value === "inherit"
            ? h("span", { class: "design-components-empty", text: "—" })
            : h("button", {
                class: "text-button",
                text: this.bi("Сбросить", "Reset"),
                on: {
                  click: () => {
                    this.settings.set({ [key]: "inherit" } as Partial<Settings>);
                    this.renderContent();
                  },
                },
              }),
        ),
      );
    }
    card.append(
      this.designExtraLayersEditor("panel", settings.extraPanels),
      this.designExtraLayersEditor("dock", settings.extraDocks),
      this.savedDesignPartsSection(),
    );
    card.append(
      h(
        "div",
        { class: "design-components-manual" },
        h("span", {
          text:
            settings.manualUi.length === 0
              ? this.designOverridesLook()
                ? this.bi(
                    "Активный дизайн фиксирует палитру и форму; ручные правки применяются только к тем параметрам, которые он не задаёт.",
                    "The active design fixes its palette and proportions; manual overrides apply only where it leaves control.",
                  )
                : this.bi(
                    "Ручные настройки панели, дока, окон и меню применяются поверх выбранного дизайна.",
                    "Manual panel, dock, window and menu settings apply on top of the selected design.",
                  )
              : this.bi(
                  `Ручных правок: ${settings.manualUi.length}`,
                  `Manual overrides: ${settings.manualUi.length}`,
                ),
        }),
        settings.manualUi.length === 0
          ? null
          : h("button", {
              class: "text-button",
              text: this.bi("Сбросить ручные правки", "Reset manual overrides"),
              on: {
                click: () => {
                  this.settings.set({ manualUi: [] });
                  this.renderContent();
                },
              },
            }),
      ),
    );
    return card;
  }

  private designExtraLayersEditor(
    kind: "panel" | "dock",
    layers: readonly ExtraDesignLayer[],
  ): HTMLElement {
    const key = kind === "panel" ? "extraPanels" : "extraDocks";
    const title = kind === "panel" ? this.bi("Дополнительные панели", "Extra panels") : this.bi("Дополнительные доки", "Extra docks");
    const wrap = h(
      "div",
      { class: "design-extra-editor" },
      h("b", { class: "design-extra-title", text: title }),
      h("p", {
        class: "settings-note",
        text:
          kind === "panel"
            ? this.bi(
                "Например, нижняя панель Windows 11 и верхняя «чёлка» Notch могут работать одновременно.",
                "For example, a Windows 11 bottom taskbar and a Notch top bar can run together.",
              )
            : this.bi(
                "Несколько доков могут стоять у разных краёв и брать стиль из разных наборов.",
                "Several docks can sit on different edges and use different packs.",
              ),
      }),
    );
    const option = (value: string, label: string): HTMLOptionElement => {
      const item = h("option", { text: label }) as HTMLOptionElement;
      item.value = value;
      return item;
    };
    const designSelect = (selected: ExtraDesignLayer["design"]): HTMLSelectElement => {
      const select = h("select", { class: "design-extra-select" }) as HTMLSelectElement;
      select.append(option("inherit", this.bi("Как в наборе", "From the pack")));
      for (const design of SHELL_DESIGNS_META) {
        select.append(option(design.id, this.bi(design.nameRu, design.nameEn)));
      }
      select.value = selected;
      return select;
    };
    const positionSelect = (selected: ExtraDesignLayer["position"]): HTMLSelectElement => {
      const select = h("select", { class: "design-extra-select" }) as HTMLSelectElement;
      for (const position of ["top", "bottom", "left", "right"] as const) {
        const labels = {
          top: this.bi("Сверху", "Top"),
          bottom: this.bi("Снизу", "Bottom"),
          left: this.bi("Слева", "Left"),
          right: this.bi("Справа", "Right"),
        };
        select.append(option(position, labels[position]));
      }
      select.value = selected;
      return select;
    };
    const update = (next: ExtraDesignLayer[]): void => {
      this.settings.set({ [key]: next } as unknown as Partial<Settings>);
      this.renderContent();
    };
    for (const part of layers) {
      const design = designSelect(part.design);
      const position = positionSelect(part.position);
      design.addEventListener("change", () => {
        update(layers.map((item) => (item.id === part.id ? { ...item, design: design.value as ExtraDesignLayer["design"] } : item)));
      });
      position.addEventListener("change", () => {
        update(layers.map((item) => (item.id === part.id ? { ...item, position: position.value as ExtraDesignLayer["position"] } : item)));
      });
      const remove = h("button", {
        class: "design-extra-remove",
        text: "×",
        attrs: { type: "button", title: this.bi("Удалить", "Remove") },
        on: { click: () => update(layers.filter((item) => item.id !== part.id)) },
      });
      wrap.append(
        h(
          "div",
          { class: "design-extra-row" },
          design,
          position,
          remove,
        ),
      );
    }
    const add = h("button", {
      class: "secondary-button design-extra-add",
      text: kind === "panel" ? this.bi("+ Панель", "+ Panel") : this.bi("+ Док", "+ Dock"),
      attrs: { type: "button", ...(layers.length >= 6 ? { disabled: true } : {}) },
      on: {
        click: () => {
          if (layers.length >= 6) return;
          update([
            ...layers,
            {
              id: `${kind}-${Date.now().toString(36)}-${layers.length}`,
              design: "inherit",
              position: kind === "panel" ? "top" : "bottom",
            },
          ]);
        },
      },
    });
    wrap.append(add);
    return wrap;
  }

  private savedDesignPartsSection(): HTMLElement {
    const parts = readDesignParts();
    const wrap = h(
      "div",
      { class: "design-parts-library" },
      h("b", { class: "design-extra-title", text: this.bi("Сохранённые части", "Saved parts") }),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Сохраняйте панели, доки, окна и меню из инспектора и применяйте их в другом дизайне или в пустом оформлении.",
          "Save panels, docks, windows and menus from the inspector and apply them in another design or the blank design.",
        ),
      }),
    );
    if (parts.length === 0) {
      wrap.append(
        h("p", {
          class: "custom-empty",
          text: this.bi(
            "Пока ничего не сохранено. Настройте элемент в инспекторе и нажмите «Сохранить часть».",
            "Nothing saved yet. Edit an element in the inspector and press “Save part”.",
          ),
        }),
      );
    }
    for (const part of parts) {
      const labels: Record<string, [string, string]> = {
        panel: ["панель", "panel"],
        dock: ["док", "dock"],
        window: ["окно", "window"],
        launcher: ["меню", "launcher"],
        desktop: ["рабочий стол", "desktop"],
        element: ["элемент", "element"],
      };
      const kind = labels[part.kind] ?? ["элемент", "element"];
      wrap.append(
        h(
          "div",
          { class: "design-part-row" },
          h(
            "span",
            { class: "design-part-copy" },
            h("b", { text: part.name }),
            h("small", {
              text: `${this.bi(kind[0] ?? "элемент", kind[1] ?? "element")} · ${new Date(part.createdAt).toLocaleDateString()}`,
            }),
          ),
          h("button", {
            class: "text-button",
            text: this.bi("Применить", "Apply"),
            on: {
              click: () => {
                const state = readInspectorState();
                Object.assign(
                  state.rules,
                  JSON.parse(JSON.stringify(part.rules)) as typeof state.rules,
                );
                if (!writeInspectorState(state)) return;
                applyInspectorStyles(state);
                this.onNotify?.(this.bi(`Применено: ${part.name}`, `Applied: ${part.name}`));
                this.renderContent();
              },
            },
          }),
          h("button", {
            class: "text-button",
            text: this.bi("Убрать", "Remove"),
            on: {
              click: () => {
                const state = removeDesignPartRules(part, readInspectorState());
                if (!writeInspectorState(state)) return;
                applyInspectorStyles(state);
                this.renderContent();
              },
            },
          }),
          h("button", {
            class: "design-extra-remove",
            text: "×",
            attrs: { type: "button", title: this.bi("Удалить", "Delete") },
            on: {
              click: () => {
                deleteDesignPart(part.id);
                this.renderContent();
              },
            },
          }),
        ),
      );
    }
    if (this.onOpenInspector !== undefined) {
      wrap.append(
        h("button", {
          class: "secondary-button design-parts-open",
          text: this.bi("Открыть инспектор", "Open inspector"),
          on: { click: () => this.onOpenInspector?.() },
        }),
      );
    }
    return wrap;
  }

  private wallpaperLibrarySection(): HTMLElement {
    const settings = this.settings.get();
    const imagePath = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "text",
        value: settings.wallpaperImage,
        placeholder: "~/Pictures/wallpaper.jpg",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const folderPath = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "text",
        value: settings.wallpaperFolder,
        placeholder: "~/Pictures",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const htmlPath = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "text",
        value: settings.wallpaperHtml,
        placeholder: "~/Pictures/wallpaper.html",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const urlPath = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "text",
        value: settings.wallpaperUrl,
        placeholder: "https://example.com",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const chooseImage = h("button", {
      class: "secondary-button",
      text: this.bi("Выбрать изображение", "Choose image"),
      attrs: { type: "button" },
      on: {
        click: () =>
          this.openWallpaperPicker("image", (path) => {
            imagePath.value = path;
            this.applyImageWallpaper(path);
          }),
      },
    });
    const chooseFolder = h("button", {
      class: "secondary-button",
      text: this.bi("Выбрать папку", "Choose folder"),
      attrs: { type: "button" },
      on: {
        click: () =>
          this.openWallpaperPicker("folder", (path) => {
            folderPath.value = path;
            this.settings.set({
              wallpaperMode: "folder",
              wallpaperFolder: path,
              wallpaperCustom: true,
            });
            this.render();
          }),
      },
    });
    const chooseHtml = h("button", {
      class: "secondary-button",
      text: this.bi("Выбрать HTML", "Choose HTML"),
      attrs: { type: "button" },
      on: {
        click: () =>
          this.openWallpaperPicker("html", (path) => {
            htmlPath.value = path;
            this.applyHtmlWallpaper(path);
          }),
      },
    });
    imagePath.addEventListener("change", () => {
      this.applyImageWallpaper(imagePath.value.trim());
    });
    folderPath.addEventListener("change", () => {
      if (folderPath.value.trim() === "") return;
      this.settings.set({
        wallpaperMode: "folder",
        wallpaperFolder: folderPath.value.trim(),
        wallpaperCustom: true,
      });
      this.render();
    });
    htmlPath.addEventListener("change", () => {
      this.applyHtmlWallpaper(htmlPath.value.trim());
    });
    urlPath.addEventListener("change", () => {
      this.applyUrlWallpaper(urlPath.value.trim());
    });
    const mode = this.select(
      [
        ["builtin", this.bi("Встроенные", "Built-in")],
        ["image", this.bi("Изображение", "Image")],
        ["folder", this.bi("Папка", "Folder")],
        ["html", this.bi("HTML-файл", "HTML file")],
        ["url", this.bi("Сайт", "Website")],
      ],
      settings.wallpaperMode,
      (value) => {
        this.settings.set({
          wallpaperMode: value as Settings["wallpaperMode"],
          wallpaperCustom: true,
        });
        this.render();
      },
    );
    const quickShortcut = settings.shortcuts.wallpaper ?? "Meta+Shift+W";
    const designWallpaper =
      this.designOverridesLook() && settings.wallpaperCustom
        ? h("button", {
            class: "secondary-button",
            text: this.bi("Вернуть обои дизайна", "Restore design wallpaper"),
            attrs: { type: "button" },
            on: {
              click: () => {
                this.settings.set({
                  wallpaperCustom: false,
                  wallpaperMode: "builtin",
                });
                this.render();
              },
            },
          })
        : null;
    const fractalis = h("button", {
      class: "secondary-button",
      text: this.bi("Сгенерировать обои…", "Generate wallpaper…"),
      attrs: { type: "button" },
      on: {
        click: () => {
          this.close();
          this.onOpenFractalis?.();
        },
      },
    });
    const random = h("button", {
      class: "secondary-button",
      text: this.bi("Случайные обои", "Random wallpaper"),
      attrs: { type: "button" },
      on: {
        click: () => {
          this.settings.set({
            wallpaperMode: "builtin",
            wallpaper: (["start", "aurora", "midnight", "graphite", "ocean"] as const)[
              Math.floor(Math.random() * 5)
            ] ?? "aurora",
            wallpaperCustom: true,
          });
          this.render();
        },
      },
    });
    const stockGrid = h("div", { class: "wallpaper-stock-grid" });
    const run = this.run;
    if (run !== undefined) {
      void loadWallpaperLibrary({ run, folder: settings.wallpaperFolder })
        .then((items) => {
          const cards: HTMLElement[] = [];
          for (const item of items) {
            const path = item.path;
            if (path === "" || path.endsWith("/start.jpg")) continue;
            const active = this.settings.get().wallpaperMode === "image" &&
              this.settings.get().wallpaperImage === path;
            cards.push(
              h(
                "button",
                {
                  class: `wallpaper-stock${active ? " active" : ""}`,
                  attrs: { type: "button", title: item.name },
                  on: { click: () => this.applyImageWallpaper(path) },
                },
                h("span", {
                  class: "wallpaper-stock-image",
                  style: {
                    backgroundImage: `url("${urlForPath(path).replace(/"/g, "%22")}")`,
                  },
                }),
                h("span", { text: item.name }),
              ),
            );
          }
          stockGrid.replaceChildren(...cards.slice(0, 120));
        })
        .catch(() => {});
    }
    return h(
      "section",
      { class: "custom-card wallpaper-library" },
      h("h2", { text: this.bi("Библиотека обоев", "Wallpaper library") }),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "Встроенные градиенты, любое изображение или папка с фотографиями. Быстрый выбор по клавише ",
          "Built-in gradients, any image, or a folder of photos. Quick picker shortcut ",
        ) + quickShortcut + ".",
      }),
      this.settingRow(this.bi("Источник", "Source"), mode),
      this.settingRow(
        this.bi("Изображение", "Image"),
        h("span", { class: "wallpaper-library-path" }, imagePath, chooseImage),
      ),
      this.settingRow(
        this.bi("Папка", "Folder"),
        h("span", { class: "wallpaper-library-path" }, folderPath, chooseFolder),
      ),
      this.settingRow(
        this.bi("HTML-обои", "HTML wallpaper"),
        h("span", { class: "wallpaper-library-path" }, htmlPath, chooseHtml),
      ),
      this.settingRow(
        this.bi("Сайт", "Website"),
        h("span", { class: "wallpaper-library-path" }, urlPath),
      ),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "HTML-файл и сайт открываются в песочнице без доступа к оболочке. Сайты часто запрещают встраивание. Скрипты локального HTML по умолчанию выключены.",
          "HTML files and websites open in a sandbox without access to the shell. Many sites refuse embedding. Local HTML scripts are off by default.",
        ),
      }),
      h(
        "div",
        { class: "wallpaper-stock-block" },
        h("h3", { text: this.bi("Готовые обои", "Stock wallpapers") }),
        stockGrid,
      ),
      h(
        "div",
        { class: "wallpaper-library-actions" },
        fractalis,
        random,
        designWallpaper,
        h("button", {
          class: "secondary-button",
          text: this.bi("Быстрый выбор обоев", "Quick wallpaper picker"),
          attrs: { type: "button" },
          on: {
            click: () => {
              this.close();
              if (this.onOpenWallpaperPicker !== undefined) {
                this.onOpenWallpaperPicker();
              } else {
                this.onNotify?.(quickShortcut);
              }
            },
          },
        }),
      ),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Папка используется для случайного выбора при входе и по кнопке «Случайные обои».",
          "The folder is used for random selection at login and by “Random wallpaper”.",
        ),
      }),
    );
  }

  private applyImageWallpaper(path: string): void {
    if (path === "") return;
    const recent = [path, ...this.settings.get().wallpaperRecent.filter((item) => item !== path)].slice(
      0,
      8,
    );
    this.settings.set({
      wallpaperMode: "image",
      wallpaperImage: path,
      wallpaperRecent: recent,
      wallpaperCustom: true,
    });
    this.render();
  }

  private applyHtmlWallpaper(path: string): void {
    const value = path.trim();
    if (value === "") return;
    if (!/\.(html?|xhtml)$/i.test(value)) {
      this.onNotify?.(
        this.bi("Выберите файл .html или .htm", "Choose a .html or .htm file"),
      );
      return;
    }
    this.settings.set({
      wallpaperMode: "html",
      wallpaperHtml: value,
      wallpaperCustom: true,
    });
    this.render();
  }

  private applyUrlWallpaper(url: string): void {
    const value = url.trim();
    if (value === "") return;
    if (!/^https:\/\/[^\s]+$/i.test(value)) {
      this.onNotify?.(this.bi("Нужен адрес https://", "Enter an https:// address"));
      return;
    }
    this.settings.set({
      wallpaperMode: "url",
      wallpaperUrl: value,
      wallpaperCustom: true,
    });
    this.render();
  }

  private openWallpaperPicker(
    mode: "image" | "folder" | "html",
    onPick: (path: string) => void,
  ): void {
    if (this.run === undefined) {
      this.onNotify?.(
        this.bi(
          "Выбор файлов недоступен в этом окружении.",
          "File picking is unavailable in this environment.",
        ),
      );
      return;
    }
    if (this.wallpaperPicker === null) {
      this.wallpaperPicker = new WallpaperFilePicker({
        host: this.host,
        lang: this.settings.get().language,
        run: this.run,
      });
    }
    this.wallpaperPicker.open(mode, onPick, this.settings.get().wallpaperFolder);
  }

  private animationsSection(): HTMLElement {
    const settings = this.settings.get();
    const card = h("section", { class: "custom-card animation-card" });
    card.append(
      h("h2", { text: this.bi("Анимации окон", "Window motion") }),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "Десять готовых эффектов на каждое состояние, «Нет» для мгновенного перехода и «Свой» для собственных CSS-кадров.",
          "Ten ready effects per state, None for an instant change, and Custom for your own CSS keyframes.",
        ),
      }),
      this.settingRow(
        this.bi("Открытие окна", "Window open"),
        this.select(
          [
            ["scale", this.bi("Масштаб", "Scale")],
            ["fade", this.bi("Растворение", "Fade")],
            ["slide", this.bi("Сдвиг", "Slide")],
            ["blur", this.bi("Размытие", "Blur")],
            ["particles", this.bi("Частицы", "Particles")],
            ["assemble", this.bi("Сборка из песчинок", "Sand assemble")],
            ["rise", this.bi("Подъём", "Rise")],
            ["unfold", this.bi("Раскрытие", "Unfold")],
            ["glide", this.bi("Скольжение", "Glide")],
            ["bloom", this.bi("Расцвет", "Bloom")],
            ["none", this.bi("Нет", "None")],
            ["custom", this.bi("Свой CSS", "Custom CSS")],
          ],
          settings.windowEffect,
          (value) => this.settings.set({ windowEffect: value as Settings["windowEffect"] }),
        ),
      ),
      this.settingRow(
        this.bi("Закрытие окна", "Window close"),
        this.select(
          [
            ["scale", this.bi("Масштаб", "Scale")],
            ["fade", this.bi("Растворение", "Fade")],
            ["slide", this.bi("Сдвиг", "Slide")],
            ["blur", this.bi("Размытие", "Blur")],
            ["particles", this.bi("Рассыпание на частицы", "Particles")],
            ["sand", this.bi("Песок", "Sand")],
            ["implode", this.bi("Схлопывание", "Implode")],
            ["drop", this.bi("Падение", "Drop")],
            ["dissolve", this.bi("Растворение в свете", "Dissolve")],
            ["swoosh", this.bi("Смахивание", "Swoosh")],
            ["rise", this.bi("Подъём", "Rise")],
            ["unfold", this.bi("Раскрытие", "Unfold")],
            ["glide", this.bi("Скольжение", "Glide")],
            ["bloom", this.bi("Расцвет", "Bloom")],
            ["assemble", this.bi("Сборка из песчинок", "Sand assemble")],
            ["none", this.bi("Нет", "None")],
            ["custom", this.bi("Свой CSS", "Custom CSS")],
          ],
          settings.windowCloseEffect,
          (value) =>
            this.settings.set({ windowCloseEffect: value as Settings["windowCloseEffect"] }),
        ),
      ),
      this.settingRow(
        this.bi("Сворачивание", "Minimize"),
        this.select(
          [
            ["genie", this.bi("Джинн", "Genie")],
            ["scale", this.bi("Сжатие", "Scale")],
            ["fade", this.bi("Растворение", "Fade")],
            ["slide", this.bi("Сдвиг вниз", "Slide")],
            ["fold", this.bi("Складывание", "Fold")],
            ["whirl", this.bi("Вихрь", "Whirl")],
            ["suck", this.bi("Воронка", "Suck")],
            ["foldup", this.bi("Складывание вверх", "Fold up")],
            ["bounce", this.bi("Отскок", "Bounce")],
            ["shrink", this.bi("Сжатие в точку", "Shrink")],
            ["none", this.bi("Нет", "None")],
            ["custom", this.bi("Свой CSS", "Custom CSS")],
          ],
          settings.windowMinimizeEffect,
          (value) =>
            this.settings.set({
              windowMinimizeEffect: value as Settings["windowMinimizeEffect"],
            }),
        ),
      ),
      this.settingRow(
        this.bi("Разворачивание и восстановление", "Maximize and restore"),
        this.select(
          [
            ["zoom", this.bi("Приближение", "Zoom")],
            ["fade", this.bi("Растворение", "Fade")],
            ["slide", this.bi("Сдвиг", "Slide")],
            ["elastic", this.bi("Упругое", "Elastic")],
            ["flip", this.bi("Переворот", "Flip")],
            ["spring", this.bi("Пружина", "Spring")],
            ["rise", this.bi("Подъём", "Rise")],
            ["unfold", this.bi("Раскрытие", "Unfold")],
            ["wave", this.bi("Волна", "Wave")],
            ["glide", this.bi("Скольжение", "Glide")],
            ["none", this.bi("Нет", "None")],
            ["custom", this.bi("Свой CSS", "Custom CSS")],
          ],
          settings.windowRestoreEffect,
          (value) =>
            this.settings.set({
              windowRestoreEffect: value as Settings["windowRestoreEffect"],
            }),
        ),
      ),
      this.settingRow(
        this.bi("Перетаскивание окна", "Window drag"),
        this.select(
          [
            ["tilt", this.bi("Наклон", "Tilt")],
            ["lag", this.bi("Плавное следование", "Smooth follow")],
            ["float", this.bi("Парение", "Float")],
            ["glow", this.bi("Свечение", "Glow")],
            ["ripple", this.bi("Рябь", "Ripple")],
            ["wave", this.bi("Волна", "Wave")],
            ["jelly", this.bi("Желе", "Jelly")],
            ["pulse", this.bi("Пульсация", "Pulse")],
            ["swing", this.bi("Маятник", "Swing")],
            ["wobble", this.bi("Качание", "Wobble")],
            ["none", this.bi("Нет", "None")],
            ["custom", this.bi("Свой CSS", "Custom CSS")],
          ],
          settings.windowDragEffect,
          (value) =>
            this.settings.set({ windowDragEffect: value as Settings["windowDragEffect"] }),
        ),
      ),
      this.settingRow(
        this.bi("Длительность", "Duration"),
        this.range(settings.windowAnimationDuration, 80, 1200, (value) =>
          this.settings.set({ windowAnimationDuration: value }),
        ),
      ),
      this.settingRow(
        this.bi("Кривая движения", "Motion curve"),
        this.select(
          [
            ["smooth", this.bi("Плавная", "Smooth")],
            ["snappy", this.bi("Быстрая", "Snappy")],
            ["bounce", this.bi("Упругая", "Bounce")],
            ["linear", this.bi("Линейная", "Linear")],
          ],
          settings.windowAnimationEasing,
          (value) =>
            this.settings.set({
              windowAnimationEasing: value as Settings["windowAnimationEasing"],
            }),
        ),
      ),
    );

    const shaderEnabled = settings.shaderEffects;
    const customShaders = loadCustomShaders();
    const shaderOptions = (
      current: Settings["shaderOpenEffect"],
    ): [string, string][] => {
      const options: [string, string][] = [
        ["none", this.bi("Нет", "None")],
        ["dissolve", this.bi("Растворение", "Dissolve")],
        ["smoke", this.bi("Дым", "Smoke")],
        ["swarm", this.bi("Частицы", "Swarm")],
        ["cloth", this.bi("Ткань", "Cloth")],
        ["liquid-glass", this.bi("Жидкое стекло", "Liquid glass")],
        ["cube", this.bi("Куб", "Cube")],
        ["frost", this.bi("Мороз", "Frost")],
        ["theme-wipe", this.bi("Смена темы", "Theme wipe")],
        ["slide-blur", this.bi("Смазывание", "Slide blur")],
        ["depth-of-field", this.bi("Глубина резкости", "Depth of field")],
      ];
      for (const shader of customShaders) {
        options.push([shader.id, shader.name]);
      }
      if (
        current.startsWith("custom-") &&
        !options.some(([value]) => value === current)
      ) {
        options.push([current, `${current} (${this.bi("не найден", "missing")})`]);
      }
      return options;
    };
    const shaderToggle = h(
      "button",
      {
        class: `switch ${shaderEnabled ? "on" : ""}`,
        attrs: { role: "switch", "aria-checked": String(shaderEnabled) },
        on: {
          click: () => {
            const next = !this.settings.get().shaderEffects;
            this.settings.set({ shaderEffects: next });
            shaderToggle.classList.toggle("on", next);
            shaderToggle.setAttribute("aria-checked", String(next));
            this.renderContent();
          },
        },
      },
      h("span", { class: "switch-knob" }),
    );
    const shaderCard = h("section", { class: "custom-card animation-card" });
    shaderCard.append(
      h("h2", { text: this.bi("Шейдерные эффекты", "Shader effects") }),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "Эффекты Domicile 1.4 рисуются на GPU: окно растворяется, уходит дымом или разлетается частицами. Включаются на мощном пресете и отключаются в Lite-режиме и при уменьшении движения.",
          "Domicile 1.4 effects run on the GPU: a window dissolves, leaves as smoke or scatters into flecks. They turn on with the high-end preset and off in Lite mode or with reduced motion.",
        ),
      }),
      this.settingRow(this.bi("Включить эффекты", "Enable effects"), shaderToggle),
      this.settingRow(
        this.bi("Открытие окна", "Window open"),
        this.select(
          shaderOptions(settings.shaderOpenEffect),
          settings.shaderOpenEffect,
          (value) =>
            this.settings.set({ shaderOpenEffect: value as Settings["shaderOpenEffect"] }),
        ),
      ),
      this.settingRow(
        this.bi("Закрытие окна", "Window close"),
        this.select(
          shaderOptions(settings.shaderCloseEffect),
          settings.shaderCloseEffect,
          (value) =>
            this.settings.set({ shaderCloseEffect: value as Settings["shaderCloseEffect"] }),
        ),
      ),
      this.settingRow(
        this.bi("Интенсивность", "Intensity"),
        this.range(settings.shaderIntensity, 0, 100, (value) =>
          this.settings.set({ shaderIntensity: value }),
        ),
      ),
      this.settingRow(
        this.bi("Мороз на лаунчере и диалогах", "Frost on the launcher and dialogs"),
        this.select(
          shaderOptions(settings.shaderFrost ? settings.shaderFrostEffect : "none"),
          settings.shaderFrost ? settings.shaderFrostEffect : "none",
          (value) => {
            const effect = value as Settings["shaderFrostEffect"];
            this.settings.set({
              shaderFrost: effect !== "none",
              shaderFrostEffect: effect,
            });
          },
        ),
      ),
      this.settingRow(
        this.bi("Жидкое стекло", "Liquid glass"),
        this.checkbox(settings.shaderLiquidGlass, (value) =>
          this.settings.set({ shaderLiquidGlass: value }),
        ),
      ),
      this.settingRow(
        this.bi("Глубина резкости в обзоре", "Depth of field in the overview"),
        this.select(
          shaderOptions(settings.shaderOverviewDepth ? settings.shaderOverviewEffect : "none"),
          settings.shaderOverviewDepth ? settings.shaderOverviewEffect : "none",
          (value) => {
            const effect = value as Settings["shaderOverviewEffect"];
            this.settings.set({
              shaderOverviewDepth: effect !== "none",
              shaderOverviewEffect: effect,
            });
          },
        ),
      ),
      this.settingRow(
        this.bi("Смазанная смена темы", "Wipe on theme change"),
        this.select(
          shaderOptions(settings.shaderThemeWipe ? settings.shaderThemeEffect : "none"),
          settings.shaderThemeWipe ? settings.shaderThemeEffect : "none",
          (value) => {
            const effect = value as Settings["shaderThemeEffect"];
            this.settings.set({
              shaderThemeWipe: effect !== "none",
              shaderThemeEffect: effect,
            });
          },
        ),
      ),
      this.settingRow(
        this.bi("Переключение рабочих столов", "Workspace switch"),
        this.select(
          shaderOptions(settings.shaderWorkspaceEffect),
          settings.shaderWorkspaceEffect,
          (value) =>
            this.settings.set({
              shaderWorkspaceEffect: value as Settings["shaderWorkspaceEffect"],
            }),
        ),
      ),
    );
    const shaderLibrary = this.shaderLibraryCard(customShaders, settings);
    const cursor = h("section", { class: "custom-card animation-card" });
    cursor.append(
      h("h2", { text: this.bi("Эффект курсора", "Cursor effect") }),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "Частицы, шлейф или свечение следуют за указателем поверх интерфейса и отключаются вместе с анимациями или при уменьшении движения.",
          "Particles, a trail or a glow follow the pointer above the interface and switch off with animations or reduced motion.",
        ),
      }),
      this.settingRow(
        this.bi("Эффект", "Effect"),
        this.select(
          [
            ["none", this.bi("Нет", "None")],
            ["glow", this.bi("Свечение", "Glow")],
            ["trail", this.bi("Шлейф", "Trail")],
            ["particles", this.bi("Частицы", "Particles")],
            ["comet", this.bi("Комета", "Comet")],
            ["sparkle", this.bi("Искры", "Sparkles")],
            ["custom", this.bi("Свой CSS", "Custom CSS")],
          ],
          settings.cursorEffect,
          (value) => this.settings.set({ cursorEffect: value as Settings["cursorEffect"] }),
        ),
      ),
      this.settingRow(
        this.bi("Цвет", "Color"),
        (() => {
          const code = h("code", { text: settings.cursorEffectColor });
          const input = this.color(settings.cursorEffectColor, (value) => {
            code.textContent = value;
            this.settings.set({ cursorEffectColor: value });
          });
          return h("span", { class: "animation-color-value" }, input, code);
        })(),
      ),
      this.settingRow(
        this.bi("Размер", "Size"),
        this.range(settings.cursorEffectSize, 2, 24, (value) =>
          this.settings.set({ cursorEffectSize: value }),
        ),
      ),
      this.settingRow(
        this.bi("Плотность", "Density"),
        this.range(settings.cursorEffectDensity, 1, 10, (value) =>
          this.settings.set({ cursorEffectDensity: value }),
        ),
      ),
    );

    const windowCss = h("textarea", {
      class: "widget-builder-area animation-css",
      attrs: { rows: "12", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    windowCss.value = settings.customWindowCss;
    windowCss.addEventListener("change", () =>
      this.settings.set({ customWindowCss: windowCss.value }),
    );
    const cursorCss = h("textarea", {
      class: "widget-builder-area animation-css",
      attrs: { rows: "8", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    cursorCss.value = settings.customCursorCss;
    cursorCss.addEventListener("change", () =>
      this.settings.set({ customCursorCss: cursorCss.value }),
    );

    const windowTemplate = `.window.infinity-anim-open {
  animation: my-open var(--window-anim-duration, 280ms) var(--window-anim-easing, ease) both;
}
.window.infinity-anim-close {
  animation: my-close var(--window-anim-duration, 280ms) var(--window-anim-easing, ease) both;
}
.window.infinity-anim-minimize {
  animation: my-minimize var(--window-anim-duration, 280ms) var(--window-anim-easing, ease) both;
}
.window.infinity-anim-restore {
  animation: my-restore var(--window-anim-duration, 280ms) var(--window-anim-easing, ease) both;
}
.window.infinity-anim-drag {
  filter: saturate(1.12);
}
@keyframes my-open {
  from { opacity: 0; transform: perspective(900px) rotateY(-16deg) scale(.9); }
  to { opacity: 1; transform: none; }
}
@keyframes my-close {
  from { opacity: 1; transform: none; }
  to { opacity: 0; transform: perspective(900px) rotateY(20deg) scale(.86); }
}
@keyframes my-minimize {
  from { opacity: 1; transform: none; }
  to { opacity: 0; transform: translateY(40vh) scale(.12); }
}
@keyframes my-restore {
  from { opacity: 0; transform: scale(.3); }
  to { opacity: 1; transform: none; }
}`;
    const cursorTemplate = `.cursor-fx.cursor-fx-custom .cursor-fx-particle {
  border-radius: 2px;
  background: linear-gradient(135deg, #ff7ad9, #7aa2ff);
  box-shadow: 0 0 14px rgba(255, 122, 217, .7);
}`;
    const templateButton = (
      area: HTMLTextAreaElement,
      value: string,
      key: "customWindowCss" | "customCursorCss" | "customWindowJs",
      after?: () => void,
    ): HTMLElement =>
      h("button", {
        class: "secondary-button",
        text: this.bi("Вставить пример", "Insert example"),
        attrs: { type: "button" },
        on: {
          click: () => {
            area.value = value;
            this.settings.set({ [key]: value } as Partial<Settings>);
            after?.();
            this.onNotify?.(this.bi("Пример вставлен", "Example inserted"));
          },
        },
      });

    const custom = h("section", { class: "custom-card animation-card" });
    custom.append(
      h("h2", { text: this.bi("Свои CSS-анимации", "Custom CSS motion") }),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "Классы: .window.infinity-anim-open, .infinity-anim-close, .infinity-anim-minimize, .infinity-anim-restore, .infinity-anim-drag. Для курсора: .cursor-fx, .cursor-fx-particle.",
          "Classes: .window.infinity-anim-open, .infinity-anim-close, .infinity-anim-minimize, .infinity-anim-restore, .infinity-anim-drag. Cursor: .cursor-fx, .cursor-fx-particle.",
        ),
      }),
      this.settingRow(
        this.bi("CSS окон", "Window CSS"),
        h(
          "span",
          { class: "animation-css-wrap" },
          windowCss,
          templateButton(windowCss, windowTemplate, "customWindowCss"),
        ),
      ),
      this.settingRow(
        this.bi("CSS курсора", "Cursor CSS"),
        h(
          "span",
          { class: "animation-css-wrap" },
          cursorCss,
          templateButton(cursorCss, cursorTemplate, "customCursorCss"),
        ),
      ),
    );

    const jsArea = h("textarea", {
      class: "widget-builder-area animation-css",
      attrs: { rows: "14", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    jsArea.value = settings.customWindowJs;
    jsArea.addEventListener("change", () =>
      this.settings.set({ customWindowJs: jsArea.value }),
    );
    const jsToggle = this.checkbox(settings.customWindowJsEnabled, (value) =>
      this.settings.set({ customWindowJsEnabled: value }),
    );
    const jsTemplate = `function animate(element, phase, ctx) {
  const opening = phase === "open" || phase === "restore";
  const frames = opening
    ? [
        { opacity: 0, transform: "scale(.92) translateY(10px)", filter: "blur(6px)" },
        { opacity: 1, transform: "none", filter: "blur(0)" }
      ]
    : [
        { opacity: 1, transform: "none", filter: "blur(0)" },
        { opacity: 0, transform: "scale(.86) rotate(2deg)", filter: "blur(8px)" }
      ];
  // ctx.play() automatically calls ctx.done() for close/minimize.
  ctx.play(frames);
}`;
    const jsCheck = h("button", {
      class: "secondary-button",
      text: this.bi("Проверить", "Check"),
      attrs: { type: "button" },
      on: {
        click: () => {
          const result = validateCustomAnimation(jsArea.value);
          this.onNotify?.(
            result.ok
              ? this.bi("JS-анимация компилируется.", "Animation JS compiles.")
              : this.bi(`Ошибка JS-анимации: ${result.error}`, `Animation JS error: ${result.error}`),
          );
        },
      },
    });
    const jsCustom = h("section", { class: "custom-card animation-card" });
    jsCustom.append(
      h("h2", { text: this.bi("Своя JS-анимация", "Custom JS motion") }),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "Включённый JS заменяет выбранный эффект для открытия, закрытия, сворачивания и восстановления окон. Требует включённых анимаций и отключённого «уменьшить движение». Это настоящий код оболочки — запускайте только свой.",
          "Enabled JS replaces the selected preset for open, close, minimize and restore. It requires animations and reduced motion to be off. It runs inside the shell — only use code you trust.",
        ),
      }),
      this.settingRow(this.bi("Включить JS-анимацию", "Enable JS motion"), jsToggle),
      this.settingRow(
        this.bi("JS окон", "Window JS"),
        h(
          "span",
          { class: "animation-css-wrap" },
          jsArea,
          h(
            "span",
            { class: "animation-js-actions" },
            jsCheck,
            templateButton(jsArea, jsTemplate, "customWindowJs", () => {
              jsToggle.checked = true;
              this.settings.set({ customWindowJsEnabled: true });
            }),
          ),
        ),
      ),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "API: animate(element, phase, ctx), phase = open | close | minimize | restore. ctx.duration, ctx.easing, ctx.done(), ctx.play(frames, options).",
          "API: animate(element, phase, ctx), phase = open | close | minimize | restore. ctx.duration, ctx.easing, ctx.done(), ctx.play(frames, options).",
        ),
      }),
    );

    const developer = this.developerEnabled();
    return h(
      "div",
      { class: "animation-sections" },
      card,
      shaderCard,
      developer ? shaderLibrary : null,
      cursor,
      developer ? custom : null,
      developer ? jsCustom : null,
    );
  }

  private soundsSection(): HTMLElement {
    const settings = this.settings.get();
    const card = h("section", { class: "custom-card sound-card" });
    this.soundTester?.destroy();
    const tester = new ShellSounds();
    this.soundTester = tester;
    tester.setErrorReporter((message) => {
      this.onNotify?.(`${this.t("custom.soundsPlaybackFailed")}: ${message}`);
    });
    tester.applySettings(settings);
    const refreshTester = (): void => tester.applySettings(this.settings.get());

    const master = this.checkbox(settings.soundEnabled, (value) => {
      this.settings.set({ soundEnabled: value });
      refreshTester();
    });
    const volume = this.range(settings.soundVolume, 0, 100, (value) => {
      this.settings.set({ soundVolume: Math.round(value) });
      refreshTester();
    });

    const grid = h("div", { class: "sound-grid" });
    for (const event of SOUND_EVENTS) {
      const label = this.t(`custom.sound.event.${event}`);
      const current = settings.soundEvents[event];
      const hasCustom = settings.soundCustom[event] !== "";
      const select = this.select(
        SOUND_PRESETS.map((preset) => [
          preset,
          this.t(`custom.sound.preset.${preset}`),
        ] as [string, string]),
        current,
        (value) => {
          this.settings.set({
            soundEvents: {
              ...this.settings.get().soundEvents,
              [event]: value as SoundPreset,
            },
          });
          refreshTester();
        },
      );
      const file = h("input", {
        attrs: { type: "file", accept: "audio/*" },
        style: { display: "none" },
      }) as HTMLInputElement;
      const fileName = h("span", {
        class: "sound-file-name",
        text: this.t(hasCustom ? "custom.soundsCustomSet" : "custom.soundsNoCustom"),
      });
      const pick = h("button", {
        class: "secondary-button sound-pick",
        text: this.t("custom.soundsChoose"),
        attrs: { type: "button" },
        on: { click: () => file.click() },
      });
      const clear = h("button", {
        class: "text-button sound-clear",
        text: this.t("custom.soundsClear"),
        attrs: { type: "button" },
        on: {
          click: () => {
            this.settings.set({
              soundCustom: {
                ...this.settings.get().soundCustom,
                [event]: "",
              },
            });
            fileName.textContent = this.t("custom.soundsNoCustom");
            clear.hidden = true;
            refreshTester();
          },
        },
      });
      clear.hidden = !hasCustom;
      file.addEventListener("change", () => {
        const selected = file.files?.[0];
        file.value = "";
        if (selected === undefined) return;
        if (selected.size > 1_500_000) {
          this.onNotify?.(this.t("custom.soundsFileTooLarge"));
          return;
        }
        const reader = new FileReader();
        reader.addEventListener("load", () => {
          const data = typeof reader.result === "string" ? reader.result : "";
          if (!data.startsWith("data:")) {
            this.onNotify?.(this.t("custom.soundsFailed"));
            return;
          }
          this.settings.set({
            soundCustom: {
              ...this.settings.get().soundCustom,
              [event]: data,
            },
          });
          fileName.textContent = selected.name;
          clear.hidden = false;
          refreshTester();
        });
        reader.addEventListener("error", () => this.onNotify?.(this.t("custom.soundsFailed")));
        reader.readAsDataURL(selected);
      });
      const test = h("button", {
        class: "text-button sound-test",
        text: this.t("custom.soundsTest"),
        attrs: { type: "button" },
        on: {
          click: () => {
            refreshTester();
            void tester.preview(event as SoundEvent);
          },
        },
      });
      grid.append(
        h(
          "div",
          { class: "sound-event" },
          h(
            "div",
            { class: "sound-event-head" },
            h("b", { text: label }),
            test,
          ),
          h(
            "div",
            { class: "sound-event-controls" },
            select,
            pick,
            clear,
            fileName,
          ),
          file,
        ),
      );
    }

    card.append(
      h("h2", { text: this.t("custom.soundsTitle") }),
      h("p", { class: "design-gallery-hint", text: this.t("custom.soundsHint") }),
      this.settingRow(this.t("custom.soundsEnabled"), master),
      this.settingRow(this.t("custom.soundsVolume"), volume),
      grid,
      h("p", { class: "settings-note", text: this.t("custom.soundsNote") }),
    );
    return card;
  }

  private shaderLibraryCard(
    shaders: readonly CustomShader[],
    settings: Settings,
  ): HTMLElement {
    const card = h("section", { class: "custom-card animation-card shader-library" });
    const add = h("button", {
      class: "secondary-button",
      text: this.bi("Добавить шейдер", "Add shader"),
      attrs: { type: "button" },
      on: { click: () => this.openShaderEditor() },
    });
    card.append(
      h(
        "div",
        { class: "shader-library-head" },
        h("h2", { text: this.bi("Свои шейдеры", "Custom shaders") }),
        add,
      ),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "SkSL-программа выполняется на GPU в окне открытия или закрытия. Если движок её не скомпилирует, останется обычная CSS-анимация.",
          "An SkSL program runs on the GPU for window open or close. If the engine cannot compile it, the usual CSS animation remains.",
        ),
      }),
    );
    if (shaders.length === 0) {
      card.append(
        h("p", {
          class: "shader-library-empty",
          text: this.bi(
            "Пока нет своих шейдеров. Добавь первый — он появится в списках открытия и закрытия.",
            "No custom shaders yet. Add one and it appears in the open and close lists.",
          ),
        }),
      );
      return card;
    }
    const list = h("div", { class: "shader-library-list" });
    for (const shader of shaders) {
      const mesh =
        shader.mesh.kind === "grid"
          ? `${shader.mesh.columns}×${shader.mesh.rows}`
          : shader.mesh.kind === "instances"
            ? `${shader.mesh.count} inst`
            : this.bi("fragment", "fragment");
      const used: string[] = [];
      if (settings.shaderOpenEffect === shader.id) used.push(this.bi("открытие", "open"));
      if (settings.shaderCloseEffect === shader.id) used.push(this.bi("закрытие", "close"));
      list.append(
        h(
          "div",
          { class: "shader-library-row" },
          h(
            "div",
            { class: "shader-library-copy" },
            h("b", { text: shader.name }),
            h("code", { text: shader.id }),
            h("span", {
              class: "shader-library-meta",
              text: [mesh, shader.outset === "screen" ? "screen outset" : "", ...used]
                .filter((part) => part !== "")
                .join(" · "),
            }),
          ),
          h(
            "div",
            { class: "shader-library-actions" },
            h("button", {
              class: "secondary-button",
              text: this.bi("Изменить", "Edit"),
              attrs: { type: "button" },
              on: { click: () => this.openShaderEditor(shader.id) },
            }),
            h("button", {
              class: "text-button danger",
              text: this.bi("Удалить", "Delete"),
              attrs: { type: "button" },
              on: { click: () => this.deleteShader(shader) },
            }),
          ),
        ),
      );
    }
    card.append(list);
    return card;
  }

  private openShaderEditor(id?: string): void {
    const existingList = loadCustomShaders();
    const existing = id === undefined
      ? undefined
      : existingList.find((shader) => shader.id === id);
    const overlay = h("div", { class: "code-help-backdrop shader-editor-backdrop" });
    const dialog = h("div", { class: "code-help shader-editor" });
    const close = (): void => overlay.remove();
    const field = (label: string, control: HTMLElement, hint = ""): HTMLElement =>
      h(
        "label",
        { class: "shader-editor-field" },
        h("span", { class: "shader-editor-label", text: label }),
        control,
        hint === "" ? null : h("span", { class: "shader-editor-hint", text: hint }),
      );
    const nameInput = h("input", {
      class: "modal-input",
      attrs: {
        type: "text",
        value: existing?.name ?? "",
        placeholder: this.bi("Например, жидкое стекло", "For example, liquid glass"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const fragment = h("textarea", {
      class: "code-area shader-editor-code",
      attrs: { rows: "13", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    fragment.value = existing?.fragment ?? `uniform shader content;
uniform float2 size;
uniform float progress;

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  half4 c = content.eval(p);
  return half4(c.rgb, c.a * (1.0 - t));
}`;
    const vertex = h("textarea", {
      class: "code-area shader-editor-code",
      attrs: { rows: "8", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    vertex.value = existing?.vertex ?? "";
    const meshSelect = h("select", { class: "select" },
      h("option", { attrs: { value: "none" }, text: this.bi("Только fragment", "Fragment only") }),
      h("option", { attrs: { value: "grid" }, text: this.bi("Сетка", "Grid mesh") }),
      h("option", { attrs: { value: "instances" }, text: this.bi("Инстансы", "Instances") }),
    ) as HTMLSelectElement;
    const initialMesh = existing?.mesh ?? { kind: "none" as const };
    meshSelect.value = initialMesh.kind;
    const numberInput = (value: number): HTMLInputElement =>
      h("input", {
        class: "modal-input shader-editor-number",
        attrs: { type: "number", min: "1", max: "16384", value: String(value) },
      }) as HTMLInputElement;
    const columns = numberInput(initialMesh.kind === "grid" ? initialMesh.columns : 24);
    const rows = numberInput(initialMesh.kind === "grid" ? initialMesh.rows : 16);
    const instances = numberInput(initialMesh.kind === "instances" ? initialMesh.count : 256);
    const gridFields = h(
      "div",
      { class: "shader-editor-mesh" },
      h("span", { text: this.bi("Колонки", "Columns") }),
      columns,
      h("span", { text: this.bi("Строки", "Rows") }),
      rows,
    );
    const instanceFields = h(
      "div",
      { class: "shader-editor-mesh" },
      h("span", { text: this.bi("Количество", "Count") }),
      instances,
    );
    const syncMesh = (): void => {
      gridFields.hidden = meshSelect.value !== "grid";
      instanceFields.hidden = meshSelect.value !== "instances";
    };
    meshSelect.addEventListener("change", syncMesh);
    syncMesh();
    const outset = h("select", { class: "select" },
      h("option", { attrs: { value: "none" }, text: this.bi("Внутри элемента", "Inside the element") }),
      h("option", { attrs: { value: "screen" }, text: this.bi("На весь экран", "Across the screen") }),
    ) as HTMLSelectElement;
    outset.value = existing?.outset ?? "none";
    const useOpen = this.checkbox(
      existing !== undefined && this.settings.get().shaderOpenEffect === existing.id,
      () => undefined,
    );
    const useClose = this.checkbox(
      existing !== undefined && this.settings.get().shaderCloseEffect === existing.id,
      () => undefined,
    );
    const status = h("p", { class: "shader-editor-status", text: "" });
    const examples = h("div", { class: "shader-editor-templates" });
    const example = (label: string, run: () => void): void => {
      examples.append(
        h("button", {
          class: "text-button",
          text: label,
          attrs: { type: "button" },
          on: { click: run },
        }),
      );
    };
    example(this.bi("Пример fade", "Fade example"), () => {
      fragment.value = `uniform shader content;
uniform float2 size;
uniform float progress;

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  half4 c = content.eval(p);
  return half4(c.rgb, c.a * (1.0 - t));
}`;
      vertex.value = "";
      meshSelect.value = "none";
      syncMesh();
    });
    example(this.bi("Пример сетки", "Grid example"), () => {
      fragment.value = `uniform shader content;

float2 main(const Varyings v, out half4 color) {
  color = content.eval(v.uv);
  return v.uv;
}`;
      vertex.value = `uniform float2 size;
uniform float progress;

Varyings main(const Attributes a) {
  Varyings v;
  float t = clamp(progress, 0.0, 1.0);
  v.position = a.uv * size + float2(0.0, sin(a.uv.x * 18.0 + t * 6.0) * 8.0);
  v.uv = a.uv * size;
  v.data = float4(a.uv, t, 0.0);
  return v;
}`;
      meshSelect.value = "grid";
      columns.value = "24";
      rows.value = "16";
      syncMesh();
    });
    const save = h("button", {
      class: "primary-button",
      text: this.bi("Сохранить шейдер", "Save shader"),
      attrs: { type: "button" },
      on: {
        click: () => {
          const mesh: CustomShaderMesh =
            meshSelect.value === "grid"
              ? {
                  kind: "grid",
                  columns: Math.round(Number(columns.value)),
                  rows: Math.round(Number(rows.value)),
                }
              : meshSelect.value === "instances"
                ? { kind: "instances", count: Math.round(Number(instances.value)) }
                : { kind: "none" };
          const latest = loadCustomShaders();
          const result = createCustomShader(
            {
              name: nameInput.value,
              fragment: fragment.value,
              vertex: vertex.value,
              mesh,
              outset: outset.value === "screen" ? "screen" : "none",
            },
            latest,
            existing?.id,
          );
          if (!result.ok) {
            status.textContent = result.error;
            status.classList.add("error");
            return;
          }
          const value = result.value;
          const next = latest.some((shader) => shader.id === value.id)
            ? latest.map((shader) => (shader.id === value.id ? value : shader))
            : [...latest, value];
          if (!saveCustomShaders(next)) {
            status.textContent = this.bi(
              "Не удалось сохранить шейдеры в localStorage.",
              "Could not save the shaders to localStorage.",
            );
            status.classList.add("error");
            return;
          }
          const current = this.settings.get();
          const patch: Partial<Settings> = {};
          if (useOpen.checked) {
            patch.shaderOpenEffect = value.id as Settings["shaderOpenEffect"];
          } else if (current.shaderOpenEffect === value.id) {
            patch.shaderOpenEffect = "dissolve";
          }
          if (useClose.checked) {
            patch.shaderCloseEffect = value.id as Settings["shaderCloseEffect"];
          } else if (current.shaderCloseEffect === value.id) {
            patch.shaderCloseEffect = "smoke";
          }
          if (Object.keys(patch).length > 0) this.settings.set(patch);
          notifyCustomShadersChanged();
          this.onNotify?.(
            this.bi("Шейдер сохранён", "Shader saved"),
          );
          close();
          this.renderContent();
        },
      },
    });
    const actions = h(
      "div",
      { class: "shader-editor-actions" },
      h("button", {
        class: "text-button",
        text: this.bi("Отмена", "Cancel"),
        attrs: { type: "button" },
        on: { click: close },
      }),
      save,
    );
    dialog.append(
      h(
        "div",
        { class: "popover-head" },
        h("h2", {
          text: existing === undefined
            ? this.bi("Новый шейдер", "New shader")
            : this.bi("Изменить шейдер", "Edit shader"),
        }),
        h("button", {
          class: "icon-button",
          text: "×",
          attrs: { "aria-label": this.bi("Закрыть", "Close") },
          on: { click: close },
        }),
      ),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Доступны content (пиксели элемента), size, progress; для сетки — vertex с Varyings. Код компилирует движок, ошибки уходят в консоль и включают CSS-fallback.",
          "Available: content (the element's pixels), size, progress; for a mesh, a vertex program with Varyings. The engine compiles it; failures go to the console and use the CSS fallback.",
        ),
      }),
      field(this.bi("Название", "Name"), nameInput),
      field(this.bi("Fragment SkSL", "Fragment SkSL"), fragment),
      examples,
      field(this.bi("Vertex SkSL (необязательно)", "Vertex SkSL (optional)"), vertex),
      h(
        "div",
        { class: "shader-editor-row" },
        field(this.bi("Меш", "Mesh"), meshSelect),
        field(this.bi("Outset", "Outset"), outset),
      ),
      gridFields,
      instanceFields,
      h(
        "div",
        { class: "shader-editor-assign" },
        h("label", { class: "rule-toggle" }, useOpen, h("span", { text: this.bi("Открытие окна", "Window open") })),
        h("label", { class: "rule-toggle" }, useClose, h("span", { text: this.bi("Закрытие окна", "Window close") })),
      ),
      status,
      actions,
    );
    overlay.append(dialog);
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) close();
    });
    this.host.append(overlay);
    queueMicrotask(() => nameInput.focus());
  }

  private deleteShader(shader: CustomShader): void {
    void this.modal.confirm({
      title: this.bi("Удалить шейдер?", "Delete shader?"),
      message: shader.name,
      detail: this.bi(
        "Окна и панели, которые его используют, вернутся к стандартному эффекту.",
        "Windows and surfaces that use it return to the default effect.",
      ),
      confirmText: this.bi("Удалить", "Delete"),
      cancelText: this.bi("Отмена", "Cancel"),
      danger: true,
    }).then((confirmed) => {
      if (!confirmed) return;
      deleteCustomShader(shader.id);
      const current = this.settings.get();
      const patch: Partial<Settings> = {};
      if (current.shaderOpenEffect === shader.id) patch.shaderOpenEffect = "dissolve";
      if (current.shaderCloseEffect === shader.id) patch.shaderCloseEffect = "smoke";
      if (current.shaderFrostEffect === shader.id) {
        patch.shaderFrost = false;
        patch.shaderFrostEffect = "frost";
      }
      if (current.shaderOverviewEffect === shader.id) {
        patch.shaderOverviewDepth = false;
        patch.shaderOverviewEffect = "depth-of-field";
      }
      if (current.shaderThemeEffect === shader.id) {
        patch.shaderThemeWipe = false;
        patch.shaderThemeEffect = "theme-wipe";
      }
      if (current.shaderWorkspaceEffect === shader.id) {
        patch.shaderWorkspaceEffect = "none";
      }
      if (Object.keys(patch).length > 0) this.settings.set(patch);
      notifyCustomShadersChanged();
      this.onNotify?.(this.bi("Шейдер удалён", "Shader deleted"));
      this.renderContent();
    });
  }

  private designPreview(design: ShellDesign): HTMLElement {
    const stage = h("div", {
      class: `design-card-preview dp-stage shell-design-${design.id}`,
      dataset: {
        shellDesign: design.id,
        theme: design.appearance ?? (design.dark === false ? "light" : "dark"),
      },
      attrs: { "aria-hidden": "true" },
    });
    const panel = h(
      "div",
      { class: "dp-panel" },
      h("span", { class: "dp-logo" }),
      h("span", { class: "dp-nav" }),
      h("span", { class: "dp-spacer" }),
      h("span", { class: "dp-tray" }),
      h("span", { class: "dp-clock" }),
    );
    const window = h(
      "div",
      { class: "dp-window" },
      h(
        "div",
        { class: "dp-window-bar" },
        h("span", { class: "dp-lights" }, h("i"), h("i"), h("i")),
        h("span", { class: "dp-titleline" }),
        h("span", { class: "dp-window-actions" }, h("i"), h("i"), h("i")),
      ),
      h(
        "div",
        { class: "dp-window-body" },
        h("span"),
        h("span"),
        h("span"),
      ),
    );
    const launcher = h(
      "div",
      { class: "dp-launcher" },
      h("div", { class: "dp-search" }),
      h("div", { class: "dp-tiles" }, ...Array.from({ length: 6 }, () => h("i"))),
    );
    const dock = h("div", { class: "dp-dock" }, ...Array.from({ length: 6 }, () => h("i")));
    stage.append(panel, window, launcher, dock);
    return stage;
  }

  private selectShellDesign(card: HTMLElement, id: Settings["shellDesign"]): void {
    applyShellDesignOnShell(this.element, id);
    for (const button of this.element?.querySelectorAll<HTMLElement>(".design-card") ?? []) {
      const active = button === card || button.dataset.design === id;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    this.settings.set({
      ...this.designThemePatch(id),
      shellDesign: id,
      panelDesign: "inherit",
      dockDesign: "inherit",
      launcherDesign: "inherit",
      windowDesign: "inherit",
      extraPanels: [],
      extraDocks: [],
      manualUi: [],
      wallpaperCustom: false,
      wallpaperMode: "builtin",
    });
    this.renderContent();
  }

  private definitionRow(definition: Definition): HTMLElement {
    const locked = this.designLocks(definition.key);
    const row = h("div", { class: "custom-row" });
    const label = h("div", { class: "custom-label", text: this.t(definition.labelKey) });
    if (locked) {
      label.append(this.lockBadge());
    }
    row.append(label);
    const control = h("div", { class: "custom-control" });
    const value = this.settings.get()[definition.key] as unknown;
    switch (definition.kind) {
      case "toggle": {
        const enabled = value === true;
        const button = h(
          "button",
          {
            class: `switch ${enabled ? "on" : ""}`,
            attrs: { role: "switch", "aria-checked": String(enabled) },
            on: {
              click: () => {
                const next = !(this.settings.get()[definition.key] as boolean);
                this.settings.set({ [definition.key]: next } as Partial<Settings>);
                button.classList.toggle("on", next);
                button.setAttribute("aria-checked", String(next));
              },
            },
          },
          h("span", { class: "switch-knob" }),
        );
        control.append(button);
        break;
      }
      case "range": {
        const factor = definition.factor ?? 1;
        const min = definition.min ?? 0;
        const max = definition.max ?? 100;
        const step = definition.step ?? 1;
        const shown = Math.round((value as number) * factor);
        const suffix =
          definition.unit === "px"
            ? " px"
            : definition.unit === "%"
              ? "%"
              : definition.unit === "s"
                ? " s"
                : definition.unit === "ms"
                  ? " ms"
                  : "";
        const input = h("input", {
          class: "slider",
          attrs: {
            type: "range",
            min: String(min),
            max: String(max),
            step: String(step),
            value: String(shown),
            "aria-label": this.t(definition.labelKey),
          },
        }) as HTMLInputElement;
        const output = h("span", {
          class: "custom-value",
          text: `${shown}${suffix}`,
        });
        input.addEventListener("input", () => {
          const next = Number(input.value) / factor;
          output.textContent = `${input.value}${suffix}`;
          this.settings.set({ [definition.key]: definition.key === "workspaces" || definition.key === "overviewColumns" || definition.key === "launcherColumns" || definition.key === "notificationMax" || definition.key === "launcherIconSize" ? Math.round(next) : next } as Partial<Settings>);
        });
        control.append(input, output);
        break;
      }
      case "select": {
        const select = h("select", { class: "select" }) as HTMLSelectElement;
        const options =
          definition.key === "themeMode" && this.designOverridesLook()
            ? (definition.options ?? []).filter(([optionValue]) => optionValue !== "custom")
            : definition.options ?? [];
        for (const [optionValue, labelKey] of options) {
          const option = h("option", {
            text: labelKey.startsWith("custom.") ? this.t(labelKey) : labelKey,
            attrs: { value: optionValue },
          }) as HTMLOptionElement;
          if (optionValue === value) option.selected = true;
          select.append(option);
        }
        select.addEventListener("change", () => {
          if (definition.key === "wallpaper") {
            this.settings.set({
              wallpaper: select.value as Settings["wallpaper"],
              wallpaperMode: "builtin",
              wallpaperCustom: true,
            });
          } else {
            this.settings.set({ [definition.key]: select.value } as Partial<Settings>);
          }
          if (definition.key === "themeMode" || definition.key === "wallpaper") this.render();
        });
        control.append(select);
        break;
      }
      case "color": {
        const input = h("input", {
          class: "color-input",
          attrs: { type: "color", value: String(value), "aria-label": this.t(definition.labelKey) },
        }) as HTMLInputElement;
        const text = h("code", { text: String(value) });
        input.addEventListener("input", () => {
          this.settings.set({ [definition.key]: input.value } as Partial<Settings>);
          text.textContent = input.value;
        });
        control.append(input, text);
        break;
      }
    }
    row.append(control);
    if (locked) {
      row.classList.add("design-locked");
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.setAttribute("aria-label", this.t(definition.labelKey));
      row.setAttribute("aria-disabled", "true");
      row.title = this.bi(
        "Этот параметр задаётся активным дизайном",
        "This option is supplied by the active design",
      );
      control.style.pointerEvents = "none";
      for (const item of control.querySelectorAll<HTMLElement>("input, select, button, textarea")) {
        item.tabIndex = -1;
      }
      const explain = (event: Event): void => {
        event.preventDefault();
        event.stopPropagation();
        void this.showDesignLockNotice(definition.key);
      };
      row.addEventListener("click", explain, true);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") explain(event);
      });
    }
    return row;
  }

  private resetSection(section: SectionId): void {
    const patch: Record<string, unknown> = {};
    const sectionDefinitions = DEFINITIONS.filter((item) => item.section === section);
    for (const definition of sectionDefinitions.filter((item) => !this.designLocks(item.key))) {
      patch[definition.key] = DEFAULT_SETTINGS[definition.key];
    }
    if (section === "appearance") {
      patch.wallpaperMode = "builtin";
      patch.wallpaperImage = "";
      patch.wallpaperFolder = DEFAULT_SETTINGS.wallpaperFolder;
      patch.wallpaperCustom = false;
    }
    if (section === "lock") {
      patch.lockDesign = DEFAULT_SETTINGS.lockDesign;
      patch.lockThemeId = "";
    }
    if (section === "sounds") {
      patch.soundEnabled = DEFAULT_SETTINGS.soundEnabled;
      patch.soundVolume = DEFAULT_SETTINGS.soundVolume;
      patch.soundEvents = { ...DEFAULT_SETTINGS.soundEvents };
      patch.soundCustom = { ...DEFAULT_SETTINGS.soundCustom };
    }
    const manualUi = this.settings.get().manualUi.filter(
      (key) => !(key in patch) && !sectionDefinitions.some((item) => item.key === key),
    );
    this.settings.set({ ...patch, manualUi } as Partial<Settings>);
    this.render();
    this.onNotify?.(this.t("custom.resetSectionDone"));
  }

  private lockSearchMatches(query: string): boolean {
    if (query === "") return true;
    const label = this.bi(
      "темы из конструктора блокировки сохранённые темы",
      "constructor themes saved lock themes",
    ).toLowerCase();
    if (label.includes(query)) return true;
    return readConstructorThemes("lock").some((theme) => theme.name.toLowerCase().includes(query));
  }

  private lockDesignSection(): HTMLElement {
    const settings = this.settings.get();
    const current = settings.lockDesign;
    const customThemeId = settings.lockThemeId;
    const savedThemes = readConstructorThemes("lock");
    const hasCustomTheme = savedThemes.some((theme) => theme.id === customThemeId);
    const card = h("section", { class: "custom-card lock-design-card" });
    const gallery = h("div", {
      class: "design-gallery lock-design-gallery",
      attrs: { role: "group", "aria-label": this.t("custom.lockDesign") },
    });

    for (const design of LOCK_DESIGN_META) {
      const selected = design.id === current && !hasCustomTheme;
      const modified = selected && lockDesignModified(settings, design.id);
      const name = this.bi(design.nameRu, design.nameEn);

      const preview = h(
        "div",
        {
          class: `lock-design-preview is-${design.id}`,
          attrs: { "aria-hidden": "true" },
        },
        h("span", { class: "ldp-clock", text: "09:41" }),
        h("span", { class: "ldp-date", text: "InfinityOS" }),
        design.id === "aurora"
          ? h("span", { class: "ldp-widgets" }, h("i"), h("i"), h("i"))
          : null,
        h(
          "span",
          { class: "ldp-form" },
          h("span", { class: "ldp-field" }),
          h("span", { class: "ldp-submit" }),
        ),
      );

      gallery.append(
        h(
          "button",
          {
            class: `design-card lock-design-option ${selected ? "active" : ""}`.trim(),
            attrs: {
              type: "button",
              "aria-pressed": String(selected),
              "data-lock-design-option": design.id,
            },
            on: { click: () => this.applyLockDesign(design.id) },
          },
          preview,
          h(
            "span",
            { class: "design-card-head" },
            h("span", {
              class: "design-card-swatch",
              style: `--card-accent:${design.accent};`,
            }),
            h("span", { class: "design-card-name", text: name }),
          ),
          h("span", {
            class: "design-card-desc",
            text: this.bi(design.descriptionRu, design.descriptionEn),
          }),
          modified
            ? h("span", {
                class: "lock-design-modified",
                text: this.t("custom.lockDesignModified"),
              })
            : null,
        ),
      );
    }

    card.append(
      h("h2", { text: this.t("custom.lockDesign") }),
      h("p", { class: "settings-note", text: this.t("custom.lockDesignHint") }),
      gallery,
      this.constructorThemesGallery("lock"),
      h(
        "div",
        { class: "lock-design-foot" },
        h("span", { text: this.bi("Текущий стиль", "Current style") }),
        h("button", {
          class: "text-button",
          text: this.t("custom.lockDesignReset"),
          on: { click: () => this.applyLockDesign("infinity") },
        }),
      ),
    );
    return card;
  }

  private applyLockDesign(id: LockDesignId): void {
    const design = lockDesignById(id);
    this.settings.set({ ...design.patch, lockDesign: id, lockThemeId: "" });
    this.onNotify?.(
      `${this.t("custom.lockDesignApplied")}: ${this.bi(design.nameRu, design.nameEn)}`,
    );
    this.renderContent();
  }

  private constructorThemesGallery(where: "lock" | "design"): HTMLElement {
    const themes = readConstructorThemes("lock");
    const wrap = h("section", {
      class: `constructor-themes ${where === "design" ? "design-gallery-card" : ""}`.trim(),
    });
    wrap.append(
      h(
        "div",
        { class: "constructor-themes-head" },
        h("h3", { text: this.bi("Темы из конструктора", "Constructor themes") }),
        h("span", {
          class: "settings-note",
          text: this.bi(
            "Сохраняются в конструкторе на вкладке «Блокировка».",
            "Saved in the constructor’s Lock tab.",
          ),
        }),
      ),
    );
    if (themes.length === 0) {
      wrap.append(
        h("p", {
          class: "custom-empty",
          text: this.bi(
            "Пока нет сохранённых тем. Откройте конструктор, выберите «Блокировка» и нажмите «Сохранить тему».",
            "No saved themes yet. Open the constructor, choose Lock and use Save theme.",
          ),
        }),
      );
      return wrap;
    }
    const gallery = h("div", { class: "design-gallery lock-theme-gallery" });
    const settings = this.settings.get();
    for (const theme of themes) {
      const selected = settings.lockThemeId === theme.id;
      const modified =
        selected &&
        theme.lock !== undefined &&
        !Object.entries(theme.lock).every(
          ([key, value]) => (settings as unknown as Record<string, unknown>)[key] === value,
        );
      const lock = theme.lock;
      const design = theme.design ?? "infinity";
      const background =
        lock?.lockBackground === "dark"
          ? "linear-gradient(160deg,#05070c,#0b0f18)"
          : lock?.lockBackground === "accent"
            ? "radial-gradient(72% 80% at 24% 26%,rgba(122,162,255,0.5),transparent 62%),linear-gradient(145deg,#0a1224,#0b1020)"
            : "radial-gradient(70% 70% at 76% 22%,rgba(255,157,122,0.2),transparent 62%),linear-gradient(145deg,#101b31,#0a1120)";
      const showClock = lock?.lockShowClock !== false;
      const showDate = lock?.lockShowDate !== false;
      const showWidgets = lock?.lockShowWidgets !== false;
      const preview = h(
        "div",
        {
          class: `lock-design-preview is-${design} is-custom`,
          style: `background:${background};`,
          attrs: { "aria-hidden": "true" },
        },
        showClock ? h("span", { class: "ldp-clock", text: "09:41" }) : null,
        showDate ? h("span", { class: "ldp-date", text: this.bi("Экран блокировки", "Lock screen") }) : null,
        showWidgets ? h("span", { class: "ldp-widgets" }, h("i"), h("i"), h("i")) : null,
        h(
          "span",
          { class: "ldp-form" },
          h("span", { class: "ldp-field" }),
          h("span", { class: "ldp-submit" }),
        ),
      );
      const applyButton = h(
        "button",
        {
          class: `lock-theme-apply ${selected ? "active" : ""}`.trim(),
          attrs: {
            type: "button",
            "aria-pressed": String(selected),
            title: this.bi("Применить тему блокировки", "Apply the lock theme"),
          },
          on: { click: () => this.applyConstructorTheme(theme) },
        },
        preview,
        h(
          "span",
          { class: "design-card-head" },
          h("span", {
            class: "design-card-swatch",
            style: "background:linear-gradient(135deg,#7aa2ff,#ffb39d);",
          }),
          h("span", { class: "design-card-name", text: theme.name }),
        ),
        h("span", {
          class: "design-card-desc",
          text: lock === undefined
            ? this.bi("Тема блокировки из конструктора", "Lock theme from the constructor")
            : this.bi(
                `${lock.lockLayout === "split" ? "часы слева, виджеты справа" : "по центру"} · blur ${lock.lockBlur} · dim ${lock.lockDim}`,
                `${lock.lockLayout === "split" ? "clock left, widgets right" : "centered"} · blur ${lock.lockBlur} · dim ${lock.lockDim}`,
              ),
        }),
        selected
          ? h("span", {
              class: "lock-design-modified",
              text: modified ? this.bi("Изменена", "Modified") : this.bi("Применена", "Applied"),
            })
          : null,
      );
      const remove = h("button", {
        class: "lock-theme-delete",
        attrs: {
          type: "button",
          title: this.bi("Удалить тему", "Delete theme"),
          "aria-label": this.bi("Удалить тему", "Delete theme"),
        },
        on: {
          click: (event) => {
            event.stopPropagation();
            if (!window.confirm(this.bi(`Удалить тему «${theme.name}»?`, `Delete “${theme.name}”?`))) return;
            if (!deleteConstructorTheme(theme.id)) {
              this.onNotify?.(this.bi("Не удалось удалить тему", "Could not delete the theme"));
              return;
            }
            if (this.settings.get().lockThemeId === theme.id) {
              this.settings.set({ lockThemeId: "", lockDesign: DEFAULT_SETTINGS.lockDesign });
            }
            this.onNotify?.(this.bi("Тема удалена", "Theme deleted"));
            this.renderContent();
          },
        },
      });
      remove.append(icon("trash", 13));
      const card = h("div", { class: "lock-theme-card" }, applyButton, remove);
      gallery.append(card);
    }
    wrap.append(gallery);
    return wrap;
  }

  private applyConstructorTheme(theme: SavedConstructorTheme): void {
    const lock = theme.lock ?? {};
    this.settings.set({
      ...lock,
      lockDesign: theme.design ?? "infinity",
      lockThemeId: theme.id,
    });
    this.onNotify?.(
      `${this.t("custom.lockDesignApplied")}: ${theme.name}`,
    );
    this.renderContent();
  }

  private lockContentSection(): HTMLElement {
    const allowed = [
      "calendar",
      "notes",
      "quickNote",
      "system",
      "media",
      "battery",
      "network",
    ] as const;
    const card = h("section", { class: "custom-card" });
    const title = h("input", {
      class: "custom-text-input",
      attrs: {
        type: "text",
        maxlength: "40",
        value: this.settings.get().lockTitle,
        "aria-label": this.t("custom.lockTitle"),
      },
    }) as HTMLInputElement;
    title.addEventListener("change", () => {
      const value = title.value.trim();
      this.settings.set({ lockTitle: value === "" ? "InfinityOS" : value.slice(0, 40) });
      title.value = this.settings.get().lockTitle;
    });
    const list = h("div", { class: "custom-lock-widgets" });
    const renderList = (): void => {
      const current = this.settings.get().lockWidgets;
      const enabled = allowed.filter((id) => current.includes(id));
      const ordered = [
        ...enabled,
        ...allowed.filter((id) => !enabled.includes(id)),
      ];
      replace(
        list,
        ...ordered.map((id) => {
          const index = current.indexOf(id);
          const on = index >= 0;
          const toggle = h(
            "button",
            {
              class: `switch ${on ? "on" : ""}`,
              attrs: {
                role: "switch",
                "aria-checked": String(on),
                "aria-label": this.t(`custom.lock.widget.${id}`),
              },
              on: {
                click: () => {
                  const next = this.settings.get().lockWidgets.filter((item) => item !== id);
                  if (!on) next.push(id);
                  this.settings.set({ lockWidgets: next });
                  renderList();
                },
              },
            },
            h("span", { class: "switch-knob" }),
          );
          const move = (delta: number): void => {
            const next = [...this.settings.get().lockWidgets];
            const from = next.indexOf(id);
            const to = from + delta;
            if (from < 0 || to < 0 || to >= next.length) return;
            const first = next[from];
            const second = next[to];
            if (first === undefined || second === undefined) return;
            next[from] = second;
            next[to] = first;
            this.settings.set({ lockWidgets: next });
            renderList();
          };
          const up = h("button", {
            class: "custom-move-button",
            text: "↑",
            attrs: { type: "button", title: "↑", "aria-label": "↑", disabled: !on || index <= 0 ? "true" : undefined },
            on: { click: () => move(-1) },
          });
          const down = h("button", {
            class: "custom-move-button",
            text: "↓",
            attrs: {
              type: "button",
              title: "↓",
              "aria-label": "↓",
              disabled: !on || index < 0 || index >= enabled.length - 1 ? "true" : undefined,
            },
            on: { click: () => move(1) },
          });
          return h(
            "div",
            { class: "custom-row custom-lock-widget" },
            h("div", { class: "custom-label", text: this.t(`custom.lock.widget.${id}`) }),
            h("div", { class: "custom-control" }, up, down, toggle),
          );
        }),
      );
    };
    renderList();
    card.append(
      h("h2", { text: this.t("custom.lockWidgetsTitle") }),
      h("p", { class: "settings-note", text: this.t("custom.lockWidgetsHint") }),
      h("div", { class: "custom-row" }, h("div", { class: "custom-label", text: this.t("custom.lockTitle") }), h("div", { class: "custom-control" }, title)),
      list,
    );
    return card;
  }

  private popoversSection(): HTMLElement {
    const settings = this.settings.get();
    const update = (patch: Partial<Settings>): void => {
      this.settings.set({ popoverCustom: true, ...patch });
    };
    const presets: readonly [string, Partial<Settings>][] = [
      [
        this.bi("Стекло", "Glass"),
        {
          popoverOpacity: 92,
          popoverBlur: 32,
          popoverTint: "#10141f",
          popoverRadius: 22,
          popoverBorderWidth: 1,
          popoverBorderColor: "#2a3348",
          popoverShadow: 60,
          popoverGap: 10,
          popoverMaxWidth: 520,
        },
      ],
      [
        this.bi("Плотный", "Solid"),
        {
          popoverOpacity: 100,
          popoverBlur: 0,
          popoverTint: "#0d1119",
          popoverRadius: 14,
          popoverBorderWidth: 1,
          popoverBorderColor: "#334158",
          popoverShadow: 72,
          popoverGap: 8,
          popoverMaxWidth: 480,
        },
      ],
      [
        this.bi("Мягкий", "Soft"),
        {
          popoverOpacity: 78,
          popoverBlur: 18,
          popoverTint: "#1a2233",
          popoverRadius: 28,
          popoverBorderWidth: 1,
          popoverBorderColor: "#51627f",
          popoverShadow: 34,
          popoverGap: 14,
          popoverMaxWidth: 440,
        },
      ],
    ];
    const presetRow = h("div", { class: "custom-preset-row" });
    for (const [label, patch] of presets) {
      presetRow.append(
        h("button", {
          class: "secondary-button",
          text: label,
          attrs: { type: "button" },
          on: {
            click: () => {
              update(patch);
              this.render();
            },
          },
        }),
      );
    }
    const custom = this.companionSwitch(
      settings.popoverCustom,
      (value) => {
        this.settings.set({ popoverCustom: value });
        this.render();
      },
      this.bi("Свои настройки поповеров", "Custom popover styling"),
    );
    return h(
      "div",
      { class: "custom-controls" },
      h(
        "section",
        { class: "custom-card" },
        h("h2", { text: this.bi("Поповеры", "Popovers") }),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Общий стеклянный слой для центра управления, календаря, уведомлений, сети, громкости и остальных поповеров.",
            "A shared glass layer for Control Center, calendar, notifications, network, volume and every other popover.",
          ),
        }),
        this.settingRow(this.bi("Включить свои настройки", "Enable custom styling"), custom),
        presetRow,
        this.settingRow(
          this.bi("Положение", "Position"),
          this.select(
            [
              ["anchored", this.bi("У кнопки панели", "At the panel button")],
              ["center", this.bi("По центру экрана", "Center of the screen")],
              ["top-left", this.bi("Сверху слева", "Top left")],
              ["top-center", this.bi("Сверху по центру", "Top center")],
              ["top-right", this.bi("Сверху справа", "Top right")],
              ["bottom-left", this.bi("Снизу слева", "Bottom left")],
              ["bottom-center", this.bi("Снизу по центру", "Bottom center")],
              ["bottom-right", this.bi("Снизу справа", "Bottom right")],
            ],
            settings.popoverPlacement,
            (value) =>
              update({ popoverPlacement: value as Settings["popoverPlacement"] }),
          ),
        ),
        this.settingRow(
          this.bi("Смещение по X, px", "Horizontal offset, px"),
          this.range(settings.popoverOffsetX, -200, 200, (value) =>
            update({ popoverOffsetX: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Смещение по Y, px", "Vertical offset, px"),
          this.range(settings.popoverOffsetY, -200, 200, (value) =>
            update({ popoverOffsetY: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Максимальная ширина", "Maximum width"),
          this.range(settings.popoverMaxWidth, 240, 900, (value) =>
            update({ popoverMaxWidth: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Максимальная высота", "Maximum height"),
          this.range(settings.popoverMaxHeight, 240, 900, (value) =>
            update({ popoverMaxHeight: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Радиус", "Radius"),
          this.range(settings.popoverRadius, 0, 40, (value) =>
            update({ popoverRadius: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Прозрачность", "Opacity"),
          this.range(settings.popoverOpacity, 20, 100, (value) =>
            update({ popoverOpacity: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Размытие", "Blur"),
          this.range(settings.popoverBlur, 0, 64, (value) =>
            update({ popoverBlur: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Насыщенность", "Saturation"),
          this.range(Math.round(settings.popoverSaturation * 100), 100, 200, (value) =>
            update({ popoverSaturation: value / 100 }),
          ),
        ),
        this.settingRow(
          this.bi("Цвет стекла", "Glass tint"),
          this.color(settings.popoverTint, (value) => update({ popoverTint: value })),
        ),
        this.settingRow(
          this.bi("Толщина рамки", "Border width"),
          this.range(settings.popoverBorderWidth, 0, 4, (value) =>
            update({ popoverBorderWidth: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Цвет рамки", "Border colour"),
          this.color(settings.popoverBorderColor, (value) =>
            update({ popoverBorderColor: value }),
          ),
        ),
        this.settingRow(
          this.bi("Тень", "Shadow"),
          this.range(settings.popoverShadow, 0, 100, (value) =>
            update({ popoverShadow: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Отступ от панели", "Distance from the panel"),
          this.range(settings.popoverGap, 0, 80, (value) =>
            update({ popoverGap: Math.round(value) }),
          ),
        ),
        this.settingRow(
          this.bi("Анимация появления", "Opening animation"),
          this.companionSwitch(
            settings.popoverAnimation,
            (value) => this.settings.set({ popoverAnimation: value }),
          ),
        ),
        this.settingRow(
          this.bi("Длительность анимации, ms", "Animation duration, ms"),
          this.range(settings.popoverAnimationDuration, 60, 400, (value) =>
            update({ popoverAnimationDuration: Math.round(value) }),
          ),
        ),
      ),
    );
  }

  private controlCenterSection(): HTMLElement {
    const groups: readonly {
      title: string;
      items: readonly (readonly [string, string])[];
    }[] = [
      {
        title: "custom.controlQuick",
        items: [
          ["wifi", "control.wifi"],
          ["bluetooth", "control.bluetooth"],
          ["theme", "control.theme"],
          ["lock", "control.lock"],
          ["dnd", "control.dnd"],
          ["nightLight", "control.nightLight"],
        ],
      },
      {
        title: "custom.controlSliders",
        items: [
          ["volume", "control.volume"],
          ["brightness", "control.brightness"],
        ],
      },
      {
        title: "custom.controlButtons",
        items: [
          ["notes", "control.notes"],
          ["agent", "control.miniAgent"],
          ["quickNote", "control.quickNote"],
          ["settings", "control.settings"],
          ["system", "control.system"],
          ["screenshot", "control.screenshot"],
          ["screenshotRegion", "control.screenshotRegion"],
          ["record", "control.record"],
          ["keyboard", "control.keyboard"],
          ["clipboard", "clipboard.title"],
          ["power", "control.power"],
        ],
      },
    ];
    const toggle = (id: string, labelKey: string): HTMLElement => {
      const hidden = this.settings.get().controlCenterHidden.includes(id);
      const visible = !hidden;
      const button = h(
        "button",
        {
          class: `switch ${visible ? "on" : ""}`,
          attrs: {
            role: "switch",
            "aria-checked": String(visible),
            "aria-label": this.t(labelKey),
          },
          on: {
            click: () => {
              const next = new Set(this.settings.get().controlCenterHidden);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              this.settings.set({ controlCenterHidden: [...next] });
              const enabled = !next.has(id);
              button.classList.toggle("on", enabled);
              button.setAttribute("aria-checked", String(enabled));
            },
          },
        },
        h("span", { class: "switch-knob" }),
      );
      return h(
        "div",
        { class: "custom-row" },
        h("div", { class: "custom-label", text: this.t(labelKey) }),
        h("div", { class: "custom-control" }, button),
      );
    };
    return h(
      "div",
      { class: "custom-controls" },
      h("p", { class: "settings-note", text: this.t("custom.controlHint") }),
      ...groups.map((group) =>
        h(
          "section",
          { class: "custom-card" },
          h("h2", { text: this.t(group.title) }),
          ...group.items.map(([id, labelKey]) => toggle(id, labelKey)),
        ),
      ),
      h(
        "div",
        { class: "custom-section-actions" },
        h("button", {
          class: "secondary-button",
          text: this.t("custom.controlShowAll"),
          on: {
            click: () => {
              this.settings.set({ controlCenterHidden: [] });
              this.render();
            },
          },
        }),
      ),
    );
  }

  private inspectorSection(): HTMLElement {
    const state = readInspectorState();
    const count = Object.keys(state.rules).length;
    const hostReady = this.onOpenInspector !== undefined;
    const section = h("section", { class: "custom-card inspector-cta-card" });
    const launch = h("button", {
      class: `primary-button inspector-cta-button ${hostReady ? "" : "is-disabled"}`,
      attrs: { disabled: hostReady ? undefined : "true" },
      on: {
        click: () => {
          if (this.onOpenInspector === undefined) return;
          this.onOpenInspector();
          this.onNotify?.(this.bi("Режим редактирования включён", "Edit mode enabled"));
        },
      },
    });
    launch.append(
      icon("pointer", 17),
      h("span", { text: this.bi("Включить режим редактирования", "Enable edit mode") }),
    );
    const constructorReady = this.onOpenConstructor !== undefined;
    const constructorLaunch = h("button", {
      class: `secondary-button inspector-constructor-button ${constructorReady ? "" : "is-disabled"}`,
      attrs: { disabled: constructorReady ? undefined : "true" },
      on: {
        click: () => {
          if (this.onOpenConstructor === undefined) return;
          this.onOpenConstructor();
        },
      },
    });
    constructorLaunch.append(
      icon("layers", 17),
      h("span", { text: this.bi("Открыть конструктор оболочки", "Open shell constructor") }),
    );

    section.append(
      h(
        "div",
        { class: "inspector-cta" },
        h("span", { class: "inspector-cta-orb" }),
        h(
          "div",
          { class: "inspector-cta-copy" },
          h("span", { class: "inspector-cta-kicker", text: "LIVE DOM" }),
          h("h2", { text: this.bi("Редактирование интерфейса", "Interface editing") }),
          h("p", {
            text: this.bi(
              "Наведите курсор на любой элемент рабочего стола, щёлкните и меняйте стиль, классы, текст и атрибуты. Действия элементов не срабатывают.",
              "Hover any desktop element, click to select it, then edit style, classes, text and attributes. Element actions are intercepted.",
            ),
          }),
          h(
            "div",
            { class: "inspector-cta-actions" },
            launch,
            constructorLaunch,
            h("code", {
              class: "inspector-cta-count",
              text: this.bi(`Правил: ${count}`, `Rules: ${count}`),
            }),
          ),
        ),
      ),
      h(
        "div",
        { class: "inspector-feature-grid" },
        this.inspectorFeature("layers", this.bi("Стили", "Styles"), this.bi("Вычисляемые группы, поиск и живые объявления", "Computed groups, search and live declarations")),
        this.inspectorFeature("terminal", this.bi("События", "Events"), this.bi("Слушатели, имена функций и исходный код", "Listeners, function names and source snippets")),
        this.inspectorFeature("pointer", this.bi("Текст", "Text"), this.bi("contentEditable и атрибуты title/alt/value", "contentEditable and title/alt/value attributes")),
        this.inspectorFeature("refresh", this.bi("Сохранение", "Persistence"), this.bi("localStorage, селекторы и отмена действий", "localStorage, selectors and undo")),
      ),
    );

    if (!hostReady) {
      section.append(
        h(
          "div",
          { class: "inspector-host-note" },
          icon("info", 16),
          h(
            "div",
            {},
            h("b", { text: this.bi("Инспектор ещё не подключён хостом", "The inspector is not wired by the host yet") }),
            h("p", {
              text: this.bi(
                "В этой сборке shell.ts не передаёт onOpenInspector. Модуль готов: подключите его в оболочке, чтобы кнопка запускала режим редактирования.",
                "In this build shell.ts does not pass onOpenInspector. The module is ready; wire it in the shell to let this button start edit mode.",
              ),
            }),
            h("code", {
              text: "new ShellInspector({ host, notify, language: () => settings.get().language }).start()",
            }),
          ),
        ),
      );
    }

    if (count > 0) {
      section.append(
        h(
          "div",
          { class: "inspector-cta-foot" },
          h("code", {
            text: this.bi(
              `${count} сохранённых правил применятся при следующей загрузке`,
              `${count} saved rule${count === 1 ? "" : "s"} will apply on the next boot`,
            ),
          }),
          h("button", {
            class: "text-button",
            text: this.bi("Показать скрытые", "Unhide all"),
            on: {
              click: () => {
                const latest = readInspectorState();
                for (const rule of Object.values(latest.rules)) delete rule.hidden;
                writeInspectorState(latest);
                applyInspectorStyles(latest);
                this.onNotify?.(this.bi("Скрытые элементы показаны", "Hidden elements shown"));
                this.renderContent();
              },
            },
          }),
          h("button", {
            class: "text-button danger",
            text: this.bi("Очистить правила", "Clear rules"),
            on: {
              click: () => {
                writeInspectorState({ version: 1, rules: {} });
                applyInspectorStyles({ version: 1, rules: {} });
                this.onNotify?.(this.bi("Правила инспектора очищены", "Inspector rules cleared"));
                this.renderContent();
              },
            },
          }),
        ),
      );
    }
    return section;
  }

  private inspectorFeature(iconName: string, title: string, text: string): HTMLElement {
    return h(
      "div",
      { class: "inspector-feature" },
      h("span", { class: "inspector-feature-icon" }, icon(iconName, 16)),
      h("b", { text: title }),
      h("span", { text }),
    );
  }

  private pinnedSection(): HTMLElement {
    const pinned = this.settings.get().pinned;
    const section = h("section", { class: "custom-card" });
    section.append(h("h2", { text: this.t("custom.pinnedApps") }));
    if (pinned.length === 0) {
      section.append(h("p", { class: "custom-empty", text: this.t("custom.pinnedEmpty") }));
    }
    const list = h("div", { class: "pinned-list" });
    for (const pin of pinned) {
      const app = this.catalog.get(pin);
      const row = h("div", { class: "pinned-row" });
      if (app !== undefined) row.append(this.appIcon(app, 30));
      else row.append(h("span", { class: "letter-icon", text: pin.slice(0, 1).toUpperCase() }));
      row.append(
        h("span", { class: "pinned-name", text: app?.name ?? pin }),
        h(
          "button",
          {
            class: "icon-button",
            attrs: { title: this.t("custom.remove"), "aria-label": this.t("custom.remove") },
            html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6"/></svg>',
            on: {
              click: () => {
                this.settings.set({ pinned: pinned.filter((item) => item !== pin) });
                this.renderContent();
              },
            },
          },
        ),
      );
      list.append(row);
    }
    section.append(list);
    return section;
  }

  private addAppSection(): HTMLElement {
    const section = h("section", { class: "custom-card" });
    section.append(h("h2", { text: this.t("custom.addPinned") }));
    const search = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "search",
        placeholder: this.t("custom.appSearch"),
        value: this.appQuery,
      },
    }) as HTMLInputElement;
    const list = h("div", { class: "app-picker" });
    const draw = (): void => {
      const query = this.appQuery.trim().toLowerCase();
      const pinned = new Set(this.settings.get().pinned.map((item) => item.toLowerCase()));
      const apps = this.catalog
        .list()
        .filter((app) => !pinned.has(app.key.toLowerCase()))
        .filter((app) => query === "" || `${app.name} ${app.words}`.toLowerCase().includes(query))
        .slice(0, 60);
      replace(
        list,
        ...(apps.length === 0
          ? [h("p", { class: "custom-empty", text: this.t("custom.noMatches") })]
          : apps.map((app) =>
              h(
                "button",
                {
                  class: "app-pick-row",
                  on: {
                    click: () => {
                      this.settings.set({ pinned: [...this.settings.get().pinned, app.key] });
                      draw();
                      this.renderContent();
                    },
                  },
                },
                this.appIcon(app, 28),
                h("span", { text: app.name }),
                icon("plus", 16),
              ),
            )),
      );
    };
    search.addEventListener("input", () => {
      this.appQuery = search.value;
      draw();
    });
    draw();
    section.append(search, list);
    return section;
  }

  private appIcon(app: AppRecord, size: number): HTMLElement {
    if (app.iconUrl !== undefined) {
      return h("img", { class: "app-icon", attrs: { src: app.iconUrl, alt: "", width: size, height: size } });
    }
    return h("span", {
      class: "letter-icon",
      text: app.name.slice(0, 1).toUpperCase(),
      style: { width: `${size}px`, height: `${size}px` },
    });
  }

  private shortcutsSection(): HTMLElement {
    const section = h("section", { class: "custom-card" });
    section.append(
      h("h2", { text: this.t("custom.shortcutsTitle") }),
      h("p", { class: "settings-note", text: this.t("custom.shortcutsHint") }),
    );
    const list = h("div", { class: "shortcut-list" });
    for (const action of Object.keys(DEFAULT_SHORTCUTS)) {
      const input = h("input", {
        class: "shortcut-input",
        attrs: {
          type: "text",
          value: this.settings.get().shortcuts[action] ?? DEFAULT_SHORTCUTS[action] ?? "",
          spellcheck: "false",
          "aria-label": this.t(`custom.shortcut.${action}`),
        },
      }) as HTMLInputElement;
      input.addEventListener("change", () => {
        const shortcuts: ShortcutMap = { ...this.settings.get().shortcuts };
        const value = input.value.trim();
        shortcuts[action] = value === "" ? (DEFAULT_SHORTCUTS[action] as string) : value;
        input.value = shortcuts[action] as string;
        this.settings.set({ shortcuts });
      });
      list.append(
        h(
          "label",
          { class: "shortcut-row" },
          h("span", { text: this.t(`custom.shortcut.${action}`) }),
          input,
        ),
      );
    }
    section.append(list);
    return section;
  }

  private shortcutRecorder(
    value: string,
    label: string,
    onChange: (value: string) => void,
  ): HTMLElement {
    const input = h("input", {
      class: "shortcut-input",
      attrs: {
        type: "text",
        value,
        readonly: "",
        spellcheck: "false",
        placeholder: this.t("custom.ruleShortcutPlaceholder"),
        "aria-label": label,
      },
    }) as HTMLInputElement;
    input.addEventListener("keydown", (event) => {
      if (
        event.key === "Tab" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        input.blur();
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        input.value = "";
        onChange("");
        return;
      }
      if (["Meta", "Control", "Alt", "Shift", "CapsLock"].includes(event.key)) return;
      const aliases: Record<string, string> = {
        " ": "space",
        ArrowLeft: "Left",
        ArrowRight: "Right",
        ArrowUp: "Up",
        ArrowDown: "Down",
        "/": "slash",
        ".": "period",
        ",": "comma",
        ";": "semicolon",
        "'": "apostrophe",
        "[": "bracketleft",
        "]": "bracketright",
        "\\": "backslash",
        "-": "minus",
        "=": "equal",
        "`": "grave",
        "+": "plus",
      };
      const physical = physicalKeyFromCode(event.code);
      const key =
        physical ??
        aliases[event.key] ??
        (event.key.length === 1 ? event.key.toLowerCase() : event.key);
      if (key === "" || key === "Unidentified") return;
      const parts: string[] = [];
      if (event.metaKey) parts.push("Meta");
      if (event.ctrlKey) parts.push("Ctrl");
      if (event.altKey) parts.push("Alt");
      if (event.shiftKey) parts.push("Shift");
      parts.push(key);
      const chord = normalizeChord(parts.join("+"));
      event.preventDefault();
      event.stopPropagation();
      if (!isSafeShortcut(chord)) {
        // A bare letter would become a global grab and swallow typing in
        // every app.  Keep the previous valid chord and flag the field.
        input.setAttribute("aria-invalid", "true");
        window.setTimeout(() => input.removeAttribute("aria-invalid"), 900);
        return;
      }
      input.removeAttribute("aria-invalid");
      input.value = chord;
      onChange(chord);
    });
    const clear = h("button", {
      class: "icon-button shortcut-clear",
      attrs: {
        title: this.t("custom.ruleShortcutClear"),
        "aria-label": this.t("custom.ruleShortcutClear"),
      },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
      on: {
        click: () => {
          input.value = "";
          onChange("");
          input.focus();
        },
      },
    });
    return h("div", { class: "shortcut-field" }, input, clear);
  }

  private shortcutConflict(chord: string, key: string): string | null {
    const normalized = normalizeChord(chord).toLowerCase();
    if (normalized === "") return null;
    // Every Win+K chord now has a configurable action, so only the legacy
    // layout alias stays reserved.  Conflicts with the other shell actions are
    // reported by the action-name lookup below.
    const reserved = new Set<string>(["meta+shift+l"]);
    if (reserved.has(normalized)) return this.t("custom.ruleShortcutReserved");
    for (const [action, value] of Object.entries(this.settings.get().shortcuts)) {
      if (normalizeChord(value).toLowerCase() === normalized) {
        return this.t(`custom.shortcut.${action}`);
      }
    }
    for (const [otherKey, rule] of Object.entries(this.settings.get().appRules)) {
      if (otherKey === key || typeof rule.shortcut !== "string") continue;
      if (normalizeChord(rule.shortcut).toLowerCase() === normalized) return otherKey;
    }
    return null;
  }

  private rulesSection(): HTMLElement {
    const section = h("section", { class: "custom-card" });
    section.append(
      h("h2", { text: this.t("custom.rulesTitle") }),
      h("p", { class: "settings-note", text: this.t("custom.rulesHint") }),
    );
    const input = h("input", {
      class: "custom-app-search",
      attrs: { type: "text", placeholder: this.t("custom.ruleApp"), spellcheck: "false" },
    }) as HTMLInputElement;
    const add = h("button", {
      class: "secondary-button",
      text: this.t("custom.ruleAdd"),
      on: {
        click: () => {
          const raw = input.value.trim();
          if (raw === "") return;
          const app =
            this.catalog.list().find((candidate) => candidate.name.toLowerCase() === raw.toLowerCase()) ??
            this.catalog.findForWindow(raw, raw) ??
            this.catalog.get(raw);
          const key = app?.key ?? raw;
          const current = this.settings.get().appRules;
          const rules = {
            ...current,
            [key]: { ...(current[key] ?? {}), floating: true },
          };
          this.settings.set({ appRules: rules });
          input.value = "";
          this.renderContent();
        },
      },
    });
    const suggestions = h("div", { class: "rule-suggestions" });
    const drawSuggestions = (): void => {
      const query = input.value.trim().toLowerCase();
      if (query === "") {
        suggestions.replaceChildren();
        return;
      }
      const found = this.catalog
        .list()
        .filter((app) => `${app.name} ${app.key}`.toLowerCase().includes(query))
        .slice(0, 8);
      suggestions.replaceChildren(
        ...found.map((app) =>
          h(
            "button",
            {
              class: "rule-suggestion",
              on: {
                click: () => {
                  input.value = app.key;
                  suggestions.replaceChildren();
                  input.focus();
                },
              },
            },
            this.appIcon(app, 22),
            h("span", { text: app.name }),
            h("code", { text: app.key }),
          ),
        ),
      );
    };
    input.addEventListener("input", drawSuggestions);
    section.append(h("div", { class: "rule-add" }, input, add), suggestions);
    const rules = this.settings.get().appRules;
    if (Object.keys(rules).length === 0) {
      section.append(h("p", { class: "custom-empty", text: this.t("custom.pinnedEmpty") }));
      return section;
    }
    const list = h("div", { class: "rule-list" });
    for (const [key, rule] of Object.entries(rules)) {
      const app = this.catalog.findForWindow(key, key);
      const card = h("div", { class: "rule-card" });
      const update = (patch: Partial<AppRule>): void => {
        const next = { ...this.settings.get().appRules };
        const merged = { ...next[key], ...patch };
        if (Object.values(merged).every((value) => value === undefined)) delete next[key];
        else next[key] = merged;
        this.settings.set({ appRules: next });
        this.renderContent();
      };
      const toggle = (labelKey: string, field: keyof AppRule): HTMLElement => {
        const checkbox = h("input", { class: "checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
        checkbox.checked = rule[field] === true;
        checkbox.addEventListener("change", () => update({ [field]: checkbox.checked }));
        return h("label", { class: "rule-toggle" }, checkbox, h("span", { text: this.t(labelKey) }));
      };
      const workspace = h("input", {
        class: "rule-workspace",
        attrs: { type: "number", min: "1", max: "9", value: String(rule.workspace ?? 1) },
      }) as HTMLInputElement;
      workspace.addEventListener("change", () => update({ workspace: clamp(Number(workspace.value) || 1, 1, 9) }));
      const geometry = (field: "width" | "height" | "x" | "y", placeholder: string): HTMLElement => {
        const input = h("input", {
          class: "rule-workspace",
          attrs: {
            type: "number",
            min: "0",
            step: "1",
            placeholder,
            value: rule[field] !== undefined ? String(rule[field]) : "",
          },
        }) as HTMLInputElement;
        input.addEventListener("change", () => {
          const raw = input.value.trim();
          update({ [field]: raw === "" ? undefined : Math.max(0, Math.round(Number(raw))) });
        });
        return input;
      };
      const text = (
        field: "command" | "args" | "cwd",
        labelKey: string,
        placeholder: string,
      ): HTMLElement =>
        this.settingRow(
          this.t(labelKey),
          this.textInput(rule[field] ?? "", (value) =>
            update({ [field]: value.trim() === "" ? undefined : value }),
          ),
        );
      const shortcut = this.shortcutRecorder(
        rule.shortcut ?? "",
        this.t("custom.ruleShortcut"),
        (value) => {
          const conflict = this.shortcutConflict(value, key);
          if (conflict !== null) {
            this.onNotify?.(this.t("custom.ruleShortcutConflict", { name: conflict }));
            return;
          }
          update({ shortcut: value.trim() === "" ? undefined : value });
        },
      );
      card.append(
        h(
          "header",
          { class: "rule-head" },
          h(
            "div",
            { class: "rule-title" },
            app === undefined
              ? h("span", { class: "letter-icon", text: key.slice(0, 1).toUpperCase() })
              : this.appIcon(app, 24),
            h("div", {}, h("b", { text: app?.name ?? key }), h("code", { text: key })),
          ),
          h(
            "button",
            {
              class: "icon-button",
              attrs: { title: this.t("custom.ruleRemove"), "aria-label": this.t("custom.ruleRemove") },
              html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6"/></svg>',
              on: {
                click: () => {
                  const next = { ...this.settings.get().appRules };
                  delete next[key];
                  this.settings.set({ appRules: next });
                  this.renderContent();
                },
              },
            },
          ),
        ),
        h(
          "div",
          { class: "rule-block" },
          h("h3", { text: this.t("custom.ruleLaunch") }),
          h(
            "label",
            { class: "rule-field" },
            h("span", { text: this.t("custom.ruleShortcut") }),
            shortcut,
          ),
          h("p", { class: "settings-note", text: this.t("custom.ruleShortcutHint") }),
          h(
            "div",
            { class: "rule-grid" },
            toggle("custom.ruleAutostart", "autostart"),
            toggle("custom.ruleSingleInstance", "singleInstance"),
          ),
          h("p", { class: "settings-note", text: this.t("custom.ruleLaunchHint") }),
          text("command", "custom.ruleCommand", "infinity-files"),
          text("args", "custom.ruleArgs", "--flag value"),
          text("cwd", "custom.ruleCwd", "/home/infinity"),
          this.settingRow(
            this.t("custom.ruleEnv"),
            this.widgetTextArea(rule.env ?? "", (value) =>
              update({ env: value.trim() === "" ? undefined : value }),
            ),
          ),
        ),
        h(
          "div",
          { class: "rule-block" },
          h("h3", { text: this.t("custom.ruleWindow") }),
          h(
            "div",
            { class: "rule-grid" },
            toggle("custom.ruleFloating", "floating"),
            toggle("custom.ruleMaximized", "maximized"),
            toggle("custom.ruleFullscreen", "fullscreen"),
            toggle("custom.ruleAlwaysOnTop", "alwaysOnTop"),
            toggle("custom.ruleNoTitlebar", "noTitlebar"),
            h("label", { class: "rule-toggle" }, h("span", { text: this.t("custom.ruleWorkspace") }), workspace),
          ),
          h(
            "div",
            { class: "rule-extra" },
            this.settingRow(
              this.t("custom.widgetOpacity"),
              this.range(Math.round((rule.opacity ?? 1) * 100), 20, 100, (value) =>
                update({ opacity: value / 100 }),
              ),
            ),
            this.settingRow(
              "Radius",
              this.range(rule.radius ?? 16, 0, 40, (value) => update({ radius: Math.round(value) })),
            ),
            this.settingRow(
              this.t("custom.themeBorder"),
              this.color(rule.borderColor ?? "#2a3348", (value) => update({ borderColor: value })),
            ),
            this.settingRow(
              this.t("custom.themeWindow"),
              this.color(rule.titlebarColor ?? "#171c2a", (value) => update({ titlebarColor: value })),
            ),
            this.settingRow("W", geometry("width", "auto")),
            this.settingRow("H", geometry("height", "auto")),
            this.settingRow("X", geometry("x", "auto")),
            this.settingRow("Y", geometry("y", "auto")),
          ),
        ),
        h(
          "div",
          { class: "rule-block" },
          h("h3", { text: this.t("custom.ruleIntegration") }),
          h(
            "div",
            { class: "rule-grid" },
            toggle("custom.rulePinned", "pinned"),
            toggle("custom.ruleHidden", "hidden"),
            toggle("custom.ruleSkipTaskbar", "skipTaskbar"),
          ),
          h("p", { class: "settings-note", text: this.t("custom.ruleIntegrationHint") }),
        ),
      );
      if (this.developerEnabled()) {
        card.append(this.ruleCodeEditor(rule, update));
      }
      list.append(card);
    }
    section.append(list);
    return section;
  }

  private codeSection(): HTMLElement {
    const section = h("section", { class: "custom-card" });
    const header = h(
      "div",
      { class: "code-head" },
      h("div", {}, h("h2", { text: this.t("custom.codeTitle") }), h("p", { class: "settings-note", text: this.t("custom.codeHint") })),
      h(
        "div",
        { class: "code-head-actions" },
        h("button", {
          class: "secondary-button",
          text: this.t("custom.codeSystem"),
          on: { click: () => void this.openSystemCode() },
        }),
        h(
          "button",
          {
            class: "help-button",
            attrs: { title: this.t("custom.codeHelp"), "aria-label": this.t("custom.codeHelp") },
            text: "?",
            on: { click: () => this.openCodeHelp() },
          },
        ),
      ),
    );
    section.append(header);
    const settings = this.settings.get();
    const blocks: readonly {
      id: "css" | "html" | "js";
      title: string;
      value: string;
      note: string | undefined;
      ext: string;
      key: "customCss" | "customHtml" | "customJs";
    }[] = [
      {
        id: "css",
        title: this.t("custom.codeCss"),
        value: settings.customCss,
        note: this.t("custom.codeHint"),
        ext: "css",
        key: "customCss",
      },
      {
        id: "html",
        title: this.t("custom.codeHtml"),
        value: settings.customHtml,
        note: this.t("custom.codeHtmlNote"),
        ext: "html",
        key: "customHtml",
      },
      {
        id: "js",
        title: this.t("custom.codeJs"),
        value: settings.customJs,
        note: this.t("custom.codeJsNote"),
        ext: "js",
        key: "customJs",
      },
    ];
    for (const block of blocks) {
      const editor = h("textarea", {
        class: "code-area",
        attrs: { rows: block.id === "css" ? "16" : "10", spellcheck: "false" },
      }) as HTMLTextAreaElement;
      editor.value = block.value;
      const size = h("span", {
        class: "code-size",
        text: this.codeBytes(block.value.length),
      });
      const details = h("details", { class: "code-block" }) as HTMLDetailsElement;
      details.append(
        h(
          "summary",
          {},
          icon(block.id === "css" ? "terminal" : block.id === "html" ? "layers" : "settings", 16),
          h("span", { text: block.title }),
          size,
          h("span", { class: "code-chevron", html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>' }),
        ),
      );
      if (block.note !== undefined) details.append(h("p", { class: "settings-note", text: block.note }));
      if (block.id === "css") {
        const parts: readonly [string, string][] = [
          ["panel", ".panel"],
          ["dock", ".dock"],
          ["window", ".window"],
          ["launcher", ".launcher"],
          ["notifications", ".toast"],
          ["osd", ".osd"],
          ["lock", ".lock-screen"],
        ];
        const actions = h("div", { class: "custom-inline-actions" });
        for (const [part, selector] of parts) {
          actions.append(
            h("button", {
              class: "text-button",
              text: this.t(`custom.codePart.${part}`),
              on: {
                click: () => {
                  editor.value += `${editor.value.trim() === "" ? "" : "\n\n"}${selector} {\n  \n}`;
                  size.textContent = this.codeBytes(editor.value.length);
                  editor.focus();
                },
              },
            }),
          );
        }
        details.append(actions);
      }
      details.append(
        editor,
        h(
          "div",
          { class: "custom-inline-actions" },
          h("button", {
            class: "primary-button",
            text: this.t("custom.codeApply"),
            on: {
              click: () => {
                const next = { [block.key]: editor.value } as Partial<Settings>;
                this.settings.set(next);
                this.onNotify?.(this.t("custom.codeSaved"));
              },
            },
          }),
          h("button", {
            class: "secondary-button",
            text: this.t("custom.codeOpen"),
            on: { click: () => void this.openInEditor(block.ext, editor.value) },
          }),
          h("button", {
            class: "text-button danger",
            text: this.t("custom.codeReset"),
            on: {
              click: () => {
                editor.value = "";
                size.textContent = this.codeBytes(0);
                this.settings.set({ [block.key]: "" } as Partial<Settings>);
              },
            },
          }),
        ),
      );
      details.addEventListener("toggle", () => {
        if (!details.open) return;
        size.textContent = this.codeBytes(editor.value.length);
      });
      editor.addEventListener("input", () => {
        size.textContent = this.codeBytes(editor.value.length);
      });
      section.append(details);
    }
    section.append(
      h(
        "div",
        { class: "custom-section-actions code-factory-actions" },
        h("button", {
          class: "text-button danger",
          text: this.t("custom.factoryReset"),
          on: { click: () => void this.factoryReset() },
        }),
      ),
    );
    return section;
  }

  private async factoryReset(): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.t("custom.factoryResetTitle"),
      message: this.t("custom.factoryResetMessage"),
      confirmText: this.t("custom.factoryResetConfirm"),
      cancelText: this.t("modal.cancel"),
      danger: true,
    });
    if (!confirmed) return;
    await this.backups?.create("before-factory-reset");
    try {
      localStorage.removeItem(CONSTRUCTOR_THEMES_KEY);
    } catch {
      // A blocked storage area should not stop the settings reset.
    }
    this.settings.set({ ...DEFAULT_SETTINGS, pinned: [...DEFAULT_SETTINGS.pinned] });
    this.render();
    this.onNotify?.(this.t("custom.factoryResetDone"));
  }

  private async openSystemCode(): Promise<void> {
    const client = this.appearanceClient();
    if (client === null) {
      this.onNotify?.(this.t("custom.codeSystemLoadFailed"));
      return;
    }
    const overlay = h("div", { class: "code-help-backdrop" });
    const dialog = h("div", { class: "code-help system-code" });
    const status = h("span", { class: "code-size", text: "" });
    const area = h("textarea", {
      class: "code-area system-code-area",
      attrs: { spellcheck: "false" },
    }) as HTMLTextAreaElement;
    const select = h("select", { class: "select" }, 
      h("option", { attrs: { value: "shell" }, text: this.t("custom.codeSystemShell") }),
      h("option", { attrs: { value: "theme" }, text: this.t("custom.codeSystemTheme") }),
    ) as HTMLSelectElement;
    let current = "shell";
    const close = (): void => overlay.remove();
    const load = async (name: string): Promise<void> => {
      current = name;
      copyButton.textContent =
        name === "shell"
          ? this.t("custom.codeSystemEdit")
          : this.t("custom.codeSystemCopy");
      status.textContent = "…";
      area.value = "";
      const result = await client.get<{ ok?: boolean; text?: string; error?: string }>(
        `/api/system/code?name=${encodeURIComponent(name)}`,
        { timeoutSeconds: 40 },
      );
      const value = result.value;
      if (!result.ok || value === null || value.ok !== true || typeof value.text !== "string") {
        status.textContent = "";
        this.onNotify?.(this.t("custom.codeSystemLoadFailed"));
        return;
      }
      area.value = value.text;
      status.textContent = this.codeBytes(value.text.length);
    };
    const copy = (): void => {
      if (area.value === "") return;
      if (current === "shell") {
        // shell.js is several megabytes; keep it out of shell.json and open
        // it as the editable user.js copy instead.
        void this.openInEditor("js", area.value);
        return;
      }
      this.settings.set({ customCss: area.value });
      this.onNotify?.(this.t("custom.codeSystemCopied"));
    };
    select.addEventListener("change", () => void load(select.value));
    const controls = h(
      "div",
      { class: "system-code-controls" },
      select,
      status,
    );
    const copyButton = h("button", {
      class: "primary-button",
      text: this.t("custom.codeSystemCopy"),
      on: { click: copy },
    });
    const actions = h(
      "div",
      { class: "system-code-actions" },
      copyButton,
      h("button", {
        class: "secondary-button",
        text: this.t("custom.codeOpen"),
        on: { click: () => void this.openInEditor(current === "theme" ? "css" : "js", area.value) },
      }),
      h("button", { class: "text-button", text: this.t("modal.cancel"), on: { click: close } }),
    );
    dialog.append(
      h(
        "div",
        { class: "popover-head" },
        h("h2", { text: this.t("custom.codeSystemTitle") }),
        h("button", { class: "icon-button", text: "✕", attrs: { "aria-label": this.t("modal.cancel") }, on: { click: close } }),
      ),
      h("p", { class: "settings-note", text: this.t("custom.codeSystemHint") }),
      controls,
      area,
      actions,
    );
    overlay.append(dialog);
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) close();
    });
    this.host.append(overlay);
    await load("shell");
  }

  private async openInEditor(ext: string, content: string): Promise<void> {
    const path = `.config/infinityos/domicile/user.${ext}`;
    try {
      await this.domicile.files.write(path, content);
      this.domicile.processes.launch(["xdg-open", path]);
      this.onNotify?.(path);
    } catch (error) {
      console.error("infinity-domicile: could not open editor", error);
      this.onNotify?.(String(error));
    }
  }

  private openCodeHelp(): void {
    const selectors: readonly [string, string][] = [
      [".desktop", "Корень рабочего стола"],
      [".wallpaper", "Слой обоев"],
      [".user-html", "Слой пользовательского HTML"],
      [".wm-host", "Слой окон приложений"],
      [".window", "Рамка окна"],
      [".window .titlebar", "Заголовок окна"],
      [".window .window-body", "Содержимое окна"],
      [".window.focused", "Активное окно"],
      [".window.fullscreen", "Полноэкранное окно"],
      [".window.tiled", "Окно в тайлинге"],
      [".panel", "Верхняя/нижняя панель"],
      [".panel-left / .panel-right", "Группы панели"],
      [".panel-brand", "Логотип и меню"],
      [".workspaces", "Номера рабочих столов"],
      [".workspace-overview", "Кнопка обзора"],
      [".panel-clock", "Часы"],
      [".panel-button", "Кнопки статуса"],
      [".dock", "Док"],
      [".dock-button", "Кнопка приложения в доке"],
      [".dock-workspace", "Бейдж рабочего стола"],
      [".launcher", "Лаунчер"],
      [".launcher-window", "Окно лаунчера"],
      [".launcher-tile", "Плитка приложения"],
      [".popover", "Поповер"],
      [".toast", "Всплывающее уведомление"],
      [".notification-card", "Карточка уведомления"],
      [".osd", "Индикатор OSD"],
      [".lock-screen", "Экран блокировки"],
      [".customization", "Центр кастомизации"],
      [".system-settings", "Системные настройки"],
      [".context-menu", "Контекстное меню"],
      ["#infinity-custom-css", "Стиль пользовательского CSS"],
      ["#infinity-user-html", "Слой пользовательского HTML"],
    ];
    const overlay = h("div", { class: "code-help-backdrop" });
    const dialog = h("div", { class: "code-help" });
    const search = h("input", {
      class: "custom-app-search",
      attrs: { type: "search", placeholder: this.t("custom.codeHelpSearch") },
    }) as HTMLInputElement;
    const list = h("div", { class: "code-help-list" });
    const draw = (): void => {
      const query = search.value.trim().toLowerCase();
      const found = selectors.filter(([selector, description]) =>
        `${selector} ${description}`.toLowerCase().includes(query),
      );
      replace(
        list,
        ...(found.length === 0
          ? [h("p", { class: "custom-empty", text: this.t("custom.noMatches") })]
          : found.map(([selector, description]) =>
              h(
                "button",
                {
                  class: "code-help-row",
                  on: {
                    click: () => {
                      void copyText(selector);
                      this.onNotify?.(selector);
                    },
                  },
                },
                h("code", { text: selector }),
                h("span", { text: description }),
              ),
            )),
      );
    };
    search.addEventListener("input", draw);
    draw();
    dialog.append(
      h(
        "header",
        { class: "popover-head" },
        h("h2", { text: this.t("custom.codeHelpTitle") }),
        h(
          "button",
          {
            class: "popover-close",
            attrs: { "aria-label": this.t("custom.close") },
            html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
            on: { click: () => overlay.remove() },
          },
        ),
      ),
      h("p", { class: "settings-note", text: this.t("custom.codeHelpHint") }),
      search,
      list,
    );
    overlay.append(dialog);
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) overlay.remove();
    });
    this.host.append(overlay);
    requestAnimationFrame(() => search.focus());
  }

  private settingRow(label: string, control: HTMLElement): HTMLElement {
    return h("label", { class: "setting-row" }, h("span", { text: label }), control);
  }

  private color(value: string, onChange: (value: string) => void): HTMLElement {
    const input = h("input", {
      class: "color-input",
      attrs: { type: "color", value },
    }) as HTMLInputElement;
    input.addEventListener("input", () => onChange(input.value));
    return input;
  }

  private select(
    options: readonly [string, string][],
    value: string,
    onChange: (value: string) => void,
  ): HTMLElement {
    const select = h("select", { class: "select" }) as HTMLSelectElement;
    for (const [optionValue, label] of options) {
      const option = h("option", {
        text: label.startsWith("custom.") ? this.t(label) : label,
        attrs: { value: optionValue },
      }) as HTMLOptionElement;
      if (optionValue === value) option.selected = true;
      select.append(option);
    }
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  private checkbox(value: boolean, onChange: (value: boolean) => void): HTMLInputElement {
    const input = h("input", {
      class: "checkbox",
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    input.checked = value;
    input.addEventListener("change", () => onChange(input.checked));
    return input;
  }

  private range(
    value: number,
    min: number,
    max: number,
    onChange: (value: number) => void,
  ): HTMLElement {    const input = h("input", {
      class: "slider",
      attrs: { type: "range", min: String(min), max: String(max), value: String(value) },
    }) as HTMLInputElement;
    const output = h("span", { class: "slider-value", text: String(value) });
    input.addEventListener("input", () => {
      output.textContent = input.value;
      onChange(Number(input.value));
    });
    return h("span", { class: "range-wrap" }, input, output);
  }

  private appearanceClient(): ShellApi | null {
    if (this.run === undefined) return null;
    this.appearanceApi ??= new ShellApi({ run: this.run });
    return this.appearanceApi;
  }

  private loadAppearanceThemes(): Promise<{ icons: AppearanceTheme[]; cursors: AppearanceTheme[] }> {
    if (this.appearanceThemesPromise !== null) return this.appearanceThemesPromise;
    this.appearanceThemesPromise = (async () => {
      const parse = (value: unknown): AppearanceTheme[] => {
        if (!Array.isArray(value)) return [];
        const parsed: AppearanceTheme[] = [];
        for (const entry of value) {
          if (entry === null || typeof entry !== "object") continue;
          const id = (entry as Record<string, unknown>).id;
          if (typeof id !== "string" || id === "") continue;
          const name = (entry as Record<string, unknown>).name;
          parsed.push({ id, name: typeof name === "string" && name !== "" ? name : id });
        }
        return parsed;
      };
      const api = this.appearanceClient();
      if (api !== null) {
        const result = await api.get<Record<string, unknown>>("/api/appearance/themes");
        if (result.ok) {
          const payload = (result.value ?? {}) as Record<string, unknown>;
          const icons = parse(payload.icons);
          const cursors = parse(payload.cursors);
          if (icons.length > 0 || cursors.length > 0) {
            return {
              icons: icons.length > 0 ? icons : [...FALLBACK_ICON_THEMES],
              cursors: cursors.length > 0 ? cursors : [...FALLBACK_CURSOR_THEMES],
            };
          }
        }
      }
      return { icons: [...FALLBACK_ICON_THEMES], cursors: [...FALLBACK_CURSOR_THEMES] };
    })();
    return this.appearanceThemesPromise;
  }

  private loadAppearanceFonts(): Promise<string[]> {
    if (this.appearanceFonts !== null) return Promise.resolve(this.appearanceFonts);
    const api = this.appearanceClient();
    if (api === null) {
      this.appearanceFonts = [...FALLBACK_FONT_FAMILIES];
      return Promise.resolve(this.appearanceFonts);
    }
    return api.get<Record<string, unknown>>("/api/appearance/fonts").then((result) => {
      const payload = (result.value ?? {}) as Record<string, unknown>;
      const fonts = Array.isArray(payload.fonts)
        ? payload.fonts.filter((name): name is string => typeof name === "string" && name.trim() !== "")
        : [];
      this.appearanceFonts = fonts.length > 0 ? fonts : [...FALLBACK_FONT_FAMILIES];
      return this.appearanceFonts;
    }).catch(() => {
      this.appearanceFonts = [...FALLBACK_FONT_FAMILIES];
      return this.appearanceFonts;
    });
  }

  private themePicker(
    kind: "icon" | "cursor",
    current: string,
    onChange: (value: string) => void,
  ): HTMLElement {
    const select = h("select", { class: "select" }) as HTMLSelectElement;
    const fill = (list: readonly AppearanceTheme[]): void => {
      const seen = new Set<string>();
      const options: HTMLOptionElement[] = [];
      for (const item of list) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        options.push(h("option", { text: item.name, attrs: { value: item.id } }) as HTMLOptionElement);
      }
      if (!seen.has(current)) {
        options.unshift(h("option", { text: current, attrs: { value: current } }) as HTMLOptionElement);
      }
      select.replaceChildren(...options);
      select.value = current;
    };
    fill(kind === "icon" ? FALLBACK_ICON_THEMES : FALLBACK_CURSOR_THEMES);
    void this.loadAppearanceThemes().then((themes) => {
      fill(kind === "icon" ? themes.icons : themes.cursors);
    }).catch(() => {});
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  private fontPicker(settings: Settings): HTMLElement {
    const listId = "infinity-font-families";
    const list = h("datalist", { attrs: { id: listId } });
    const fill = (families: readonly string[]): void => {
      const seen = new Set<string>();
      const options: HTMLOptionElement[] = [];
      for (const family of families) {
        if (seen.has(family)) continue;
        seen.add(family);
        options.push(h("option", { attrs: { value: family }, text: family }) as HTMLOptionElement);
      }
      if (!seen.has(settings.fontFamily)) {
        options.unshift(
          h("option", { attrs: { value: settings.fontFamily }, text: settings.fontFamily }) as HTMLOptionElement,
        );
      }
      list.replaceChildren(...options);
    };
    fill(FALLBACK_FONT_FAMILIES);
    void this.loadAppearanceFonts().then(fill).catch(() => {});
    const input = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "text",
        value: settings.fontFamily,
        list: listId,
        spellcheck: "false",
        "aria-label": this.t("custom.fontFamily"),
      },
    }) as HTMLInputElement;
    input.addEventListener("change", () => {
      const value = input.value.trim();
      if (value === "") return;
      this.settings.set({ fontFamily: value });
      const primary = value.split(",")[0]?.trim().toLowerCase() ?? "";
      if (
        this.appearanceFonts !== null &&
        primary !== "" &&
        !value.includes(",") &&
        !this.appearanceFonts.some((family) => family.toLowerCase() === primary)
      ) {
        this.onNotify?.(
          this.bi(
            "Этот шрифт не установлен. Добавьте его файл ниже — тогда он появится в списке.",
            "This font is not installed. Add its file below and it will appear in the list.",
          ),
        );
      }
    });
    return h("span", { class: "font-picker" }, input, list);
  }

  private companionSection(): HTMLElement {
    const settings = this.settings.get();
    const section = h("section", { class: "custom-card companion-card" });

    const master = this.companionSwitch(
      settings.companionEnabled,
      (value) => {
        this.settings.set({ companionEnabled: value });
        this.render();
      },
      this.t("companion.enable"),
    );
    section.append(
      h(
        "div",
        { class: "companion-hero" },
        h("span", { class: "companion-hero-orb", attrs: { "aria-hidden": "true" } }),
        h(
          "div",
          { class: "companion-hero-copy" },
          h("h2", { text: this.t("companion.title") }),
          h("p", { text: this.t("companion.hint") }),
        ),
        h("span", {
          class: `companion-status${settings.companionEnabled ? " on" : ""}`,
          text: this.t(settings.companionEnabled ? "companion.statusOn" : "companion.statusOff"),
        }),
      ),
      h(
        "div",
        { class: "companion-master" },
        h(
          "span",
          { class: "companion-master-copy" },
          h("b", { text: this.t("companion.enable") }),
          h("small", { text: this.t("companion.enableHint") }),
        ),
        master,
      ),
    );

    if (!settings.companionEnabled) {
      section.append(h("p", { class: "settings-note companion-off", text: this.t("companion.disabled") }));
      return section;
    }

    section.append(
      h("h3", { class: "companion-section-title", text: this.t("companion.optionsTitle") }),
      h(
        "div",
        { class: "companion-options-grid" },
        this.companionOption(
          "infinity",
          this.t("companion.ai"),
          this.t("companion.aiHint"),
          settings.companionAi,
          (value) => this.settings.set({ companionAi: value }),
        ),
        this.companionOption(
          "pointer",
          this.t("companion.agent"),
          this.t("companion.agentHint"),
          settings.companionAgent,
          (value) => this.settings.set({ companionAgent: value }),
        ),
        this.companionOption(
          "bell",
          this.t("companion.popups"),
          this.t("companion.popupsHint"),
          settings.companionPopups,
          (value) => this.settings.set({ companionPopups: value }),
        ),
      ),
      h("h3", { class: "companion-section-title", text: this.t("companion.appearance") }),
      this.companionAppearanceSection(settings),
      h("h3", { class: "companion-section-title", text: this.t("companion.macros") }),
      h("p", { class: "settings-note", text: this.t("companion.macrosHint") }),
      this.companionMacrosSection(),
      h("h3", { class: "companion-section-title", text: this.t("companion.lumenSettings") }),
      h("p", { class: "settings-note", text: this.t("companion.panelHint") }),
    );

    const companionPage =
      (globalThis as { __INFINITY_COMPANION_URL__?: string }).__INFINITY_COMPANION_URL__ ??
      "http://127.0.0.1:8787/companion/companions.html";
    const frameUrl = companionEmbedUrl(
      companionPage,
      new URLSearchParams({ embed: "settings", quiet: "1" }),
      typeof location === "undefined" ? "http://127.0.0.1:8787/" : location.href,
    );
    const frame = h("iframe", {
      class: "companion-settings-frame",
      attrs: {
        src: frameUrl,
        title: this.t("companion.title"),
        loading: "eager",
        allow: "autoplay",
      },
    }) as HTMLIFrameElement;
    const loading = h(
      "div",
      { class: "companion-settings-loading", attrs: { "aria-live": "polite" } },
      h("span", { class: "companion-settings-spinner", attrs: { "aria-hidden": "true" } }),
      h("span", { text: this.t("companion.loading") }),
    );
    const wrap = h("div", { class: "companion-settings-wrap" }, loading, frame);
    const fit = (): void => {
      try {
        const doc = frame.contentDocument;
        if (doc === null || doc.body === null) return;
        const height = Math.max(720, Math.ceil(doc.documentElement.scrollHeight));
        if (Math.abs(frame.offsetHeight - height) > 2) {
          frame.style.height = `${height}px`;
          wrap.style.minHeight = `${height}px`;
        }
      } catch {
        // Cross-origin previews keep the default height.
      }
    };
    let companionLoaded = false;
    let readyTimer = 0;
    const markLoaded = (): void => {
      if (companionLoaded) return;
      companionLoaded = true;
      if (readyTimer !== 0) window.clearTimeout(readyTimer);
      this.applyCompanionTheme(frame);
      wrap.classList.add("loaded");
      window.setTimeout(() => this.applyCompanionTheme(frame), 140);
      // Let the loading veil fade before the iframe grows to the full panel.
      for (const delay of [400, 1200, 2400]) {
        window.setTimeout(fit, delay);
      }
    };
    const onReady = (event: MessageEvent): void => {
      const data = event.data as {
        type?: unknown;
        embed?: unknown;
        height?: unknown;
      } | null;
      if (data?.type !== "infinity-companion-ready" || data.embed !== "settings") return;
      if (event.source !== frame.contentWindow) return;
      const height = Number(data.height);
      if (Number.isFinite(height) && height >= 320 && height <= 6000) {
        const next = Math.ceil(height);
        frame.style.height = `${next}px`;
        wrap.style.minHeight = `${next}px`;
      }
      window.removeEventListener("message", onReady);
      markLoaded();
    };
    window.addEventListener("message", onReady);
    readyTimer = window.setTimeout(() => {
      window.removeEventListener("message", onReady);
    }, 30000);
    frame.addEventListener("load", () => {
      this.applyCompanionTheme(frame);
      // Same-origin previews can confirm the embed class immediately.
      window.setTimeout(() => {
        if (companionLoaded) return;
        try {
          const doc = frame.contentDocument;
          if (doc?.documentElement.classList.contains("embed-settings") === true) {
            markLoaded();
          }
        } catch {
          // Cross-origin frames use the postMessage handshake.
        }
      }, 120);
    });
    window.setTimeout(() => {
      this.applyCompanionTheme(frame);
      fit();
    }, 80);
    window.setTimeout(() => {
      if (companionLoaded) return;
      loading.replaceChildren(
        h("span", { text: this.t("companion.loadError") }),
        h("button", {
          class: "companion-open-external",
          attrs: { type: "button" },
          on: {
            click: () => {
              void this.run?.(["xdg-open", companionPage]).catch(() => {});
            },
          },
        }, this.t("companion.openExternal")),
      );
    }, 10000);
    const openExternal = h("button", {
      class: "companion-open-external",
      attrs: { type: "button" },
      on: {
        click: () => {
          void this.run?.(["xdg-open", companionPage]).catch(() => {});
        },
      },
    }, this.t("companion.openExternal"));
    section.append(
      wrap,
      h("div", { class: "companion-external-row" }, openExternal),
      h("p", { class: "settings-note", text: this.t("companion.help") }),
      h("p", { class: "settings-note", text: this.t("companion.note") }),
    );
    return section;
  }

  /**
   * Native species/count controls.  They work even when the LUMEN settings
   * iframe is unavailable, and the chosen values are passed to the desktop
   * scene through its embed URL.
   */
  private companionAppearanceSection(settings: Settings): HTMLElement {
    const select = h("select", {
      class: "companion-select",
      attrs: { "aria-label": this.t("companion.species") },
    }) as HTMLSelectElement;
    const add = (value: string, label: string): void => {
      select.append(h("option", { text: label, attrs: { value } }));
    };
    add("mix", this.t("companion.mix"));
    for (const species of COMPANION_SPECIES) add(species.id, species.name);
    select.value = COMPANION_SPECIES.some((item) => item.id === settings.companionSpecies)
      ? settings.companionSpecies
      : "mix";
    select.addEventListener("change", () => {
      this.settings.set({ companionSpecies: select.value });
    });

    const count = h("input", {
      class: "companion-count",
      attrs: {
        type: "range",
        min: "1",
        max: "16",
        step: "1",
        value: String(settings.companionCount),
        "aria-label": this.t("companion.count"),
      },
    }) as HTMLInputElement;
    const countValue = h("b", { text: String(settings.companionCount) });
    count.addEventListener("input", () => {
      countValue.textContent = count.value;
    });
    count.addEventListener("change", () => {
      this.settings.set({ companionCount: Number(count.value) });
    });

    return h(
      "div",
      { class: "companion-appearance" },
      h(
        "label",
        { class: "companion-field" },
        h("span", { text: this.t("companion.species") }),
        select,
      ),
      h(
        "label",
        { class: "companion-field" },
        h("span", { text: this.t("companion.count") }),
        h("span", { class: "companion-count-row" }, count, countValue),
      ),
    );
  }

  private companionSwitch(
    value: boolean,
    onChange: (value: boolean) => void,
    label = "",
  ): HTMLButtonElement {
    const button = h(
      "button",
      {
        class: `companion-switch${value ? " on" : ""}`,
        attrs: { type: "button", role: "switch", "aria-checked": String(value) },
      },
      h("span", { class: "companion-switch-knob", attrs: { "aria-hidden": "true" } }),
    ) as HTMLButtonElement;
    if (label !== "") button.setAttribute("aria-label", label);
    button.addEventListener("click", () => {
      const next = button.getAttribute("aria-checked") !== "true";
      button.setAttribute("aria-checked", String(next));
      button.classList.toggle("on", next);
      onChange(next);
    });
    return button;
  }

  private companionOption(
    iconName: string,
    label: string,
    hint: string,
    value: boolean,
    onChange: (value: boolean) => void,
  ): HTMLElement {
    return h(
      "div",
      { class: "companion-option" },
      h("span", { class: "companion-option-icon" }, icon(iconName, 17)),
      h(
        "span",
        { class: "companion-option-copy" },
        h("b", { text: label }),
        h("small", { text: hint }),
      ),
      this.companionSwitch(value, onChange, label),
    );
  }

  private macroActionLabel(action: CompanionMacroAction): string {
    const key =
      action === "js"
        ? "companion.macroActionJs"
        : action === "python"
          ? "companion.macroActionPython"
          : action === "text"
            ? "companion.macroActionText"
            : "companion.macroActionCommand";
    return this.t(key);
  }

  private companionMacrosSection(): HTMLElement {
    const macros = this.settings.get().companionMacros;
    const wrap = h("div", { class: "companion-macros" });
    if (macros.length === 0) {
      wrap.append(h("p", { class: "companion-macros-empty", text: this.t("companion.macrosEmpty") }));
    }
    for (const macro of macros) {
      const row = h(
        "div",
        { class: `companion-macro-row${macro.enabled ? "" : " off"}` },
        h("span", { class: "companion-macro-dot", attrs: { "aria-hidden": "true" } }),
        h(
          "div",
          { class: "companion-macro-copy" },
          h("b", { text: macro.name }),
          h("span", {
            class: `companion-macro-kind ${macro.action}`,
            text: this.macroActionLabel(macro.action),
          }),
          h("small", { text: macro.triggers.join(" · ") }),
          h("code", { text: macro.command }),
        ),
        this.companionSwitch(
          macro.enabled,
          (value) => {
            this.settings.set({
              companionMacros: macros.map((item) =>
                item.id === macro.id ? { ...item, enabled: value } : item,
              ),
            });
          },
          `${this.t("companion.macroEnabled")}: ${macro.name}`,
        ),
        h("button", {
          class: "companion-macro-tool",
          text: this.t("companion.edit"),
          attrs: { type: "button" },
          on: {
            click: () => {
              this.companionMacroEditor = macro.id;
              this.render();
            },
          },
        }),
        h("button", {
          class: "companion-macro-tool danger",
          text: this.t("companion.delete"),
          attrs: { type: "button" },
          on: {
            click: () => {
              this.settings.set({
                companionMacros: macros.filter((item) => item.id !== macro.id),
              });
              this.render();
            },
          },
        }),
      );
      wrap.append(row);
    }
    const add = h(
      "button",
      { class: "companion-add-macro", attrs: { type: "button" } },
      icon("plus", 14),
      h("span", { text: this.t("companion.addMacro") }),
    );
    add.addEventListener("click", () => {
      this.companionMacroEditor = "";
      this.render();
    });
    wrap.append(add);
    if (this.companionMacroEditor !== null) {
      wrap.append(
        this.companionMacroForm(
          macros.find((macro) => macro.id === this.companionMacroEditor),
        ),
      );
    }
    return wrap;
  }

  private companionMacroForm(existing: CompanionMacro | undefined): HTMLElement {
    const name = h("input", {
      class: "companion-macro-input",
      attrs: {
        type: "text",
        placeholder: this.t("companion.macroName"),
        maxlength: "80",
      },
    }) as HTMLInputElement;
    name.value = existing?.name ?? "";
    const triggers = h("textarea", {
      class: "companion-macro-input companion-macro-triggers",
      attrs: {
        rows: "3",
        placeholder: this.t("companion.macroTriggersHint"),
        spellcheck: "false",
      },
    }) as HTMLTextAreaElement;
    triggers.value = existing?.triggers.join("\n") ?? "";
    const action = h("select", {
      class: "companion-macro-input companion-macro-action",
    }) as HTMLSelectElement;
    for (const [value, key] of [
      ["command", "companion.macroActionCommand"],
      ["js", "companion.macroActionJs"],
      ["python", "companion.macroActionPython"],
      ["text", "companion.macroActionText"],
    ] as const) {
      action.append(h("option", { text: this.t(key), attrs: { value } }));
    }
    action.value = existing?.action ?? "command";
    const command = h("textarea", {
      class: "companion-macro-input companion-macro-command",
      attrs: {
        rows: "3",
        placeholder: this.t("companion.macroPayloadHint"),
        spellcheck: "false",
      },
    }) as HTMLTextAreaElement;
    command.value = existing?.command ?? "";
    const confirm = this.checkbox(existing?.confirm ?? false, () => undefined);
    action.addEventListener("change", () => {
      if ((action.value === "python" || action.value === "js") && !confirm.checked) {
        confirm.checked = true;
      }
    });

    const save = h("button", {
      class: "primary-button",
      text: this.t("companion.save"),
      attrs: { type: "button" },
    });
    save.addEventListener("click", () => {
      this.saveCompanionMacro(
        existing,
        name.value,
        triggers.value,
        action.value as CompanionMacroAction,
        command.value,
        confirm.checked,
      );
    });
    const cancel = h("button", {
      class: "secondary-button",
      text: this.t("companion.cancel"),
      attrs: { type: "button" },
    });
    cancel.addEventListener("click", () => {
      this.companionMacroEditor = null;
      this.render();
    });

    return h(
      "div",
      { class: "companion-macro-form" },
      h("b", { class: "companion-macro-form-title", text: this.t(existing === undefined ? "companion.addMacro" : "companion.editMacro") }),
      h(
        "label",
        { class: "companion-macro-field" },
        h("span", { text: this.t("companion.macroName") }),
        name,
      ),
      h(
        "label",
        { class: "companion-macro-field" },
        h("span", { text: this.t("companion.macroAction") }),
        action,
        h("small", { text: this.t("companion.macroActionHint") }),
      ),
      h(
        "label",
        { class: "companion-macro-field" },
        h("span", { text: this.t("companion.macroTriggers") }),
        triggers,
        h("small", { text: this.t("companion.macroTriggersHint") }),
      ),
      h(
        "label",
        { class: "companion-macro-field" },
        h("span", { text: this.t("companion.macroPayload") }),
        command,
        h("small", { text: this.t("companion.macroPayloadHint") }),
      ),
      h(
        "label",
        { class: "companion-macro-check" },
        confirm,
        h("span", { text: this.t("companion.macroConfirm") }),
      ),
      h("div", { class: "companion-macro-form-actions" }, cancel, save),
    );
  }

  private saveCompanionMacro(
    existing: CompanionMacro | undefined,
    name: string,
    triggersText: string,
    action: CompanionMacroAction,
    commandText: string,
    confirm: boolean,
  ): void {
    const triggers = [...new Set(
      triggersText
        .split(/[\n,;]+/)
        .map((trigger) => trigger.trim())
        .filter((trigger) => trigger !== ""),
    )].slice(0, 20);
    const command = commandText.trim().slice(0, 500);
    if (triggers.length === 0 || command === "") {
      this.onNotify?.(this.t("companion.macroInvalid"));
      return;
    }
    const macro: CompanionMacro = {
      id: existing?.id ?? `macro-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim() || triggers[0] || command,
      triggers,
      command,
      action,
      confirm,
      enabled: existing?.enabled ?? true,
    };
    const current = this.settings.get().companionMacros;
    const next =
      existing === undefined
        ? [...current, macro].slice(0, 50)
        : current.map((item) => (item.id === existing.id ? macro : item));
    this.companionMacroEditor = null;
    this.settings.set({ companionMacros: next });
    this.render();
  }

  /**
   * The LUMEN panel lives in a same-origin iframe, so it cannot inherit shell
   * CSS variables directly. Paint it with the current shell theme instead of
   * leaving it as a dark island (or a white flash on light themes).
   */
  private applyCompanionTheme(frame: HTMLIFrameElement): void {
    let doc: Document | null = null;
    try {
      doc = frame.contentDocument;
    } catch {
      return;
    }
    if (doc === null || doc.head === null) return;
    const styles = getComputedStyle(this.host);
    const read = (name: string, fallback: string): string =>
      styles.getPropertyValue(name).trim() || fallback;
    const surface = read("--surface", "#10141f");
    const surfaceStrong = read("--surface-strong", "#171c2a");
    const surfaceSoft = read("--surface-soft", "#1c2233");
    const text = read("--text", "#e9edf8");
    const textDim = read("--text-dim", "#aab4c8");
    const textFaint = read("--text-faint", "#7b879e");
    const border = read("--border", "rgba(255,255,255,.12)");
    const borderStrong = read("--border-strong", "rgba(255,255,255,.2)");
    const glass = read("--glass", "rgba(16,20,31,.78)");
    const glassStrong = read("--glass-strong", "rgba(20,25,39,.94)");
    const accent = read("--accent", "#7aa2ff");
    const font = read("--font", "Inter, system-ui, sans-serif");
    const desktop = this.host.closest(".desktop");
    const theme = (desktop as HTMLElement | null)?.dataset.theme ?? "dark";
    const rgb = (() => {
      const hex = surface.match(/^#([0-9a-f]{6})$/i);
      if (hex !== null) {
        const digits = hex[1] ?? "";
        return [
          parseInt(digits.slice(0, 2), 16),
          parseInt(digits.slice(2, 4), 16),
          parseInt(digits.slice(4, 6), 16),
        ] as const;
      }
      const nums = surface.match(/\d+(?:\.\d+)?/g);
      return nums !== null && nums.length >= 3
        ? ([Number(nums[0]), Number(nums[1]), Number(nums[2])] as const)
        : null;
    })();
    const lightSurface =
      rgb === null
        ? theme === "light"
        : 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 150;

    const styleId = "infinity-companion-theme";
    let style = doc.getElementById(styleId) as HTMLStyleElement | null;
    if (style === null) {
      style = doc.createElement("style");
      style.id = styleId;
      doc.head.append(style);
    }
    style.textContent = `
      :root, body {
        --bg0: ${surface} !important;
        --bg1: ${surfaceStrong} !important;
        --bg2: ${surfaceSoft} !important;
        --ink: ${text} !important;
        --mut: ${textDim} !important;
        --dim: ${textFaint} !important;
        --line: ${border} !important;
        --line2: ${borderStrong} !important;
        --glass: ${glass} !important;
        --glass2: ${glassStrong} !important;
        --cy: ${accent} !important;
        --bl: ${accent} !important;
        --vi: ${accent} !important;
        --mg: ${accent} !important;
        --inf: ${accent} !important;
        --brand: linear-gradient(120deg, ${accent}, ${accent}) !important;
        color-scheme: ${lightSurface ? "light" : "dark"};
      }
      html.embed-settings, body.embed-settings {
        background: ${surface} !important;
        color: ${text} !important;
        font-family: ${font} !important;
      }
      html.embed-settings {
        scrollbar-width: thin;
        scrollbar-color: ${accent} transparent;
      }
      html.embed-settings::-webkit-scrollbar { width: 10px; }
      html.embed-settings::-webkit-scrollbar-track { background: transparent; }
      html.embed-settings::-webkit-scrollbar-thumb {
        border: 2px solid transparent;
        border-radius: 999px;
        background: color-mix(in srgb, ${accent} 58%, transparent);
        background-clip: padding-box;
      }
      body.embed-settings .panel {
        background: transparent !important;
        border: 0 !important;
        box-shadow: none !important;
      }
      body.embed-settings .panel-scroll { padding: 0 2px 8px !important; }
      body.embed-settings .sec { margin-bottom: 18px; }
      body.embed-settings .sec-t { color: ${textDim} !important; letter-spacing: 1.6px; }
      body.embed-settings .sec-t::before { background: ${accent} !important; }
      body.embed-settings .sec-t small { color: ${textFaint} !important; }
      body.embed-settings .species-grid {
        grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)) !important;
        gap: 8px !important;
      }
      body.embed-settings .species {
        padding: 10px 6px !important;
        border: 1px solid ${border} !important;
        border-radius: 12px !important;
        background: color-mix(in srgb, ${text} 4%, transparent) !important;
      }
      body.embed-settings .species:hover {
        transform: translateY(-1px) !important;
        border-color: ${borderStrong} !important;
        background: color-mix(in srgb, ${text} 7%, transparent) !important;
      }
      body.embed-settings .species.active {
        border-color: ${accent} !important;
        background: color-mix(in srgb, ${accent} 16%, transparent) !important;
        box-shadow: 0 0 0 1px ${accent} inset, 0 6px 18px color-mix(in srgb, ${accent} 18%, transparent) !important;
      }
      body.embed-settings .sp-name { color: ${text} !important; }
      body.embed-settings .sp-desc { color: ${textFaint} !important; }
      body.embed-settings .opt {
        padding: 8px 10px !important;
        border: 1px solid transparent !important;
        border-radius: 11px !important;
      }
      body.embed-settings .opt:hover {
        border-color: ${border} !important;
        background: color-mix(in srgb, ${text} 4%, transparent) !important;
      }
      body.embed-settings .opt-txt b,
      body.embed-settings .ctl-head label,
      body.embed-settings .stepper .st-label { color: ${text} !important; }
      body.embed-settings .opt-txt span { color: ${textFaint} !important; }
      body.embed-settings .ctl-head output { color: ${accent} !important; }
      body.embed-settings .switch {
        background: color-mix(in srgb, ${text} 14%, transparent) !important;
        border-color: ${border} !important;
      }
      body.embed-settings .switch[aria-checked=true] {
        background: linear-gradient(90deg, ${accent}, color-mix(in srgb, ${accent} 62%, ${surfaceStrong})) !important;
        border-color: transparent !important;
      }
      body.embed-settings .switch .knob { background: ${text} !important; }
      body.embed-settings .switch[aria-checked=true] .knob { background: #fff !important; }
      body.embed-settings .stepper {
        padding: 8px 10px !important;
        border: 1px solid ${border} !important;
        border-radius: 11px !important;
        background: color-mix(in srgb, ${text} 3%, transparent) !important;
      }
      body.embed-settings .st-btn,
      body.embed-settings .abtn {
        border-color: ${border} !important;
        background: color-mix(in srgb, ${text} 4%, transparent) !important;
        color: ${textDim} !important;
      }
      body.embed-settings .st-btn:hover:not(:disabled),
      body.embed-settings .abtn:hover {
        border-color: ${accent} !important;
        color: ${accent} !important;
        box-shadow: 0 0 14px color-mix(in srgb, ${accent} 24%, transparent) !important;
      }
      body.embed-settings .st-val { color: ${text} !important; }
      body.embed-settings .divider { background: ${border} !important; }
      body.embed-settings .panel-tip {
        border: 1px solid ${border} !important;
        background: color-mix(in srgb, ${accent} 8%, transparent) !important;
        color: ${textDim} !important;
      }
      body.embed-settings .panel-tip b { color: ${accent} !important; }
      body.embed-settings .swatch { border-color: color-mix(in srgb, ${text} 20%, transparent) !important; }
      body.embed-settings .swatch.active { border-color: ${text} !important; }
      body.embed-settings input[type=range]::-webkit-slider-runnable-track {
        background: linear-gradient(90deg, ${accent}, color-mix(in srgb, ${accent} 55%, ${surfaceStrong})) !important;
      }
      body.embed-settings input[type=range].hue::-webkit-slider-runnable-track {
        background: linear-gradient(90deg, #ff5050, #ffc94d, #9ff05a, #33e0ff, #5b8cff, #a78bfa, #f472d0) !important;
      }
    `;
    doc.documentElement.style.colorScheme = lightSurface ? "light" : "dark";
  }

  private appearanceFontsSection(): HTMLElement {
    const settings = this.settings.get();
    const section = h("section", { class: "custom-card" });
    section.append(
      h("h2", { text: this.t("custom.fontFamily") }),
      this.settingRow(
        this.t("custom.fontFamily"),
        this.fontPicker(settings),
      ),
      this.settingRow(
        this.t("custom.iconPack"),
        this.select(
          [
            ["domicile", this.bi("Infinity", "Infinity")],
            ["rounded", this.bi("Скруглённые", "Rounded")],
            ["outline", this.bi("Контурные", "Outline")],
            ["solid", this.bi("Заливные", "Solid")],
            ["duotone", this.bi("Дуотон", "Duotone")],
            ["glass", this.bi("Стекло", "Glass")],
            ["neon", this.bi("Неон", "Neon")],
            ["mono", this.bi("Моно", "Mono")],
            ["pixel", this.bi("Пиксельные", "Pixel")],
            ["retro", this.bi("Ретро", "Retro")],
          ],
          settings.iconPack,
          (value) => this.settings.set({ iconPack: value as Settings["iconPack"] }),
        ),
      ),
      this.settingRow(
        this.t("custom.iconTheme"),
        this.themePicker("icon", settings.iconTheme, (value) =>
          this.settings.set({ iconTheme: value }),
        ),
      ),
      this.settingRow(
        this.t("custom.cursorTheme"),
        this.themePicker("cursor", settings.cursorTheme, (value) =>
          this.settings.set({ cursorTheme: value }),
        ),
      ),
      this.settingRow(
        this.t("custom.cursorSize"),
        this.range(settings.cursorSize, 16, 64, (value) =>
          this.settings.set({ cursorSize: Math.round(value) }),
        ),
      ),
      h("p", { class: "settings-note", text: this.t("custom.fontsHint") }),
      this.assetRow("font", this.t("custom.installFont")),
      this.assetRow("icons", this.t("custom.installIcons")),
      this.assetRow("cursors", this.t("custom.installCursors")),
    );
    return section;
  }

  private themeDesignSection(): HTMLElement {
    const settings = this.settings.get();
    const theme = settings.customTheme;
    const section = h("section", { class: "custom-card" });
    section.append(h("h2", { text: this.t("custom.customTheme") }));
    const fields: readonly [keyof typeof theme, string][] = [
      ["background", this.t("custom.themeBackground")],
      ["gradientFrom", this.t("custom.themeGradientFrom")],
      ["gradientTo", this.t("custom.themeGradientTo")],
      ["surface", this.t("custom.themeSurface")],
      ["surfaceStrong", this.t("custom.themeSurfaceStrong")],
      ["surfaceSoft", this.t("custom.themeSurfaceSoft")],
      ["text", this.t("custom.themeText")],
      ["textDim", this.t("custom.themeTextDim")],
      ["accent", this.t("custom.accent")],
      ["border", this.t("custom.themeBorder")],
      ["borderStrong", this.t("custom.themeBorderStrong")],
      ["panel", this.t("custom.themePanel")],
      ["dock", this.t("custom.themeDock")],
      ["window", this.t("custom.themeWindow")],
      ["launcher", this.t("custom.themeLauncher")],
      ["popover", this.t("custom.themePopover")],
    ];
    for (const [key, label] of fields) {
      section.append(
        this.settingRow(
          label,
          this.color(theme[key], (value) =>
            this.settings.set({ customTheme: { ...this.settings.get().customTheme, [key]: value } }),
          ),
        ),
      );
    }
    const backgroundInput = this.textInput(theme.backgroundImage, (value) =>
      this.settings.set({ customTheme: { ...this.settings.get().customTheme, backgroundImage: value } }),
    ) as HTMLInputElement;
    const saveBackground = (value: string): void => {
      backgroundInput.value = value;
      this.settings.set({
        customTheme: { ...this.settings.get().customTheme, backgroundImage: value },
      });
    };
    const backgroundPicker = h("input", {
      attrs: {
        type: "file",
        accept: "image/png,image/jpeg,image/webp,image/gif,image/svg+xml",
      },
      style: { display: "none" },
    }) as HTMLInputElement;
    backgroundPicker.addEventListener("change", () => {
      const file = backgroundPicker.files?.[0];
      if (file === undefined) return;
      if (file.size > 1_500_000) {
        this.onNotify?.(this.t("custom.themeImageTooLarge"));
        backgroundPicker.value = "";
        return;
      }
      const reader = new FileReader();
      reader.addEventListener("load", () => {
        const data = typeof reader.result === "string" ? reader.result : "";
        if (data !== "") saveBackground(data);
      });
      reader.addEventListener("error", () => this.onNotify?.(this.t("custom.themeImageReadFailed")));
      reader.readAsDataURL(file);
      backgroundPicker.value = "";
    });
    section.append(
      this.settingRow(
        this.t("custom.themeBackgroundImage"),
        h(
          "span",
          { class: "icon-input-row" },
          backgroundInput,
          h("button", {
            class: "secondary-button",
            text: this.t("custom.themeImageChoose"),
            on: { click: () => backgroundPicker.click() },
          }),
          h("button", {
            class: "secondary-button",
            text: this.t("custom.themeImageClear"),
            on: { click: () => saveBackground("") },
          }),
          backgroundPicker,
        ),
      ),
      ...GRADIENT_SURFACES.map((config) => this.gradientEditor(config)),
      this.settingRow(
        this.t("custom.fontFamily"),
        this.fontPicker(settings),
      ),
      this.settingRow(
        this.t("custom.iconPack"),
        this.select(
          [
            ["domicile", this.bi("Infinity", "Infinity")],
            ["rounded", this.bi("Скруглённые", "Rounded")],
            ["outline", this.bi("Контурные", "Outline")],
            ["solid", this.bi("Заливные", "Solid")],
            ["duotone", this.bi("Дуотон", "Duotone")],
            ["glass", this.bi("Стекло", "Glass")],
            ["neon", this.bi("Неон", "Neon")],
            ["mono", this.bi("Моно", "Mono")],
            ["pixel", this.bi("Пиксельные", "Pixel")],
            ["retro", this.bi("Ретро", "Retro")],
          ],
          settings.iconPack,
          (value) => this.settings.set({ iconPack: value as Settings["iconPack"] }),
        ),
      ),
      this.settingRow(
        this.t("custom.iconTheme"),
        this.themePicker("icon", settings.iconTheme, (value) =>
          this.settings.set({ iconTheme: value }),
        ),
      ),
      this.settingRow(
        this.t("custom.cursorTheme"),
        this.themePicker("cursor", settings.cursorTheme, (value) =>
          this.settings.set({ cursorTheme: value }),
        ),
      ),
      this.settingRow(
        this.t("custom.cursorSize"),
        this.range(settings.cursorSize, 16, 64, (value) => this.settings.set({ cursorSize: Math.round(value) })),
      ),
      h("p", { class: "settings-note", text: this.t("custom.fontsHint") }),
      this.assetRow("font", this.t("custom.installFont")),
      this.assetRow("icons", this.t("custom.installIcons")),
      this.assetRow("cursors", this.t("custom.installCursors")),
    );
    return section;
  }

  private gradientEditor(config: (typeof GRADIENT_SURFACES)[number]): HTMLElement {
    const settings = this.settings.get();
    const theme = settings.customTheme;
    const options = settings.gradientOptions[config.surface];
    const current = theme[config.gradientKey];
    const found = current.match(/#[0-9a-f]{6}/gi) ?? [];
    let palette = options.palette;
    let from = found[0] ?? "#5ee7df";
    let to = found[1] ?? "#7aa2ff";
    let style: GradientStyle = options.style;
    let angle = options.angle;

    if (found.length >= 2) {
      const first = found[0];
      const second = found[1];
      if (first !== undefined && second !== undefined) {
        const preset = GRADIENT_PALETTES.find(
          (item) =>
            item.colors[0].toLowerCase() === first.toLowerCase() &&
            item.colors[1].toLowerCase() === second.toLowerCase(),
        );
        palette = preset?.id ?? "custom";
      }
    } else {
      const preset = GRADIENT_PALETTES.find((item) => item.id === palette) ?? GRADIENT_PALETTES[0];
      if (preset !== undefined) {
        from = preset.colors[0];
        to = preset.colors[1];
      }
    }

    const checkbox = h("input", { class: "checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
    checkbox.checked = current.trim() !== "";
    const preview = h("span", { class: "gradient-preview" });
    const setPreview = (): void => {
      const latest = this.settings.get().customTheme;
      preview.style.background = latest[config.gradientKey] || latest[config.colorKey];
    };
    setPreview();

    const fromInput = h("input", {
      class: "color-input",
      attrs: { type: "color", value: from, title: this.t("custom.gradientFrom") },
    }) as HTMLInputElement;
    const toInput = h("input", {
      class: "color-input",
      attrs: { type: "color", value: to, title: this.t("custom.gradientTo") },
    }) as HTMLInputElement;
    const paletteButtons = new Map<string, HTMLButtonElement>();
    const syncPalette = (): void => {
      for (const [id, button] of paletteButtons) button.classList.toggle("active", id === palette);
    };
    const apply = (): void => {
      const latest = this.settings.get();
      const value = checkbox.checked ? gradientCss(style, angle, from, to) : "";
      this.settings.set({
        gradientOptions: {
          ...latest.gradientOptions,
          [config.surface]: { style, angle, palette },
        },
        customTheme: { ...latest.customTheme, [config.gradientKey]: value },
      });
      controls.hidden = !checkbox.checked;
      setPreview();
      syncPalette();
    };

    const palettes = h("div", { class: "gradient-palettes" });
    for (const preset of GRADIENT_PALETTES) {
      const button = h("button", {
        class: "gradient-palette",
        attrs: { title: preset.id, "aria-label": preset.id },
        style: { background: `linear-gradient(135deg, ${preset.colors[0]}, ${preset.colors[1]})` },
        on: {
          click: () => {
            palette = preset.id;
            from = preset.colors[0];
            to = preset.colors[1];
            fromInput.value = from;
            toInput.value = to;
            apply();
          },
        },
      }) as HTMLButtonElement;
      paletteButtons.set(preset.id, button);
      palettes.append(button);
    }
    syncPalette();

    fromInput.addEventListener("input", () => {
      from = fromInput.value;
      palette = "custom";
      apply();
    });
    toInput.addEventListener("input", () => {
      to = toInput.value;
      palette = "custom";
      apply();
    });
    checkbox.addEventListener("change", apply);

    const styleSelect = this.select(
      [
        ["linear", this.t("custom.gradientLinear")],
        ["radial", this.t("custom.gradientRadial")],
        ["conic", this.t("custom.gradientConic")],
      ],
      style,
      (value) => {
        style = value as GradientStyle;
        apply();
      },
    );
    const angleSelect = this.select(
      [
        ["45", "↗ 45°"],
        ["90", "→ 90°"],
        ["135", "↘ 135°"],
        ["180", "↓ 180°"],
        ["225", "↙ 225°"],
        ["270", "← 270°"],
        ["315", "↖ 315°"],
        ["0", "↑ 0°"],
      ],
      String(angle),
      (value) => {
        angle = Number(value);
        apply();
      },
    );

    const controls = h(
      "div",
      { class: "gradient-controls" },
      palettes,
      h(
        "div",
        { class: "gradient-controls-grid" },
        h(
          "label",
          { class: "gradient-color-field" },
          h("span", { text: this.t("custom.gradientFrom") }),
          fromInput,
        ),
        h(
          "label",
          { class: "gradient-color-field" },
          h("span", { text: this.t("custom.gradientTo") }),
          toInput,
        ),
        this.settingRow(this.t("custom.gradientStyle"), styleSelect),
        this.settingRow(this.t("custom.gradientDirection"), angleSelect),
      ),
    );
    controls.hidden = !checkbox.checked;

    return h(
      "div",
      { class: "gradient-editor" },
      h(
        "div",
        { class: "gradient-header" },
        h(
          "div",
          { class: "gradient-title" },
          h("b", { text: this.t(config.labelKey) }),
          h("label", { class: "rule-toggle" }, checkbox, h("span", { text: this.t("custom.useGradient") })),
        ),
        preview,
      ),
      controls,
    );
  }

  private assetRow(kind: "font" | "icons" | "cursors", label: string): HTMLElement {
    const input = h("input", {
      class: "custom-app-search",
      attrs: { type: "text", placeholder: this.t("custom.assetPath"), spellcheck: "false" },
    }) as HTMLInputElement;
    return h(
      "div",
      { class: "asset-install" },
      h("span", { text: label }),
      input,
      h("button", {
        class: "secondary-button",
        text: this.t("custom.install"),
        on: { click: () => void this.installAsset(kind, input.value.trim()) },
      }),
    );
  }

  private async installAsset(kind: "font" | "icons" | "cursors", path: string): Promise<void> {
    if (path === "") return;
    const name = path.split(/[\\/]/).pop() ?? path;
    try {
      if (kind === "font") {
        const data = await this.domicile.files.read(path);
        const bytes = resultOr<Uint8Array>(data, new Uint8Array());
        if (bytes.length === 0) throw new Error("empty file");
        await this.domicile.files.write(`.local/share/fonts/${name}`, bytes);
        await this.domicile.processes.run(["fc-cache", "-f"]);
      } else {
        const destination = kind === "icons" ? ".local/share/icons" : ".icons";
        await this.domicile.files.createDir?.(destination);
        const result = await this.domicile.processes.run(["tar", "-xf", path, "-C", destination]);
        const ran = resultOr<{ code?: number; stderr?: string }>(result, {});
        if (ran.code !== undefined && ran.code !== 0) throw new Error(ran.stderr ?? "tar failed");
        if (kind === "icons") {
          await this.domicile.processes.run(["gtk-update-icon-cache", "-f", "-t", destination]);
        }
      }
      if (kind === "font") this.appearanceFonts = null;
      else this.appearanceThemesPromise = null;
      this.onNotify?.(this.t("custom.installed"));
      if (this.element !== null) this.renderContent();
    } catch (error) {
      console.error("infinity-domicile: asset install failed", error);
      this.onNotify?.(this.t("custom.installFailed"));
    }
  }

  private widgetsSection(): HTMLElement {
    const section = h("section", { class: "custom-card widget-builder" });
    section.append(
      h("h2", { text: this.t("custom.widgetsTitle") }),
      h("p", { class: "settings-note", text: this.t("custom.widgetsHint") }),
    );

    const addWidget = (type: WidgetType, preset?: WidgetPreset): void => {
      const widgets = this.settings.get().widgets;
      const index = widgets.length;
      const widget = createWidget(type, index);
      if (preset !== undefined) {
        widget.width = preset.width;
        widget.height = preset.height;
        widget.color = preset.color;
        widget.radius = preset.radius;
        widget.opacity = preset.opacity;
        widget.title = preset.title ?? preset.label[this.settings.get().language === "ru" ? "ru" : "en"];
        widget.text = preset.text ?? widget.text;
        widget.city = preset.city ?? widget.city;
        widget.value = preset.value ?? widget.value;
        if (preset.code !== undefined) writeWidgetCode(widget.id, preset.code);
      }
      this.settings.set({ widgets: [...widgets, widget] });
      this.renderContent();
    };

    const categoryRail = h("div", { class: "widget-category-rail" });
    const presetGrid = h("div", { class: "widget-preset-grid" });
    const presetSearch = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "search",
        placeholder: this.bi("Поиск шаблонов…", "Search presets…"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    presetSearch.value = this.widgetQuery;
    const drawPresets = (): void => {
      const query = this.widgetQuery.trim().toLowerCase();
      const category = this.widgetCategory;
      const language = this.settings.get().language === "ru" ? "ru" : "en";
      replace(
        presetGrid,
        ...WIDGET_PRESETS.filter((preset) => {
          if (!this.developerEnabled() && (preset.type === "custom" || preset.type === "python")) {
            return false;
          }
          if (category !== "all" && preset.category !== category) return false;
          if (query === "") return true;
          return `${preset.label[language]} ${preset.description[language]} ${preset.type} ${preset.category}`
            .toLowerCase()
            .includes(query);
        }).map((preset) => {
          const accent = preset.color ?? "#7aa2ff";
          const button = h(
            "button",
            {
              class: "widget-preset",
              attrs: { title: preset.description[language] },
              style: { "--widget-accent": accent } as unknown as Partial<CSSStyleDeclaration>,
              on: { click: () => addWidget(preset.type, preset) },
            },
            h("span", { class: "widget-preset-visual" }, icon(widgetIconName(preset.type), 18)),
            h(
              "span",
              { class: "widget-preset-copy" },
              h("b", { text: preset.label[language] }),
              h("small", { text: preset.description[language] }),
            ),
            h("span", { class: "widget-preset-add" }, icon("plus", 13)),
          );
          return button;
        }),
      );
      if (presetGrid.childElementCount === 0) {
        presetGrid.append(
          h("p", { class: "custom-empty", text: this.t("custom.noMatches") }),
        );
      }
    };
    const drawCategories = (): void => {
      const language = this.settings.get().language === "ru" ? "ru" : "en";
      const categories: readonly { id: WidgetCategoryId | "all"; label: { ru: string; en: string } }[] = [
        { id: "all", label: { ru: "Все", en: "All" } },
        ...WIDGET_CATEGORIES.filter(
          (category) => this.developerEnabled() || category.id !== "custom",
        ),
      ];
      replace(
        categoryRail,
        ...categories.map((category) =>
          h("button", {
            class: `widget-category ${this.widgetCategory === category.id ? "active" : ""}`,
            text: category.label[language],
            on: {
              click: () => {
                this.widgetCategory = category.id;
                drawCategories();
                drawPresets();
              },
            },
          }),
        ),
      );
    };
    presetSearch.addEventListener("input", () => {
      this.widgetQuery = presetSearch.value;
      drawPresets();
    });
    drawCategories();
    drawPresets();

    const allTypes = h("div", { class: "widget-add-grid" });
    for (const type of WIDGET_TYPES) {
      if (type === "python") continue;
      if (type === "custom" && !this.developerEnabled()) continue;
      allTypes.append(
        h(
          "button",
          {
            class: "widget-add",
            attrs: { title: this.t(widgetLabelKey(type)) },
            on: { click: () => addWidget(type) },
          },
          icon("plus", 14),
          h("span", { text: this.t(widgetLabelKey(type)) }),
        ),
      );
    }
    const allTypesDetails = h(
      "details",
      { class: "widget-all-types" },
      h("summary", { text: this.bi("Все типы виджетов", "All widget types") }),
      allTypes,
    );

    const pythonButton = this.developerEnabled()
      ? h("button", {
          class: "secondary-button danger python-add",
          text: this.t("custom.pythonUnsafe"),
          on: {
            click: async () => {
              const confirmed = await this.modal.confirm({
                title: this.t("custom.pythonUnsafe"),
                message: this.t("custom.pythonWarning"),
                confirmText: this.t("custom.pythonUnsafe"),
                cancelText: this.t("modal.cancel"),
                acknowledge: this.t("modal.understandRisk"),
                danger: true,
              });
              if (!confirmed) return;
              addWidget("python");
            },
          },
        })
      : null;

    section.append(
      h(
        "div",
        { class: "widget-builder-tools" },
        presetSearch,
        categoryRail,
      ),
      presetGrid,
      h(
        "div",
        { class: "widget-builder-secondary" },
        allTypesDetails,
        pythonButton,
      ),
      this.widgetRepositories(),
      this.widgetImportExport(),
    );

    const widgets = this.settings.get().widgets;
    section.append(
      h(
        "div",
        { class: "widget-builder-list-head" },
        h("h3", { text: this.bi("Виджеты на столе", "Widgets on the desktop") }),
        h("code", { class: "inspector-count", text: String(widgets.length) }),
      ),
    );
    if (widgets.length === 0) {
      section.append(h("p", { class: "custom-empty", text: this.t("custom.widgetsEmpty") }));
      return section;
    }
    for (const [index, widget] of widgets.entries()) {
      section.append(this.widgetConfigCard(widget, index));
    }
    return section;
  }

  private widgetConfigCard(widget: WidgetInstance, index: number): HTMLElement {
    const card = h("div", { class: "widget-config" });
    const update = (patch: Partial<WidgetInstance>): void => {
      const next = this.settings.get().widgets.map((item) =>
        item.id === widget.id ? { ...item, ...patch } : item,
      );
      this.settings.set({ widgets: next });
    };
    const move = (delta: number): void => {
      const list = [...this.settings.get().widgets];
      const from = list.findIndex((item) => item.id === widget.id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= list.length) return;
      const [moved] = list.splice(from, 1);
      if (moved === undefined) return;
      list.splice(to, 0, moved);
      this.settings.set({ widgets: list });
      this.renderContent();
    };
    const accent = widget.color ?? "#7aa2ff";
    const preview = h(
      "span",
      {
        class: "widget-config-preview",
        style: { "--widget-accent": accent } as unknown as Partial<CSSStyleDeclaration>,
      },
      icon(widgetIconName(widget.type), 18),
    );
    const swatches = h(
      "div",
      { class: "widget-swatches" },
      ...["#7aa2ff", "#ff7ab6", "#7ce3b0", "#ffc857", "#b58cff", "#ff8f6b"].map((color) =>
        h("button", {
          class: `widget-swatch ${accent === color ? "active" : ""}`,
          attrs: { title: color },
          style: { background: color },
          on: { click: () => update({ color }) },
        }),
      ),
      this.color(accent, (value) => update({ color: value })),
    );
    const iconButton = (
      title: string,
      html: string,
      onClick: () => void,
      disabled = false,
    ): HTMLButtonElement =>
      h("button", {
        class: "icon-button",
        attrs: { title, "aria-label": title, disabled: disabled ? "true" : undefined },
        html,
        on: { click: onClick },
      }) as HTMLButtonElement;

    card.append(
      h(
        "header",
        { class: "widget-config-head" },
        preview,
        h(
          "div",
          { class: "widget-config-title" },
          h("b", { text: widget.title ?? this.t(widgetLabelKey(widget.type)) }),
          h("code", { text: `${widget.type} · #${index + 1}` }),
        ),
        h("span", { class: "widget-spacer" }),
        iconButton(
          this.bi("Выше", "Move up"),
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 15 6-6 6 6"/></svg>',
          () => move(-1),
          index === 0,
        ),
        iconButton(
          this.bi("Ниже", "Move down"),
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>',
          () => move(1),
          index === this.settings.get().widgets.length - 1,
        ),
        iconButton(
          this.bi("Сбросить виджет", "Reset widget"),
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 9a7 7 0 0 1 11.5-1.6L20 12M4 12l2.4 4.6A7 7 0 0 0 17.9 15"/></svg>',
          () => {
            const fresh = createWidget(widget.type, index);
            fresh.id = widget.id;
            fresh.x = widget.x;
            fresh.y = widget.y;
            removeWidgetCode(widget.id);
            this.settings.set({
              widgets: this.settings.get().widgets.map((item) =>
                item.id === widget.id ? fresh : item,
              ),
            });
            this.onNotify?.(this.bi("Виджет сброшен", "Widget reset"));
            this.renderContent();
          },
        ),
        iconButton(
          this.bi("Дублировать", "Duplicate"),
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
          () => {
            const copy: WidgetInstance = {
              ...widget,
              id: createWidget(widget.type, index).id,
              x: widget.x + 24,
              y: widget.y + 24,
            };
            const code = readWidgetCode(widget.id);
            if (code.html !== "" || code.css !== "" || code.js !== "" || code.python !== "") {
              writeWidgetCode(copy.id, code);
            }
            this.settings.set({ widgets: [...this.settings.get().widgets, copy] });
            this.renderContent();
          },
        ),
        iconButton(
          this.t("custom.ruleRemove"),
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6"/></svg>',
          () => {
            this.settings.set({
              widgets: this.settings.get().widgets.filter((item) => item.id !== widget.id),
            });
            removeWidgetCode(widget.id);
            this.renderContent();
          },
        ),
      ),
      h(
        "div",
        { class: "widget-config-body" },
        this.settingRow(
          this.t("custom.extensionName"),
          this.textInput(widget.title ?? "", (value) => update({ title: value })),
        ),
        h(
          "div",
          { class: "widget-config-group" },
          h("span", { class: "widget-config-label", text: this.t("custom.widgetColor") }),
          swatches,
        ),
        h(
          "div",
          { class: "widget-config-grid" },
          this.settingRow("X", this.range(widget.x, 0, 3000, (value) => update({ x: Math.round(value) }))),
          this.settingRow("Y", this.range(widget.y, 0, 2000, (value) => update({ y: Math.round(value) }))),
          this.settingRow("W", this.range(widget.width, 140, 1200, (value) => update({ width: Math.round(value) }))),
          this.settingRow("H", this.range(widget.height, 80, 900, (value) => update({ height: Math.round(value) }))),
          this.settingRow(
            this.t("custom.widgetOpacity"),
            this.range(Math.round((widget.opacity ?? 1) * 100), 20, 100, (value) =>
              update({ opacity: value / 100 }),
            ),
          ),
          this.settingRow(
            "Radius",
            this.range(widget.radius ?? 18, 0, 36, (value) => update({ radius: Math.round(value) })),
          ),
        ),
        widget.type === "python" && this.developerEnabled()
          ? this.pythonWidgetEditor(widget, update)
          : null,
        h(
          "details",
          { class: "widget-content-fields" },
          h("summary", { text: this.bi("Контент", "Content") }),
          widget.type !== "python"
            ? this.settingRow(
                this.t("custom.widgetText"),
                this.widgetTextArea(widget.text ?? "", (value) => update({ text: value })),
              )
            : null,
          this.settingRow(
            this.t("custom.widgetCity"),
            this.textInput(widget.city ?? "", (value) => update({ city: value })),
          ),
          this.settingRow(
            this.t("custom.widgetValue"),
            this.textInput(widget.value ?? "", (value) => update({ value })),
          ),
        ),
        widget.type === "custom" && this.developerEnabled() ? this.customWidgetEditor(widget) : null,
      ),
    );
    return card;
  }

  private customWidgetEditor(widget: WidgetInstance): HTMLElement {
    const code = readWidgetCode(widget.id);
    const frame = h("iframe", {
      class: "widget-code-frame",
      attrs: {
        sandbox: "allow-scripts",
        title: this.bi("Предпросмотр виджета", "Widget preview"),
      },
    }) as HTMLIFrameElement;
    const htmlArea = this.codeArea(code.html, '<!-- HTML -->', 7);
    const cssArea = this.codeArea(code.css, "/* CSS */", 6);
    const jsArea = this.codeArea(code.js, "// JavaScript (sandbox)", 5);
    const pythonArea = this.codeArea(code.python, "# Python (desktop runtime only)", 4);
    const status = h("span", {
      class: "widget-code-status",
      text: this.bi("HTML/CSS предпросмотр", "HTML/CSS preview"),
    });
    const scriptToggle = h("input", {
      class: "checkbox",
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    scriptToggle.checked = widget.scriptEnabled === true;
    const setScriptEnabled = (value: boolean): void => {
      this.settings.set({
        widgets: this.settings.get().widgets.map((item) =>
          item.id === widget.id ? { ...item, scriptEnabled: value || undefined } : item,
        ),
      });
    };
    scriptToggle.addEventListener("change", async () => {
      if (!scriptToggle.checked) {
        setScriptEnabled(false);
        status.textContent = this.bi("JS на столе выключен", "Desktop JS disabled");
        return;
      }
      const confirmed = await this.modal.confirm({
        title: this.bi("Выполнять JS виджета?", "Run widget JS?"),
        message: this.bi(
          "Скрипт будет выполняться в изолированном iframe на рабочем столе. У него нет доступа к DOM оболочки, файлам и командам, но он может делать сетевые запросы. Включайте только доверенный код.",
          "The script will run in an isolated iframe on the desktop. It cannot access the shell DOM, files or commands, but it can make network requests. Enable only trusted code.",
        ),
        confirmText: this.t("modal.continue"),
        cancelText: this.t("modal.cancel"),
        acknowledge: this.t("modal.understandRisk"),
        danger: true,
      });
      if (!confirmed) {
        scriptToggle.checked = false;
        return;
      }
      setScriptEnabled(true);
      status.textContent = this.bi("JS включён в песочнице", "Sandbox JS enabled");
    });

    const documentFor = (includeJs: boolean): string =>
      this.sandboxDocument({
        html: htmlArea.value,
        css: cssArea.value,
        js: jsArea.value,
        includeJs,
      });
    const preview = (includeJs = false): void => {
      frame.srcdoc = documentFor(includeJs);
    };
    preview();
    htmlArea.addEventListener("input", () => preview());
    cssArea.addEventListener("input", () => preview());
    const saveCode = (): void => {
      writeWidgetCode(widget.id, {
        html: htmlArea.value,
        css: cssArea.value,
        js: jsArea.value,
        python: pythonArea.value,
      });
      // Nudge the shell's settings subscribers so the live widget re-renders.
      this.settings.set({
        widgets: this.settings.get().widgets.map((item) =>
          item.id === widget.id ? { ...item } : item,
        ),
      });
      status.textContent = this.bi("Код сохранён", "Code saved");
      this.onNotify?.(this.bi("Код виджета сохранён", "Widget code saved"));
    };
    const runJs = async (): Promise<void> => {
      if (jsArea.value.trim() === "") return;
      const confirmed = await this.modal.confirm({
        title: this.bi("Запустить JS в песочнице?", "Run JS in the sandbox?"),
        message: this.bi(
          "JavaScript выполнится в изолированном iframe без доступа к оболочке. Это предпросмотр; на рабочем столе код запускается только при включённом переключателе ниже.",
          "JavaScript will run in an isolated iframe without shell access. This is a preview; on the desktop it only runs when the toggle below is enabled.",
        ),
        confirmText: this.t("custom.jsDomRun"),
        cancelText: this.t("modal.cancel"),
        acknowledge: this.t("modal.understandRisk"),
        danger: true,
      });
      if (!confirmed) return;
      preview(true);
      status.textContent = this.bi("JS выполняется в песочнице", "JS running in sandbox");
    };

    const buttons = h(
      "div",
      { class: "widget-code-actions" },
      h("button", { class: "secondary-button", text: this.bi("Обновить", "Refresh"), on: { click: () => preview() } }),
      h("button", { class: "secondary-button danger", text: this.bi("Запустить JS в песочнице", "Run JS in sandbox"), on: { click: () => void runJs() } }),
      h("button", { class: "primary-button", text: this.bi("Сохранить код", "Save code"), on: { click: saveCode } }),
      status,
    );

    return h(
      "details",
      { class: "widget-code-editor", attrs: { open: "true" } },
      h("summary", {}, icon("terminal", 14), h("span", { text: this.bi("Свой виджет: HTML / CSS / JS", "Custom widget: HTML / CSS / JS") })),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "HTML и CSS рендерятся в scoped shadow root; скрипты и inline on* вырезаются. JavaScript можно включить для рабочего стола: он выполнится в изолированном iframe без доступа к оболочке. Python-код хранится, но не запускается.",
          "HTML and CSS render in a scoped shadow root; scripts and inline on* handlers are stripped. Desktop JavaScript is opt-in and runs in an isolated iframe without shell access. Python code is stored but not executed.",
        ),
      }),
      frame,
      h("p", { class: "widget-code-label", text: "HTML" }),
      htmlArea,
      h("p", { class: "widget-code-label", text: "CSS" }),
      cssArea,
      h("p", { class: "widget-code-label", text: "JS" }),
      jsArea,
      h(
        "label",
        { class: "rule-toggle widget-script-toggle" },
        scriptToggle,
        h("span", { text: this.bi("Выполнять JS на рабочем столе (sandbox)", "Run JS on the desktop (sandbox)") }),
      ),
      buttons,
      h(
        "details",
        { class: "widget-code-python" },
        h("summary", { text: this.bi("Python (не запускается)", "Python (not executed)") }),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Python-код хранится как часть расширения и никогда не запускается браузером. Для запуска нужен отдельный Desktop API и подтверждение риска.",
            "Python is stored with the extension and never executed by the browser. Running it needs a separate desktop API and a risk acknowledgement.",
          ),
        }),
        pythonArea,
      ),
    );
  }

  private codeArea(value: string, placeholder: string, rows: number): HTMLTextAreaElement {
    const area = h("textarea", {
      class: "widget-builder-area widget-code-area",
      attrs: { rows: String(rows), spellcheck: "false", placeholder },
    }) as HTMLTextAreaElement;
    area.value = value;
    return area;
  }

  /**
   * Sandboxed preview document shared by custom widgets and extensions. The
   * iframe has no same-origin access, a restrictive CSP, shell-like design
   * tokens, and a tiny mock desktop for extension CSS that targets .panel /
   * .window / .dock.
   */
  private sandboxDocument(options: {
    html: string;
    css: string;
    js: string;
    includeJs: boolean;
    shellMock?: boolean;
  }): string {
    const safeHtml = options.includeJs
      ? options.html
      : options.html.replace(/<script[\s\S]*?<\/script>/gi, "");
    const script = options.includeJs
      ? `<script>${options.js.replace(/<\/script/gi, "<\\/script")}<\/script>`
      : "";
    const policy = options.includeJs
      ? "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; script-src 'unsafe-inline'"
      : "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:";
    const mock =
      options.shellMock === true
        ? `<div class="preview-stage">
            <div class="panel"><b>● InfinityOS</b><span>Panel</span></div>
            <div class="window focused">
              <div class="titlebar"><span>Preview window</span><span class="preview-dots">● ● ●</span></div>
              <div class="window-body">This mock desktop lets shell CSS preview live.</div>
            </div>
            <div class="dock"><span class="preview-dock-dot"></span><span class="preview-dock-dot"></span><span class="preview-dock-dot"></span></div>
          </div>`
        : "";
    const baseCss = `
      :root {
        --accent: #7aa2ff;
        --accent-soft: rgba(122, 162, 255, 0.18);
        --text: #e9edf8;
        --text-dim: #aab4c8;
        --text-faint: #7b879e;
        --border: rgba(255, 255, 255, 0.14);
        --border-strong: rgba(255, 255, 255, 0.22);
        --glass-strong: rgba(20, 25, 39, 0.94);
        --surface: #10141f;
        --surface-strong: #171c2a;
        --surface-soft: #1c2233;
        --font: "Inter", "Noto Sans", "DejaVu Sans", system-ui, sans-serif;
        --window-radius: 16px;
        --gaps: 10px;
      }
      html, body {
        margin: 0;
        min-height: 100%;
        box-sizing: border-box;
        background: #0d1220;
        color: var(--text);
        font-family: var(--font);
        font-size: 12px;
        color-scheme: dark;
      }
      *, *::before, *::after { box-sizing: border-box; }
      .preview-stage {
        min-height: 160px;
        display: flex;
        flex-direction: column;
        gap: 9px;
        padding: 13px;
        background:
          radial-gradient(80% 70% at 15% 0%, rgba(122, 162, 255, 0.16), transparent 60%),
          linear-gradient(150deg, #0b1020, #10141f);
      }
      .preview-stage .panel,
      .panel {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 30px;
        padding: 0 10px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--glass-strong);
        font-size: 10px;
      }
      .preview-stage .panel span,
      .panel span { margin-left: auto; color: var(--text-faint); }
      .preview-stage .window,
      .window {
        border-radius: var(--window-radius);
        border: 1px solid var(--border);
        background: color-mix(in srgb, var(--surface) 92%, transparent);
        overflow: hidden;
      }
      .preview-stage .window.focused,
      .window.focused { border-color: color-mix(in srgb, var(--accent) 55%, var(--border)); }
      .preview-stage .titlebar,
      .titlebar {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 30px;
        padding: 0 10px;
        background: var(--surface-strong);
        border-bottom: 1px solid var(--border);
        font-size: 10px;
      }
      .preview-dots { margin-left: auto; color: var(--text-faint); letter-spacing: 2px; }
      .preview-stage .window-body,
      .window-body { padding: 12px; color: var(--text-dim); font-size: 10px; }
      .preview-stage .dock,
      .dock {
        display: flex;
        gap: 6px;
        align-self: center;
        padding: 5px 7px;
        border-radius: 12px;
        border: 1px solid var(--border);
        background: var(--glass-strong);
      }
      .preview-dock-dot {
        width: 18px;
        height: 18px;
        border-radius: 6px;
        background: color-mix(in srgb, var(--accent) 26%, var(--surface-strong));
      }
    `;
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>${baseCss}${options.css}</style></head><body>${mock}${safeHtml}${script}</body></html>`;
  }

  private widgetRepositories(): HTMLElement {
    return new RepositoryBrowser({
      kind: "widgets",
      lang: this.settings.get().language,
      run: this.run ?? ((argv) => this.domicile.processes.run(argv).then((result) => resultOr<string>(result, ""))),
      onNotify: this.onNotify,
      confirm: (message) =>
        this.modal.confirm({
          title: this.bi("Репозитории виджетов", "Widget repositories"),
          message,
          confirmText: this.t("modal.continue"),
          cancelText: this.t("modal.cancel"),
          danger: true,
        }),
      installedWidget: (repository, entry) =>
        this.settings.get().widgets.some((widget) =>
          widgetHasRepositoryOrigin(widget, repository, entry),
        ),
      onInstallWidget: (repository, entry) => {
        const widgets = this.settings.get().widgets;
        const result = widgetFromRepository(repository, entry, widgets, widgets.length);
        if (result.code !== undefined) writeWidgetCode(result.widget.id, result.code);
        const next = result.replaced
          ? widgets.map((widget) => (widget.id === result.widget.id ? result.widget : widget))
          : [...widgets, result.widget];
        this.settings.set({ widgets: next });
        this.onNotify?.(
          this.bi(
            `Виджет «${entry.name}» ${result.replaced ? "обновлён" : "добавлен"}`,
            `Widget “${entry.name}” ${result.replaced ? "updated" : "installed"}`,
          ),
        );
        this.renderContent();
      },
    }).element();
  }

  private widgetImportExport(): HTMLElement {
    const payload = (): string => {
      const code = readWidgetCodeMap();
      const widgets = this.settings.get().widgets;
      const used: Record<string, CustomWidgetCode> = {};
      for (const widget of widgets) {
        const entry = code[widget.id];
        if (entry !== undefined) used[widget.id] = entry;
      }
      return JSON.stringify({ version: 1, widgets, code: used }, null, 2);
    };
    const output = h("textarea", {
      class: "json-area",
      attrs: { rows: "7", readonly: "true", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    output.value = payload();
    const input = h("textarea", {
      class: "json-area",
      attrs: {
        rows: "5",
        spellcheck: "false",
        placeholder: this.bi('{"version":1,"widgets":[…]}', '{"version":1,"widgets":[…]}'),
      },
    }) as HTMLTextAreaElement;
    const importWidgets = async (): Promise<void> => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(input.value);
      } catch {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      if (parsed === null || typeof parsed !== "object") {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      const source = parsed as Record<string, unknown>;
      const widgets = source.widgets;
      if (!Array.isArray(widgets)) {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      if (widgets.some((item) => (item as { type?: unknown } | null)?.type === "python")) {
        const confirmed = await this.modal.confirm({
          title: this.t("custom.pythonUnsafe"),
          message: this.t("custom.pythonWarning"),
          confirmText: this.t("custom.import"),
          cancelText: this.t("modal.cancel"),
          acknowledge: this.t("modal.understandRisk"),
          danger: true,
        });
        if (!confirmed) return;
      }
      // Keep the current design before replacing the widget set.
      await this.backups?.create("before-import");
      if (!this.settings.importJson(JSON.stringify({ widgets }))) {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      const codeSource = source.code;
      if (codeSource !== null && typeof codeSource === "object") {
        const map: Record<string, CustomWidgetCode> = {};
        for (const [id, value] of Object.entries(codeSource as Record<string, unknown>)) {
          if (typeof id !== "string" || id === "") continue;
          map[id] = normaliseWidgetCode(value);
        }
        writeWidgetCodeMap(map);
      }
      this.onNotify?.(this.t("custom.imported"));
      this.renderContent();
    };
    return h(
      "details",
      { class: "widget-import-export" },
      h("summary", {}, icon("layers", 14), h("span", { text: this.bi("Импорт / экспорт виджетов", "Widget import / export") })),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Экспорт включает геометрию, цвета, текст и код своих виджетов. Импорт заменяет текущий набор.",
          "Export includes geometry, colours, text and custom widget code. Import replaces the current set.",
        ),
      }),
      output,
      h(
        "div",
        { class: "custom-inline-actions" },
        h("button", {
          class: "secondary-button",
          text: this.bi("Копировать", "Copy"),
          on: {
            click: () => {
              output.value = payload();
              void copyText(output.value);
              this.onNotify?.(this.t("custom.exportCopied"));
            },
          },
        }),
      ),
      input,
      h(
        "div",
        { class: "custom-inline-actions" },
        h("button", {
          class: "primary-button",
          text: this.t("custom.import"),
          on: { click: () => void importWidgets() },
        }),
      ),
    );
  }

  private ruleCodeEditor(
    rule: AppRule,
    update: (patch: Partial<AppRule>) => void,
  ): HTMLElement {
    return h(
      "details",
      { class: "rule-code" },
      h("summary", { text: this.t("custom.ruleCode") }),
      h("p", { class: "settings-note", text: this.t("custom.ruleCodeHint") }),
      h("p", { class: "settings-note", text: this.t("custom.ruleCss") }),
      this.widgetTextArea(rule.css ?? "", (value) => update({ css: value })),
      h("p", { class: "settings-note", text: this.t("custom.ruleHtml") }),
      this.widgetTextArea(rule.html ?? "", (value) => update({ html: value })),
      h("p", { class: "settings-note", text: this.t("custom.ruleJsHint") }),
      this.widgetTextArea(rule.js ?? "", (value) => update({ js: value })),
    );
  }

  private widgetTextArea(value: string, onChange: (value: string) => void): HTMLElement {
    const area = h("textarea", {
      class: "widget-builder-area",
      attrs: { rows: "7", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    area.value = value;
    area.addEventListener("change", () => onChange(area.value));
    return area;
  }

  private pythonWidgetEditor(
    widget: WidgetInstance,
    update: (patch: Partial<WidgetInstance>) => void,
  ): HTMLElement {
    const panel = h(
      "div",
      { class: "danger-panel", attrs: { hidden: "true" } },
      h("p", { class: "settings-note", text: this.t("custom.pythonWarning") }),
      this.widgetTextArea(widget.text ?? "", (value) => update({ text: value })),
    );
    const toggle = h("button", {
      class: "secondary-button danger",
      text: this.t("custom.pythonShow"),
      on: {
        click: async () => {
          if (panel.hidden) {
            const confirmed = await this.modal.confirm({
              title: this.t("custom.pythonUnsafe"),
              message: this.t("custom.pythonWarning"),
              confirmText: this.t("custom.pythonShow"),
              cancelText: this.t("modal.cancel"),
              acknowledge: this.t("modal.understandRisk"),
              danger: true,
            });
            if (!confirmed) return;
            panel.hidden = false;
            toggle.textContent = this.t("custom.pythonHide");
          } else {
            panel.hidden = true;
            toggle.textContent = this.t("custom.pythonShow");
          }
        },
      },
    });
    return h("div", { class: "danger-block" }, toggle, panel);
  }

  private textInput(value: string, onChange: (value: string) => void): HTMLElement {
    const input = h("input", {
      class: "custom-app-search",
      attrs: { type: "text", value },
    }) as HTMLInputElement;
    input.addEventListener("change", () => onChange(input.value));
    return input;
  }

  private extensionsSection(): HTMLElement {
    const section = h("section", { class: "custom-card extension-builder" });
    const metaMap = readExtensionMeta();
    const persistMeta = (): void => {
      writeExtensionMeta(metaMap);
    };
    const addExtension = (template?: (typeof EXTENSION_TEMPLATES)[number]): void => {
      const templateLabel =
        template === undefined ? "" : template.label[this.settings.get().language === "ru" ? "ru" : "en"];
      const extension: ExtensionDef = {
        id: `ext-${Date.now().toString(36)}`,
        name: templateLabel === "" ? this.t("custom.extensionAdd") : templateLabel,
        enabled: true,
        css: template?.css ?? "",
        html: template?.html ?? "",
        js: template?.js ?? "",
        python: "",
        pythonEnabled: false,
        permissions: template?.permissions ?? [],
      };
      if (template !== undefined) {
        metaMap[extension.id] = {
          version: "1.0.0",
          author: "",
          description: template.description[this.settings.get().language === "ru" ? "ru" : "en"],
          icon: template.icon,
        };
        persistMeta();
      }
      this.settings.set({ extensions: [...this.settings.get().extensions, extension] });
      this.renderContent();
    };

    const templates = h("div", { class: "extension-template-grid" });
    for (const template of EXTENSION_TEMPLATES) {
      const language = this.settings.get().language === "ru" ? "ru" : "en";
      templates.append(
        h(
          "button",
          { class: "extension-template", on: { click: () => addExtension(template) } },
          h("span", { class: "extension-template-icon", text: template.icon }),
          h(
            "span",
            { class: "extension-template-copy" },
            h("b", { text: template.label[language] }),
            h("small", { text: template.description[language] }),
          ),
          h("span", { class: "extension-template-add" }, icon("plus", 13)),
        ),
      );
    }
    section.append(
      h("h2", { text: this.t("custom.extensionsTitle") }),
      h("p", { class: "settings-note", text: this.t("custom.extensionsHint") }),
      h(
        "div",
        { class: "extension-builder-head" },
        h("button", {
          class: "primary-button",
          text: this.t("custom.extensionAdd"),
          on: { click: () => addExtension() },
        }),
        h("span", {
          class: "settings-note",
          text: this.bi("Шаблоны ниже добавляют готовое расширение", "Templates below add a ready-made extension"),
        }),
      ),
      h("h3", { class: "extension-subhead", text: this.bi("Шаблоны", "Templates") }),
      templates,
      this.extensionRepositories(),
      this.extensionImportExport(),
    );

    const extensions = this.settings.get().extensions;
    if (extensions.length === 0) {
      section.append(h("p", { class: "custom-empty", text: this.t("custom.extensionsEmpty") }));
      return section;
    }
    for (const extension of extensions) {
      const meta = metaMap[extension.id] ?? emptyExtensionMeta();
      const update = (patch: Partial<ExtensionDef>): void => {
        this.settings.set({
          extensions: this.settings.get().extensions.map((item) =>
            item.id === extension.id ? { ...item, ...patch } : item,
          ),
        });
      };
      const updateMeta = (patch: Partial<ExtensionMeta>): void => {
        metaMap[extension.id] = { ...(metaMap[extension.id] ?? emptyExtensionMeta()), ...patch };
        persistMeta();
      };

      const name = this.textInput(extension.name, (value) => update({ name: value }));
      const version = this.textInput(meta.version, (value) => updateMeta({ version: value }));
      const author = this.textInput(meta.author, (value) => updateMeta({ author: value }));
      const description = this.textInput(meta.description, (value) => updateMeta({ description: value }));
      const iconField = this.textInput(meta.icon, (value) => updateMeta({ icon: value }));
      const enabled = h("input", { class: "checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
      enabled.checked = extension.enabled;
      enabled.addEventListener("change", () => update({ enabled: enabled.checked }));

      const permissions = new Set<ExtensionPermission>(extension.permissions ?? []);
      const permissionCopy: Record<ExtensionPermission, { ru: string; en: string; hintRu: string; hintEn: string }> = {
        commands: {
          ru: "Команды",
          en: "Commands",
          hintRu: "infinity.run() — выполнение команд оболочки",
          hintEn: "infinity.run() — execute shell commands",
        },
        http: {
          ru: "Сеть",
          en: "Network",
          hintRu: "infinity.http() — GET-запросы через оболочку",
          hintEn: "infinity.http() — GET requests through the shell",
        },
        clipboard: {
          ru: "Буфер",
          en: "Clipboard",
          hintRu: "infinity.clipboard.write() — запись в буфер",
          hintEn: "infinity.clipboard.write() — write to the clipboard",
        },
      };
      const permissionGrid = h("div", { class: "extension-permission-grid" });
      for (const permission of EXTENSION_PERMISSIONS) {
        const checkbox = h("input", { class: "checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
        checkbox.checked = permissions.has(permission);
        checkbox.addEventListener("change", async () => {
          if (permission === "commands" && checkbox.checked) {
            const confirmed = await this.modal.confirm({
              title: this.bi("Разрешить команды?", "Allow shell commands?"),
              message: this.bi(
                "Расширение сможет выполнять произвольные команды с правами пользователя. Выдавайте это право только коду, которому полностью доверяете.",
                "The extension will be able to run arbitrary commands with your user privileges. Grant this only to code you fully trust.",
              ),
              confirmText: this.t("modal.continue"),
              cancelText: this.t("modal.cancel"),
              acknowledge: this.t("modal.understandRisk"),
              danger: true,
            });
            if (!confirmed) {
              checkbox.checked = false;
              return;
            }
          }
          if (checkbox.checked) permissions.add(permission);
          else permissions.delete(permission);
          update({ permissions: [...permissions] });
        });
        const copy = permissionCopy[permission];
        permissionGrid.append(
          h(
            "label",
            { class: "extension-permission", attrs: { title: this.bi(copy.hintRu, copy.hintEn) } },
            checkbox,
            h("span", { text: this.bi(copy.ru, copy.en) }),
          ),
        );
      }
      const permissionBlock = h(
        "details",
        { class: "extension-permissions" },
        h("summary", {}, icon("shield", 13), h("span", { text: this.bi("Права API", "API permissions") })),
        h("p", {
          class: "settings-note",
          text: this.bi(
            "Уведомления, открытие настроек, storage и переключение HTML доступны всегда. Опасные API включаются здесь по отдельности. У расширений из репозитория право «Команды» всегда снято.",
            "Notifications, settings, storage and HTML updates are always available. Dangerous APIs are enabled here individually. Repository extensions always have Commands revoked.",
          ),
        }),
        permissionGrid,
      );

      const css = h("textarea", {
        class: "code-area",
        attrs: { rows: "6", spellcheck: "false", placeholder: "/* extension css */" },
      }) as HTMLTextAreaElement;
      css.value = extension.css;
      css.addEventListener("change", () => update({ css: css.value }));
      const html = h("textarea", {
        class: "code-area",
        attrs: { rows: "5", spellcheck: "false", placeholder: "<!-- extension html -->" },
      }) as HTMLTextAreaElement;
      html.value = extension.html;
      html.addEventListener("change", () => update({ html: html.value }));
      const js = h("textarea", {
        class: "code-area",
        attrs: { rows: "5", spellcheck: "false", placeholder: "infinity.notify('Hello')" },
      }) as HTMLTextAreaElement;
      js.value = extension.js;
      js.addEventListener("change", () => update({ js: js.value }));

      const frame = h("iframe", {
        class: "extension-preview-frame",
        attrs: {
          sandbox: "allow-scripts",
          title: this.bi("Предпросмотр расширения", "Extension preview"),
        },
      }) as HTMLIFrameElement;
      let includeJs = false;
      const renderPreview = (): void => {
        frame.srcdoc = this.sandboxDocument({
          html: html.value,
          css: css.value,
          js: js.value,
          includeJs,
          shellMock: true,
        });
      };
      renderPreview();
      css.addEventListener("input", renderPreview);
      html.addEventListener("input", renderPreview);
      js.addEventListener("input", renderPreview);
      const runJsPreview = h("button", {
        class: "secondary-button danger",
        text: this.bi("JS в песочнице", "JS in sandbox"),
        on: {
          click: async () => {
            if (js.value.trim() === "") return;
            const confirmed = await this.modal.confirm({
              title: this.bi("Запустить JS в песочнице?", "Run JS in the sandbox?"),
              message: this.bi(
                "Скрипт выполнится в изолированном iframe без доступа к оболочке. Это только предпросмотр расширения.",
                "The script runs in an isolated iframe without shell access. This is extension preview only.",
              ),
              confirmText: this.t("modal.continue"),
              cancelText: this.t("modal.cancel"),
              acknowledge: this.t("modal.understandRisk"),
              danger: true,
            });
            if (!confirmed) return;
            includeJs = true;
            renderPreview();
          },
        },
      });

      const runDom = h("button", {
        class: "secondary-button danger",
        text: this.t("custom.jsDomRun"),
        on: {
          click: async () => {
            if (js.value.trim() === "") return;
            const confirmed = await this.modal.confirm({
              title: this.t("custom.jsDomRun"),
              message: this.t("custom.jsDomWarning"),
              confirmText: this.t("modal.continue"),
              cancelText: this.t("modal.cancel"),
              acknowledge: this.t("modal.understandRisk"),
              danger: true,
            });
            if (!confirmed) return;
            try {
              const fn = new Function(js.value);
              const result = fn.call(globalThis);
              if (result instanceof Promise) {
                void result.catch((error: unknown) => {
                  const message = error instanceof Error ? error.message : String(error);
                  this.onNotify?.(this.t("custom.jsDomFailed", { error: message }));
                });
              }
              this.onNotify?.(this.t("custom.jsDomDone"));
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              this.onNotify?.(this.t("custom.jsDomFailed", { error: message }));
            }
          },
        },
      });
      const domBlock = h(
        "div",
        { class: "danger-block" },
        h("p", { class: "settings-note", text: this.t("custom.jsDomHint") }),
        runDom,
      );

      const python = h("textarea", {
        class: "code-area",
        attrs: { rows: "4", spellcheck: "false", placeholder: "print('hello')" },
      }) as HTMLTextAreaElement;
      python.value = extension.python;
      python.addEventListener("change", () => update({ python: python.value }));
      const pythonEnabled = h("input", {
        class: "checkbox",
        attrs: { type: "checkbox" },
      }) as HTMLInputElement;
      pythonEnabled.checked = extension.pythonEnabled;
      pythonEnabled.addEventListener("change", async () => {
        if (!pythonEnabled.checked) {
          update({ pythonEnabled: false });
          return;
        }
        const confirmed = await this.modal.confirm({
          title: this.t("custom.pythonUnsafe"),
          message: this.t("custom.pythonWarning"),
          confirmText: this.t("custom.pythonEnable"),
          cancelText: this.t("modal.cancel"),
          acknowledge: this.t("modal.understandRisk"),
          danger: true,
        });
        if (!confirmed) {
          pythonEnabled.checked = false;
          return;
        }
        update({ pythonEnabled: true });
      });
      const pythonPanel = h(
        "div",
        { class: "danger-panel", attrs: { hidden: "true" } },
        h("p", { class: "settings-note", text: this.t("custom.pythonPartHint") }),
        python,
        h(
          "label",
          { class: "rule-toggle python-part-toggle" },
          pythonEnabled,
          h("span", { text: this.t("custom.pythonEnable") }),
        ),
      );
      const pythonToggle = h("button", {
        class: "secondary-button danger",
        text: this.t("custom.pythonShow"),
        on: {
          click: async () => {
            if (pythonPanel.hidden) {
              const confirmed = await this.modal.confirm({
                title: this.t("custom.pythonUnsafe"),
                message: this.t("custom.pythonWarning"),
                confirmText: this.t("custom.pythonShow"),
                cancelText: this.t("modal.cancel"),
                acknowledge: this.t("modal.understandRisk"),
                danger: true,
              });
              if (!confirmed) return;
              pythonPanel.hidden = false;
              pythonToggle.textContent = this.t("custom.pythonHide");
            } else {
              pythonPanel.hidden = true;
              pythonToggle.textContent = this.t("custom.pythonShow");
            }
          },
        },
      });

      const duplicate = h("button", {
        class: "icon-button",
        attrs: { title: this.bi("Дублировать", "Duplicate") },
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
        on: {
          click: () => {
            const copy: ExtensionDef = {
              ...extension,
              id: `ext-${Date.now().toString(36)}`,
              name: `${extension.name} ${this.bi("копия", "copy")}`,
            };
            metaMap[copy.id] = { ...(metaMap[extension.id] ?? emptyExtensionMeta()) };
            persistMeta();
            this.settings.set({ extensions: [...this.settings.get().extensions, copy] });
            this.renderContent();
          },
        },
      });
      const remove = h("button", {
        class: "icon-button",
        attrs: { title: this.t("custom.ruleRemove") },
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6"/></svg>',
        on: {
          click: () => {
            delete metaMap[extension.id];
            persistMeta();
            this.settings.set({
              extensions: this.settings.get().extensions.filter((item) => item.id !== extension.id),
            });
            this.renderContent();
          },
        },
      });
      const enabledSwitch = h(
        "label",
        { class: "rule-toggle extension-enabled" },
        enabled,
        h("span", { text: this.t("custom.extensionEnabled") }),
      );

      const card = h(
        "div",
        { class: "widget-config extension-card" },
        h(
          "header",
          { class: "widget-config-head" },
          h("span", { class: "extension-icon", text: meta.icon === "" ? "✦" : meta.icon }),
          h(
            "div",
            { class: "widget-config-title" },
            h("b", { text: extension.name }),
            h("code", { text: `${meta.version === "" ? "1.0.0" : meta.version}${meta.author === "" ? "" : ` · ${meta.author}`}` }),
          ),
          h("span", { class: "widget-spacer" }),
          enabledSwitch,
          duplicate,
          remove,
        ),
        h(
          "div",
          { class: "extension-meta-grid" },
          this.settingRow(this.t("custom.extensionName"), name),
          this.settingRow("Version", version),
          this.settingRow(this.bi("Автор", "Author"), author),
          this.settingRow(this.bi("Иконка", "Icon"), iconField),
          this.settingRow(this.bi("Описание", "Description"), description),
        ),
        permissionBlock,
        h("h3", { class: "extension-subhead", text: this.bi("Живой предпросмотр", "Live preview") }),
        frame,
        h(
          "div",
          { class: "extension-preview-actions" },
          h("button", {
            class: "secondary-button",
            text: this.bi("Обновить", "Refresh"),
            on: {
              click: () => {
                includeJs = false;
                renderPreview();
              },
            },
          }),
          runJsPreview,
          h("span", {
            class: "settings-note",
            text: this.bi("iframe · sandbox · API через оболочку", "iframe · sandbox · mediated shell API"),
          }),
        ),
        h(
          "details",
          { class: "extension-code-block", attrs: { open: "true" } },
          h("summary", { text: "CSS" }),
          css,
        ),
        h(
          "details",
          { class: "extension-code-block", attrs: { open: "true" } },
          h("summary", { text: "HTML" }),
          html,
        ),
        h(
          "details",
          { class: "extension-code-block", attrs: { open: "true" } },
          h("summary", { text: "JavaScript" }),
          h("p", { class: "settings-note", text: this.t("custom.extensionJsHint") }),
          js,
          domBlock,
        ),
        h(
          "details",
          { class: "extension-code-block" },
          h("summary", { text: "Python" }),
          pythonToggle,
          pythonPanel,
        ),
      );
      section.append(card);
    }
    return section;
  }

  private extensionRepositories(): HTMLElement {
    return new RepositoryBrowser({
      kind: "extensions",
      lang: this.settings.get().language,
      run: this.run ?? ((argv) => this.domicile.processes.run(argv).then((result) => resultOr<string>(result, ""))),
      onNotify: this.onNotify,
      confirm: (message) =>
        this.modal.confirm({
          title: this.bi("Репозитории расширений", "Extension repositories"),
          message,
          confirmText: this.t("modal.continue"),
          cancelText: this.t("modal.cancel"),
          danger: true,
        }),
      installedExtension: (repository, entry) =>
        this.settings.get().extensions.some((extension) =>
          extensionHasRepositoryOrigin(extension, repository, entry),
        ),
      onInstallExtension: async (repository, entry) => {
        const hasCode =
          (entry.js ?? "").trim() !== "" ||
          (entry.html ?? "").trim() !== "" ||
          (entry.css ?? "").trim() !== "";
        if (hasCode) {
          const confirmed = await this.modal.confirm({
            title: this.bi("Установить расширение с кодом?", "Install an extension with code?"),
            message: this.bi(
              "HTML и CSS сразу попадут на рабочий стол и могут изменить его вид. JavaScript выполняется в изолированном iframe, но может делать сетевые запросы. Опасные API выдаются отдельно в редакторе.",
              "HTML and CSS apply to the desktop immediately and can restyle it. JavaScript runs in an isolated iframe but can make network requests. Dangerous APIs are granted separately in the editor.",
            ),
            confirmText: this.t("modal.continue"),
            cancelText: this.t("modal.cancel"),
            acknowledge: this.t("modal.understandRisk"),
            danger: true,
          });
          if (!confirmed) return;
        }
        const extensions = this.settings.get().extensions;
        const result = extensionFromRepository(repository, entry, extensions);
        const meta = readExtensionMeta();
        meta[result.extension.id] = {
          version: entry.version ?? "1.0.0",
          author: entry.author ?? "",
          description: entry.description ?? "",
          icon: entry.icon ?? "✦",
        };
        writeExtensionMeta(meta);
        const next = result.replaced
          ? extensions.map((extension) =>
              extension.id === result.extension.id ? result.extension : extension,
            )
          : [...extensions, result.extension];
        this.settings.set({ extensions: next });
        this.onNotify?.(
          this.bi(
            `Расширение «${entry.name}» ${result.replaced ? "обновлено" : "добавлено"}`,
            `Extension “${entry.name}” ${result.replaced ? "updated" : "installed"}`,
          ),
        );
        this.renderContent();
      },
    }).element();
  }

  private extensionImportExport(): HTMLElement {
    const payload = (): string => {
      const meta = readExtensionMeta();
      const extensions = this.settings.get().extensions;
      const used: Record<string, ExtensionMeta> = {};
      for (const extension of extensions) {
        const entry = meta[extension.id];
        if (entry !== undefined) used[extension.id] = entry;
      }
      return JSON.stringify({ version: 1, extensions, meta: used }, null, 2);
    };
    const output = h("textarea", {
      class: "json-area",
      attrs: { rows: "6", readonly: "true", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    output.value = payload();
    const input = h("textarea", {
      class: "json-area",
      attrs: {
        rows: "5",
        spellcheck: "false",
        placeholder: this.bi('{"version":1,"extensions":[…]}', '{"version":1,"extensions":[…]}'),
      },
    }) as HTMLTextAreaElement;
    const importExtensions = async (): Promise<void> => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(input.value);
      } catch {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      if (parsed === null || typeof parsed !== "object") {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      const source = parsed as Record<string, unknown>;
      if (!Array.isArray(source.extensions)) {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      const hasPython = source.extensions.some(
        (item) => (item as { pythonEnabled?: unknown } | null)?.pythonEnabled === true,
      );
      if (hasPython) {
        const confirmed = await this.modal.confirm({
          title: this.t("custom.pythonUnsafe"),
          message: this.t("custom.pythonWarning"),
          confirmText: this.t("custom.import"),
          cancelText: this.t("modal.cancel"),
          acknowledge: this.t("modal.understandRisk"),
          danger: true,
        });
        if (!confirmed) return;
      }
      await this.backups?.create("before-import");
      if (!this.settings.importJson(JSON.stringify({ extensions: source.extensions }))) {
        this.onNotify?.(this.t("custom.importFailed"));
        return;
      }
      const metaSource = source.meta;
      if (metaSource !== null && typeof metaSource === "object") {
        const map: Record<string, ExtensionMeta> = {};
        for (const [id, value] of Object.entries(metaSource as Record<string, unknown>)) {
          if (id.length === 0 || id.length > 80) continue;
          if (id === "__proto__" || id === "constructor" || id === "prototype") continue;
          const item = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
          map[id] = {
            version: typeof item.version === "string" ? item.version.slice(0, 40) : "1.0.0",
            author: typeof item.author === "string" ? item.author.slice(0, 120) : "",
            description: typeof item.description === "string" ? item.description.slice(0, 600) : "",
            icon: typeof item.icon === "string" ? item.icon.slice(0, 24) : "✦",
          };
        }
        writeExtensionMeta(map);
      }
      this.onNotify?.(this.t("custom.imported"));
      this.renderContent();
    };
    return h(
      "details",
      { class: "widget-import-export extension-import-export" },
      h("summary", {}, icon("layers", 14), h("span", { text: this.bi("Импорт / экспорт расширений", "Extension import / export") })),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Экспорт включает код и метаданные. Импорт заменяет текущий список расширений.",
          "Export includes code and metadata. Import replaces the current extension list.",
        ),
      }),
      output,
      h(
        "div",
        { class: "custom-inline-actions" },
        h("button", {
          class: "secondary-button",
          text: this.bi("Копировать", "Copy"),
          on: {
            click: () => {
              output.value = payload();
              void copyText(output.value);
              this.onNotify?.(this.t("custom.exportCopied"));
            },
          },
        }),
      ),
      input,
      h(
        "div",
        { class: "custom-inline-actions" },
        h("button", {
          class: "primary-button",
          text: this.t("custom.import"),
          on: { click: () => void importExtensions() },
        }),
      ),
    );
  }

  private titlebarButtonsSection(): HTMLElement {
    const card = h("section", { class: "custom-card titlebar-buttons-card" });
    const list = h("div", { class: "titlebar-button-list" });
    const editorHost = h("div", { class: "titlebar-button-editor-host" });
    let draft: TitlebarButton | null = null;
    let draftIsNew = false;

    const actionLabel = (action: TitlebarButtonAction): string =>
      this.bi(TITLEBAR_ACTION_LABELS[action].ru, TITLEBAR_ACTION_LABELS[action].en);
    const sideLabel = (side: TitlebarButton["side"]): string =>
      side === "left" ? this.bi("слева", "left") : this.bi("справа", "right");

    const draw = (): void => {
      const buttons = this.settings.get().titlebarButtons;
      list.replaceChildren();
      if (buttons.length === 0) {
        list.append(
          h("p", {
            class: "settings-note titlebar-button-empty",
            text: this.bi(
              "Дополнительных кнопок пока нет. Добавьте свою — она появится в заголовке каждого окна.",
              "No extra buttons yet. Add one and it will appear in every window titlebar.",
            ),
          }),
        );
      } else {
        for (const button of buttons) {
          const iconBox = h("span", { class: "titlebar-button-row-icon" });
          iconBox.append(shellIcon(button.icon, 16, TITLEBAR_ACTION_ICONS[button.action]));
          const row = h(
            "div",
            { class: "titlebar-button-row" },
            iconBox,
            h(
              "span",
              { class: "titlebar-button-copy" },
              h("b", { text: button.label.trim() || actionLabel(button.action) }),
              h("small", {
                text: `${actionLabel(button.action)} · ${sideLabel(button.side)}`,
              }),
            ),
            h("button", {
              class: "secondary-button titlebar-button-row-action",
              text: this.bi("Изменить", "Edit"),
              on: {
                click: () => {
                  draft = { ...button };
                  draftIsNew = false;
                  draw();
                },
              },
            }),
            h("button", {
              class: "secondary-button danger titlebar-button-row-action",
              text: this.bi("Удалить", "Delete"),
              on: {
                click: () => {
                  const next = this.settings
                    .get()
                    .titlebarButtons.filter((item) => item.id !== button.id);
                  this.settings.set({ titlebarButtons: next });
                  this.onNotify?.(
                    this.bi("Кнопка удалена", "Button deleted"),
                  );
                  if (draft?.id === button.id) draft = null;
                  draw();
                },
              },
            }),
          );
          list.append(row);
        }
      }
      editorHost.replaceChildren();
      if (draft !== null) {
        editorHost.append(
          this.titlebarButtonEditor(
            draft,
            draftIsNew,
            () => {
              draft = null;
              draw();
            },
            (next) => {
              const current = this.settings.get().titlebarButtons;
              const exists = current.some((item) => item.id === next.id);
              const nextList = exists
                ? current.map((item) => (item.id === next.id ? next : item))
                : [...current, next];
              this.settings.set({ titlebarButtons: nextList });
              this.onNotify?.(this.bi("Кнопка сохранена", "Button saved"));
              draft = null;
              draw();
            },
          ),
        );
      }
    };

    const addButton = h(
      "button",
      {
        class: "secondary-button titlebar-add-button",
        on: {
          click: () => {
            if (this.settings.get().titlebarButtons.length >= 8) {
              this.onNotify?.(
                this.bi("Можно добавить не больше 8 кнопок", "You can add up to 8 buttons"),
              );
              return;
            }
            draft = {
              id: `tb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              label: "",
              icon: "pin",
              action: "pin",
              side: "right",
              script: "",
            };
            draftIsNew = true;
            draw();
          },
        },
      },
      icon("plus", 14),
      h("span", { text: this.bi("Добавить кнопку", "Add button") }),
    );

    card.append(
      h("h2", { text: this.bi("Свои кнопки в заголовке", "Custom titlebar buttons") }),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Добавьте кнопку в заголовок каждого окна и выберите готовое действие или свой JavaScript. Можно задать название, иконку и сторону.",
          "Add a button to every window titlebar and choose a preset action or your own JavaScript. Set a name, icon and side.",
        ),
      }),
      list,
      editorHost,
      addButton,
    );
    draw();
    return card;
  }

  private titlebarButtonEditor(
    draft: TitlebarButton,
    isNew: boolean,
    onCancel: () => void,
    onSave: (button: TitlebarButton) => void,
  ): HTMLElement {
    const actionLabel = (action: TitlebarButtonAction): string =>
      this.bi(TITLEBAR_ACTION_LABELS[action].ru, TITLEBAR_ACTION_LABELS[action].en);
    const preview = h("span", { class: "titlebar-button-preview" });
    const iconInput = h("input", {
      class: "custom-app-search titlebar-icon-input",
      attrs: {
        type: "text",
        value: draft.icon,
        maxlength: "300000",
        placeholder: this.bi("pin, https://… или 😀", "pin, https://… or 😀"),
      },
    }) as HTMLInputElement;
    const iconOptions: HTMLButtonElement[] = [];

    const refreshPreview = (): void => {
      preview.replaceChildren(
        shellIcon(draft.icon, 18, TITLEBAR_ACTION_ICONS[draft.action]),
      );
      for (const option of iconOptions) {
        option.classList.toggle("selected", option.dataset.icon === draft.icon);
      }
    };
    const setIcon = (spec: string): void => {
      draft.icon = spec;
      if (iconInput.value !== spec) iconInput.value = spec;
      refreshPreview();
    };

    const iconGrid = h("div", { class: "titlebar-icon-grid" });
    for (const name of TITLEBAR_ICON_NAMES) {
      const option = h(
        "button",
        {
          class: "titlebar-icon-option",
          attrs: { type: "button", title: name, "aria-label": name },
          dataset: { icon: name },
          on: { click: () => setIcon(name) },
        },
        icon(name, 16),
      ) as HTMLButtonElement;
      iconOptions.push(option);
      iconGrid.append(option);
    }
    iconInput.addEventListener("input", () => setIcon(iconInput.value));

    const nameInput = h("input", {
      class: "custom-app-search",
      attrs: {
        type: "text",
        value: draft.label,
        maxlength: "80",
        placeholder: actionLabel(draft.action),
      },
    }) as HTMLInputElement;
    nameInput.addEventListener("input", () => {
      draft.label = nameInput.value;
    });

    const scriptInput = h("textarea", {
      class: "titlebar-script-input",
      attrs: { rows: "6", spellcheck: "false", maxlength: "20000" },
    }) as HTMLTextAreaElement;
    scriptInput.value = draft.script;
    scriptInput.addEventListener("input", () => {
      draft.script = scriptInput.value;
    });
    const scriptField = h(
      "label",
      { class: "titlebar-field titlebar-script-field" },
      h("span", { text: this.bi("Скрипт кнопки", "Button script") }),
      scriptInput,
      h("small", {
        class: "settings-note titlebar-script-hint",
        text: this.bi(
          "Доступно: api.close(), minimize(), maximize(), fullscreen(), pin(), unpin(), togglePin(), snapLeft(), snapRight(), center(), workspace(1–9), notify(текст), openSettings(), openSystemSettings(), openNotes(), openAgent(), openQuickNotes(), launch(команда), run(команда), refresh(); в api.target — данные окна, в api.el — элемент окна.",
          "Available: api.close(), minimize(), maximize(), fullscreen(), pin(), unpin(), togglePin(), snapLeft(), snapRight(), center(), workspace(1–9), notify(text), openSettings(), openSystemSettings(), openNotes(), openAgent(), openQuickNotes(), launch(command), run(command), refresh(); api.target has window data and api.el is the window element.",
        ),
      }),
    );

    const actionSelect = h("select", { class: "select" }) as HTMLSelectElement;
    for (const action of TITLEBAR_ACTIONS) {
      const option = h("option", {
        text: actionLabel(action),
        attrs: { value: action },
      }) as HTMLOptionElement;
      option.selected = action === draft.action;
      actionSelect.append(option);
    }
    actionSelect.addEventListener("change", () => {
      const previousFallback = TITLEBAR_ACTION_ICONS[draft.action];
      draft.action = actionSelect.value as TitlebarButtonAction;
      if (draft.icon === "" || draft.icon === previousFallback) {
        setIcon(TITLEBAR_ACTION_ICONS[draft.action]);
      }
      scriptField.hidden = draft.action !== "custom";
      nameInput.placeholder = actionLabel(draft.action);
    });

    const sideSelect = h("select", { class: "select" }) as HTMLSelectElement;
    for (const [value, label] of [
      ["left", this.bi("Слева", "Left")],
      ["right", this.bi("Справа", "Right")],
    ] as const) {
      const option = h("option", { text: label, attrs: { value } }) as HTMLOptionElement;
      option.selected = value === draft.side;
      sideSelect.append(option);
    }
    sideSelect.addEventListener("change", () => {
      draft.side = sideSelect.value === "left" ? "left" : "right";
    });

    scriptField.hidden = draft.action !== "custom";
    refreshPreview();

    const save = (): void => {
      if (draft.action === "custom" && draft.script.trim() === "") {
        this.onNotify?.(
          this.bi("Добавьте JavaScript для своей кнопки", "Add JavaScript for this button"),
        );
        return;
      }
      if (draft.icon.trim() === "") draft.icon = TITLEBAR_ACTION_ICONS[draft.action];
      onSave({ ...draft });
    };

    const field = (label: string, control: HTMLElement): HTMLElement =>
      h("label", { class: "titlebar-field" }, h("span", { text: label }), control);

    return h(
      "div",
      { class: "titlebar-button-editor" },
      h(
        "div",
        { class: "titlebar-button-editor-head" },
        preview,
        h("div", {
          class: "titlebar-button-editor-title",
          text: isNew
            ? this.bi("Новая кнопка", "New button")
            : this.bi("Изменить кнопку", "Edit button"),
        }),
      ),
      field(this.bi("Название и подсказка", "Name and tooltip"), nameInput),
      field(this.bi("Действие", "Action"), actionSelect),
      field(this.bi("Сторона заголовка", "Titlebar side"), sideSelect),
      h(
        "div",
        { class: "titlebar-field" },
        h("span", { text: this.bi("Иконка", "Icon") }),
        iconGrid,
        iconInput,
      ),
      scriptField,
      h(
        "div",
        { class: "titlebar-button-editor-actions" },
        h("button", {
          class: "secondary-button",
          text: this.bi("Отмена", "Cancel"),
          on: { click: onCancel },
        }),
        h("button", {
          class: "primary-button",
          text: this.bi("Сохранить", "Save"),
          on: { click: save },
        }),
      ),
    );
  }

  private windowIconSection(): HTMLElement {
    const icons = this.settings.get().windowIcons;
    const section = h("section", { class: "custom-card" });
    section.append(
      h("h2", { text: this.t("custom.windowIcons") }),
      h("p", { class: "settings-note", text: this.t("custom.windowIconsHint") }),
    );
    for (const [key, label] of [
      ["close", this.t("wm.close")],
      ["minimize", this.t("wm.minimize")],
      ["maximize", this.t("wm.maximize")],
    ] as const) {
      const save = (value: string): void => {
        this.settings.set({
          windowIcons: { ...this.settings.get().windowIcons, [key]: value },
        });
      };
      const input = this.textInput(icons[key], save) as HTMLInputElement;
      const picker = h("input", {
        attrs: {
          type: "file",
          accept: "image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/x-icon",
        },
        style: { display: "none" },
      }) as HTMLInputElement;
      picker.addEventListener("change", () => {
        const file = picker.files?.[0];
        if (file === undefined) return;
        if (file.size > 200_000) {
          this.onNotify?.(this.t("custom.iconTooLarge"));
          picker.value = "";
          return;
        }
        const reader = new FileReader();
        reader.addEventListener("load", () => {
          const data = typeof reader.result === "string" ? reader.result : "";
          if (data === "") return;
          input.value = data;
          save(data);
        });
        reader.addEventListener("error", () => this.onNotify?.(this.t("custom.iconReadFailed")));
        reader.readAsDataURL(file);
        picker.value = "";
      });
      section.append(
        this.settingRow(
          label,
          h(
            "span",
            { class: "icon-input-row" },
            input,
            h("button", {
              class: "secondary-button",
              text: this.t("custom.iconChoose"),
              on: { click: () => picker.click() },
            }),
            picker,
          ),
        ),
      );
    }
    section.append(
      h("h2", { text: this.t("custom.windowActions") }),
      h("p", { class: "settings-note", text: this.t("custom.windowActionsHint") }),
    );
    const actions = this.settings.get().windowActions;
    for (const [key, label] of [
      ["close", this.t("wm.close")],
      ["minimize", this.t("wm.minimize")],
      ["maximize", this.t("wm.maximize")],
    ] as const) {
      section.append(
        this.settingRow(
          label,
          this.select(
            [
              ["default", this.t("custom.actionDefault")],
              ["close", this.t("wm.close")],
              ["minimize", this.t("wm.minimize")],
              ["maximize", this.t("wm.maximize")],
              ["fullscreen", this.t("custom.ruleFullscreen")],
            ],
            actions[key],
            (value) =>
              this.settings.set({
                windowActions: {
                  ...this.settings.get().windowActions,
                  [key]: value as WindowAction,
                },
              }),
          ),
        ),
      );
    }
    return section;
  }

  private backupsSection(): HTMLElement {
    const settings = this.settings.get();
    const section = h("section", { class: "custom-card backup-card" });
    section.append(
      h("h2", { text: this.bi("Резервные копии оболочки", "Shell backups") }),
      h("p", {
        class: "design-gallery-hint",
        text: this.bi(
          "Настройки, оформление, обои, виджеты и пользовательский код сохраняются в папке резервных копий Infinity. Старые копии удаляются автоматически.",
          "Settings, design, wallpaper, widgets and custom code are saved in the Infinity backups folder. Old copies rotate automatically.",
        ),
      }),
      this.settingRow(
        this.bi("Автосохранение", "Auto backup"),
        this.select(
          [
            ["on", this.bi("Включено", "On")],
            ["off", this.bi("Выключено", "Off")],
          ],
          settings.autoBackup ? "on" : "off",
          (value) => this.settings.set({ autoBackup: value === "on" }),
        ),
      ),
      this.settingRow(
        this.bi("Хранить копий", "Keep backups"),
        this.range(settings.backupKeep, 1, 30, (value) =>
          this.settings.set({ backupKeep: Math.round(value) }),
        ),
      ),
    );
    if (this.backups === undefined) {
      section.append(
        h("p", {
          class: "settings-note",
          text: this.bi("Служба резервных копий недоступна.", "Backup service unavailable."),
        }),
      );
      return section;
    }
    const backups = this.backups;
    const list = h("div", { class: "backup-list" });
    const refresh = async (): Promise<void> => {
      list.replaceChildren(
        h("p", { class: "settings-note", text: this.bi("Загружаю копии…", "Loading backups…") }),
      );
      const entries = await backups.list();
      list.replaceChildren();
      if (entries.length === 0) {
        list.append(
          h("p", {
            class: "settings-note",
            text: this.bi("Резервных копий пока нет.", "No backups yet."),
          }),
        );
        return;
      }
      for (const entry of entries) {
        list.append(this.backupRow(entry, refresh));
      }
    };
    section.append(
      h(
        "div",
        { class: "backup-actions" },
        h("button", {
          class: "primary-button",
          text: this.bi("Создать копию сейчас", "Create backup now"),
          attrs: { type: "button" },
          on: {
            click: async () => {
              await backups.create("manual");
              await refresh();
            },
          },
        }),
        h("button", {
          class: "secondary-button",
          text: this.bi("Обновить список", "Refresh list"),
          attrs: { type: "button" },
          on: { click: () => void refresh() },
        }),
        h("button", {
          class: "secondary-button",
          text: this.bi("Открыть папку", "Open folder"),
          attrs: { type: "button" },
          on: {
            click: () => {
              void this.run?.([
                "sh",
                "-c",
                'xdg-open "$HOME/.config/infinityos/domicile/backups"',
              ]);
            },
          },
        }),
      ),
      list,
    );
    void refresh();
    return section;
  }

  private backupRow(entry: BackupEntry, refresh: () => Promise<void>): HTMLElement {
    const date = new Date(entry.modified);
    const label = Number.isNaN(date.getTime())
      ? entry.name
      : date.toLocaleString(this.settings.get().language === "ru" ? "ru-RU" : "en-US", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
    const size =
      entry.bytes > 1024 * 1024
        ? `${(entry.bytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(entry.bytes / 1024))} KB`;
    return h(
      "div",
      { class: "backup-row" },
      h(
        "div",
        { class: "backup-row-copy" },
        h("b", { text: label }),
        h("small", { text: `${entry.name} · ${size}` }),
      ),
      h(
        "div",
        { class: "backup-row-actions" },
        h("button", {
          class: "secondary-button",
          text: this.bi("Восстановить", "Restore"),
          attrs: { type: "button" },
          on: {
            click: async () => {
              const confirmed = await this.modal.confirm({
                title: this.bi("Восстановить оболочку?", "Restore the shell?"),
                message: this.bi(
                  "Текущие настройки будут сохранены в отдельную копию перед восстановлением.",
                  "Current settings will be saved as a separate copy before restoring.",
                ),
                confirmText: this.bi("Восстановить", "Restore"),
                danger: true,
              });
              if (!confirmed) return;
              if (await this.backups?.restore(entry.name)) this.render();
              else await refresh();
            },
          },
        }),
        h("button", {
          class: "text-button danger",
          text: this.bi("Удалить", "Delete"),
          attrs: { type: "button" },
          on: {
            click: async () => {
              const confirmed = await this.modal.confirm({
                title: this.bi("Удалить резервную копию?", "Delete the backup?"),
                message: entry.name,
                confirmText: this.bi("Удалить", "Delete"),
                danger: true,
              });
              if (!confirmed) return;
              await this.backups?.remove(entry.name);
              await refresh();
            },
          },
        }),
      ),
    );
  }

  private advancedSection(): HTMLElement {
    const section = h("section", { class: "custom-card" });
    const developer = this.developerEnabled();
    const developerToggle = h(
      "button",
      {
        class: `switch ${developer ? "on" : ""}`,
        attrs: { role: "switch", "aria-checked": String(developer) },
        on: {
          click: () => {
            const next = !this.settings.get().developerMode;
            this.settings.set({ developerMode: next });
            this.onNotify?.(
              next
                ? this.bi("Режим разработчика включён", "Developer mode enabled")
                : this.bi("Режим разработчика выключен", "Developer mode disabled"),
            );
            this.render();
          },
        },
      },
      h("span", { class: "switch-knob" }),
    );
    const iplay2 = this.settings.get().iplay2Enabled === true;
    const iplay2Toggle = h(
      "button",
      {
        class: `switch ${iplay2 ? "on" : ""}`,
        attrs: { role: "switch", "aria-checked": String(iplay2) },
        on: {
          click: () => {
            const next = !this.settings.get().iplay2Enabled;
            this.settings.set({ iplay2Enabled: next });
            this.onNotify?.(
              next
                ? this.bi("iPlay 2.0 включён", "iPlay 2.0 enabled")
                : this.bi("iPlay 2.0 выключен", "iPlay 2.0 disabled"),
            );
            this.render();
          },
        },
      },
      h("span", { class: "switch-knob" }),
    );
    section.append(
      h("h2", { text: this.t("custom.tab.advanced") }),
      h("p", { class: "settings-note", text: this.t("custom.advancedHint") }),
      this.settingRow(this.bi("Режим разработчика", "Developer mode"), developerToggle),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Показывает разделы «Код» и «Расширения», редакторы CSS- и JS-анимаций, шейдеров, кода виджетов и правил. Для обычной работы выключен.",
          "Reveals Code and Extensions, plus the custom CSS/JS motion, shader, widget-code and rule-code editors. Off for everyday use.",
        ),
      }),
      this.settingRow(
        this.bi("iPlay 2.0 (Infinity Play)", "iPlay 2.0 (Infinity Play)"),
        iplay2Toggle,
      ),
      h("p", {
        class: "settings-note",
        text: this.bi(
          "Добавляет в лаунчер экспериментальное веб-приложение Infinity Play. Классический IPlay и запуск .exe остаются по умолчанию. Также включается переменной INFINITY_IPLAY2=1.",
          "Adds the experimental Infinity Play web app to the launcher. Classic IPlay and .exe launching stay the default. Can also be enabled with INFINITY_IPLAY2=1.",
        ),
      }),
    );
    const output = h("textarea", {
      class: "json-area",
      attrs: { rows: "12", spellcheck: "false", readonly: true },
    }) as HTMLTextAreaElement;
    output.value = this.settings.exportJson();
    const importArea = h("textarea", {
      class: "json-area",
      attrs: { rows: "8", spellcheck: "false", placeholder: this.t("custom.importPrompt") },
    }) as HTMLTextAreaElement;
    section.append(
      output,
      h(
        "div",
        { class: "custom-inline-actions" },
        h(
          "button",
          {
            class: "primary-button",
            text: this.t("custom.export"),
            on: {
              click: () => {
                void navigator.clipboard?.writeText(output.value).then(
                  () => this.onNotify?.(this.t("custom.exportCopied")),
                  () => output.select(),
                );
              },
            },
          },
        ),
        h(
          "button",
          {
            class: "secondary-button",
            text: this.t("custom.import"),
            on: {
              click: async () => {
                await this.backups?.create("before-import");
                if (this.settings.importJson(importArea.value)) {
                  this.onNotify?.(this.t("custom.imported"));
                  this.render();
                } else {
                  this.onNotify?.(this.t("custom.importFailed"));
                }
              },
            },
          },
        ),
        h(
          "button",
          {
            class: "text-button danger",
            text: this.t("custom.resetAll"),
            on: {
              click: async () => {
                await this.backups?.create("before-reset");
                this.settings.set({ ...DEFAULT_SETTINGS, pinned: [...DEFAULT_SETTINGS.pinned] });
                this.render();
              },
            },
          },
        ),
      ),
      importArea,
    );
    return section;
  }

  private aboutSection(): HTMLElement {
    const section = h("section", { class: "custom-card custom-about" });
    section.append(
      h("div", { class: "about-logo" }, icon("infinity", 52)),
      h("h2", { text: this.t("custom.aboutTitle") }),
      h("p", { text: this.t("custom.aboutText") }),
      h("code", { text: this.t("custom.buildInfo") }),
    );
    return section;
  }
}
