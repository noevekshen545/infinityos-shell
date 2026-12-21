/**
 * Shared types, settings and small utilities for the InfinityOS Domicile
 * shell. This file deliberately has no runtime dependency on the SDK: the
 * shapes below are the small slice of the desktop API the shell uses.
 */

import { normaliseConstructorLayouts } from "./constructor-layouts";

export type Lang = "ru" | "en";
export type ThemeName = "light" | "dark";
export type ThemeMode = "auto" | "light" | "dark" | "custom";
export type WallpaperName = "start" | "aurora" | "midnight" | "graphite" | "ocean";
export type WallpaperMode = "builtin" | "image" | "folder" | "html" | "url";
export type WallpaperFit = "cover" | "contain" | "stretch" | "center" | "tile";
export type IconPack =
  | "domicile"
  | "rounded"
  | "outline"
  | "solid"
  | "duotone"
  | "glass"
  | "neon"
  | "mono"
  | "pixel"
  | "retro";

export const ICON_PACKS: readonly IconPack[] = [
  "domicile",
  "rounded",
  "outline",
  "solid",
  "duotone",
  "glass",
  "neon",
  "mono",
  "pixel",
  "retro",
] as const;

export type GradientStyle = "linear" | "radial" | "conic";
export type GradientSurface = "panel" | "dock" | "window" | "launcher" | "popover" | "border";
export type GradientOptions = {
  style: GradientStyle;
  angle: number;
  palette: string;
};

export type CustomTheme = {
  background: string;
  gradientFrom: string;
  gradientTo: string;
  backgroundImage: string;
  surface: string;
  surfaceStrong: string;
  surfaceSoft: string;
  text: string;
  textDim: string;
  border: string;
  borderStrong: string;
  panel: string;
  dock: string;
  window: string;
  launcher: string;
  popover: string;
  panelGradient: string;
  dockGradient: string;
  windowGradient: string;
  launcherGradient: string;
  popoverGradient: string;
  borderGradient: string;
  accent: string;
};

export type WidgetType =
  | "clock"
  | "date"
  | "calendar"
  | "system"
  | "battery"
  | "network"
  | "volume"
  | "weather"
  | "notes"
  | "todo"
  | "media"
  | "clipboard"
  | "launcher"
  | "sysinfo"
  | "countdown"
  | "stopwatch"
  | "calculator"
  | "news"
  | "quote"
  | "disk"
  | "processes"
  | "worldclock"
  | "shortcuts"
  | "rss"
  | "timer"
  | "python"
  | "custom";

export const EXTENSION_PERMISSIONS = ["commands", "http", "clipboard"] as const;
export type ExtensionPermission = (typeof EXTENSION_PERMISSIONS)[number];

/** Where an installed widget or extension came from. */
export type RepoOrigin = {
  repoId: string;
  repoUrl: string;
  itemId: string;
  version?: string;
};

export type ExtensionDef = {
  id: string;
  name: string;
  enabled: boolean;
  css: string;
  html: string;
  js: string;
  python: string;
  pythonEnabled: boolean;
  /** Opt-in privileged APIs. Notifications, storage and navigation are always allowed. */
  permissions?: ExtensionPermission[];
  homepage?: string;
  origin?: RepoOrigin;
};

export type CalendarEvent = {
  /** YYYY-MM-DD. */
  date: string;
  title: string;
};

export type WidgetInstance = {
  id: string;
  type: WidgetType;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  opacity?: number;
  radius?: number;
  title?: string;
  text?: string;
  city?: string;
  /** Extra type-specific value, such as a countdown target or timezone. */
  value?: string;
  /** Render the larger, more detailed widget layout. */
  expanded?: boolean;
  /** Size before expanding, restored when the widget is collapsed. */
  compactWidth?: number;
  compactHeight?: number;
  /** Custom widgets may opt in to sandboxed JavaScript. */
  scriptEnabled?: boolean;
  /** Repository provenance, used by the repository browser to update items. */
  origin?: RepoOrigin;
};
export type PanelPosition = "top" | "bottom" | "left" | "right";
export type DockPosition = "bottom" | "left" | "off";
export type DockScope = "primary" | "active" | "all";
export type WindowButtons = "all" | "close" | "none";
export type WindowButtonSide = "left" | "right";
export type WindowAction = "default" | "close" | "minimize" | "maximize" | "fullscreen";
export const TITLEBAR_ACTIONS = [
  "pin",
  "fullscreen",
  "maximize",
  "minimize",
  "close",
  "tile-left",
  "tile-right",
  "center",
  "workspace-1",
  "workspace-2",
  "workspace-3",
  "workspace-4",
  "custom",
] as const;
export type TitlebarButtonAction = (typeof TITLEBAR_ACTIONS)[number];
export type TitlebarButtonSide = "left" | "right";
export type TitlebarButton = {
  id: string;
  /** Tooltip and accessible name. Empty falls back to the action name. */
  label: string;
  /** Built-in icon name, image URL/data URL, or a short glyph such as an emoji. */
  icon: string;
  action: TitlebarButtonAction;
  side: TitlebarButtonSide;
  /** JavaScript snippet for the `custom` action. */
  script: string;
};
export type TitlebarStyle = "glass" | "solid" | "minimal";
export type WindowEffect =
  | "fade"
  | "scale"
  | "slide"
  | "blur"
  | "particles"
  | "assemble"
  | "rise"
  | "unfold"
  | "glide"
  | "bloom"
  | "none"
  | "custom";
export type WindowCloseEffect =
  | WindowEffect
  | "sand"
  | "implode"
  | "drop"
  | "dissolve"
  | "swoosh";
export type ShaderEffectName =
  | "none"
  | "dissolve"
  | "smoke"
  | "swarm"
  | "cloth"
  | "liquid-glass"
  | "cube"
  | "frost"
  | "theme-wipe"
  | "slide-blur"
  | "depth-of-field"
  | `custom-${string}`;
export type WindowMinimizeEffect =
  | "genie"
  | "scale"
  | "fade"
  | "slide"
  | "fold"
  | "whirl"
  | "suck"
  | "foldup"
  | "bounce"
  | "shrink"
  | "none"
  | "custom";
export type WindowRestoreEffect =
  | "zoom"
  | "fade"
  | "slide"
  | "elastic"
  | "flip"
  | "spring"
  | "rise"
  | "unfold"
  | "wave"
  | "glide"
  | "none"
  | "custom";
export type WindowDragEffect =
  | "tilt"
  | "lag"
  | "float"
  | "glow"
  | "ripple"
  | "wave"
  | "jelly"
  | "pulse"
  | "swing"
  | "wobble"
  | "none"
  | "custom";
export type CursorEffect =
  | "none"
  | "glow"
  | "trail"
  | "particles"
  | "comet"
  | "sparkle"
  | "custom";

/** Synthesized shell sound presets. `none` is silence. */
export const SOUND_PRESETS = ["none", "soft", "pop", "chime", "click"] as const;
export type SoundPreset = (typeof SOUND_PRESETS)[number];

/** Every window/UI event the shell can play a sound for. */
export const SOUND_EVENTS = [
  "windowOpen",
  "windowClose",
  "windowMinimize",
  "windowMaximize",
  "windowRestore",
  "uiClick",
] as const;
export type SoundEvent = (typeof SOUND_EVENTS)[number];

export type SoundEventMap = Record<SoundEvent, SoundPreset>;
/**
 * A data URL for a user-chosen sound, keyed by event. Empty means use the
 * preset. Data URLs keep playback working without a backend or file route.
 */
export type SoundCustomMap = Record<SoundEvent, string>;

export type AnimationEasing = "smooth" | "snappy" | "bounce" | "linear";
export type LauncherStyle = "full" | "compact";
export type LauncherLayout = "modern" | "classic" | "grid" | "sidebar" | "spotlight";
export type LauncherFolder = {
  id: string;
  name: string;
  apps: string[];
};

/** Settings that can be forced over a design pack by the manual UI layer. */
export const MANUAL_UI_KEYS = [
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
  "dock",
  "dockSize",
  "dockOffset",
  "dockOpacity",
  "dockRadius",
  "windowRadius",
  "windowOpacity",
  "windowBlur",
  "windowBorderWidth",
  "activeBorder",
  "titlebarHeight",
  "launcherWidth",
  "launcherColumns",
  "launcherIconSize",
  "launcherOpacity",
  "launcherBlur",
  "gaps",
] as const;
export type NotificationPosition = "top-right" | "top-left" | "bottom-right" | "bottom-left";
export type OsdPosition = "center" | "bottom" | "top";
export type OsdStyle = "bar" | "ring";
export type ClockFormat = "24h" | "12h";
export type WeekStart = "monday" | "sunday";
export type OverviewStyle = "grid" | "stack";
export type WorkspaceButtonMode = "overview" | "numbers";
export type PopoverPlacement =
  | "anchored"
  | "center"
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";
export type TilingLayout = "dwindle" | "master" | "columns" | "grid" | "scroll";

export type AppRule = {
  /** Keep this app out of the tiling layout. */
  floating?: boolean;
  /** Open on this workspace. */
  workspace?: number;
  maximized?: boolean;
  fullscreen?: boolean;
  /** Keep this app above normal windows. */
  alwaysOnTop?: boolean;
  /** Hide the shell title bar (the client draws its own). */
  noTitlebar?: boolean;
  /** Global shortcut that launches or focuses the app, e.g. Ctrl+Alt+t. */
  shortcut?: string;
  /** Start the app together with the shell session. */
  autostart?: boolean;
  /** Focus an existing window instead of starting a second copy. */
  singleInstance?: boolean;
  /** Pin the app to the dock and launcher. */
  pinned?: boolean;
  /** Hide the app from the launcher and search. */
  hidden?: boolean;
  /** Do not list the app's running windows in the dock. */
  skipTaskbar?: boolean;
  /** Optional external launch command, replacing the desktop entry command. */
  command?: string;
  /** Extra arguments appended to the launch command. */
  args?: string;
  /** Working directory for the launch command. */
  cwd?: string;
  /** Environment variables for the launch command, KEY=VALUE per line. */
  env?: string;
  opacity?: number;
  radius?: number;
  borderColor?: string;
  titlebarColor?: string;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  /** Scoped CSS declarations for this app's window. */
  css?: string;
  /** Sanitized HTML layer inside this app's window. */
  html?: string;
  /** Sandboxed per-app JavaScript; no shell DOM access. */
  js?: string;
};

/**
 * Launchers that should start fullscreen on a fresh Minimal profile.  Saved
 * user rules are merged over these, so unticking Fullscreen in Application
 * rules writes `fullscreen: false` and wins on the next launch.
 */
export const DEFAULT_APP_RULES: Readonly<Record<string, AppRule>> = {
  infinityhub: { fullscreen: true },
  infinity: { fullscreen: true },
  "infinity-iplay2": { fullscreen: true },
};

export const SHELL_DESIGNS = [
  "domicile",
  "liquid-glass",
  "islands",
  "windows11",
  "macos",
  "minimal",
  "minimal-ring",
  "neon",
  "nordic",
  "paper",
  "retro",
  "compact",
  "noctalia",
  "notch",
  "atelier",
  "signal",
  "mosaic",
  "gothic",
  "blank",
] as const;

export type ShellDesignId = (typeof SHELL_DESIGNS)[number];
export type DesignComponentChoice = ShellDesignId | "inherit";
export type ShellEdge = "top" | "bottom" | "left" | "right";

/**
 * Ready-made packs that pin the panel in their own CSS and therefore ignore
 * the user's `panelPosition`. Keep this list in sync with designs/<id>.css:
 * windows11/retro use a bottom taskbar, nordic/atelier a left rail, and the
 * remaining fixed packs render a top bar.
 */
export const fixedPanelPosition = (design: ShellDesignId): PanelPosition | undefined => {
  switch (design) {
    case "windows11":
    case "retro":
      return "bottom";
    case "nordic":
    case "atelier":
      return "left";
    case "mosaic":
    case "noctalia":
    case "notch":
    case "gothic":
    case "signal":
      return "top";
    default:
      return undefined;
  }
};

/** Effective panel side after applying the active pack's fixed composition. */
export const effectivePanelPosition = (settings: {
  shellDesign: ShellDesignId;
  panelDesign: DesignComponentChoice;
  panelPosition: PanelPosition;
}): PanelPosition => {
  const design = settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
  return fixedPanelPosition(design) ?? settings.panelPosition;
};
export type ExtraDesignLayer = {
  id: string;
  design: DesignComponentChoice;
  position: ShellEdge;
};

export const LOCK_DESIGNS = ["infinity", "minimal", "aurora", "photo"] as const;
export type LockDesignId = (typeof LOCK_DESIGNS)[number];

export type ShortcutMap = Record<string, string>;

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  launcher: "Meta+space",
  launcherAlt: "Meta+a",
  overview: "Meta+Tab",
  overviewPrev: "Meta+Shift+Tab",
  fullscreen: "Meta+Shift+f",
  fullscreenAlias: "Meta+F11",
  escape: "Meta+Escape",
  lock: "Meta+l",
  // Modifier-only chords are not valid, but the shell grabs the left and
  // right Shift keys explicitly while Alt is held and treats them as this
  // action.  Keeping the friendly value here is what the settings UI shows.
  layout: "Alt+Shift",
  close: "Meta+q",
  maximize: "Meta+f",
  floating: "Meta+v",
  minimize: "Meta+m",
  focusPrev: "Meta+Left",
  focusNext: "Meta+Right",
  focusUp: "Meta+Up",
  focusDown: "Meta+Down",
  notifications: "Meta+n",
  theme: "Meta+Shift+t",
  wallpaper: "Meta+Shift+w",
  tiling: "Meta+t",
  tilingScrollPrev: "Meta+PageUp",
  tilingScrollNext: "Meta+PageDown",
  tilingResizePrev: "Meta+Ctrl+Left",
  tilingResizeNext: "Meta+Ctrl+Right",
  workspacePrev: "Meta+Shift+Left",
  workspaceNext: "Meta+Shift+Right",
  workspace1: "Meta+1",
  workspace2: "Meta+2",
  workspace3: "Meta+3",
  workspace4: "Meta+4",
  workspace5: "Meta+5",
  workspace6: "Meta+6",
  workspace7: "Meta+7",
  workspace8: "Meta+8",
  workspace9: "Meta+9",
  moveWorkspace1: "Meta+Shift+1",
  moveWorkspace2: "Meta+Shift+2",
  moveWorkspace3: "Meta+Shift+3",
  moveWorkspace4: "Meta+Shift+4",
  moveWorkspace5: "Meta+Shift+5",
  moveWorkspace6: "Meta+Shift+6",
  moveWorkspace7: "Meta+Shift+7",
  moveWorkspace8: "Meta+Shift+8",
  moveWorkspace9: "Meta+Shift+9",
  settings: "Meta+Shift+c",
  shortcuts: "Meta+k",
  miniAgent: "Meta+Shift+a",
  quickNotes: "Meta+Shift+n",
  notes: "Meta+Shift+o",
  readSelection: "Meta+Shift+s",
  dictate: "Meta+Shift+d",
  terminal: "Meta+Return",
  keyboard: "Meta+Shift+k",
  screenshot: "Print",
  screenshotRegion: "Shift+Print",
  record: "Meta+Shift+r",
};

/**
 * Every user-facing knob of the shell. The customization center writes these
 * keys, the CSS reads them, and the same keys can be set in `shell_options`
 * of `domicile.json`, so a packaged desktop can ship a locked-down look.
 */
export type Settings = {
  // General
  language: Lang;
  /** Desktop-entry IDs, without the `.desktop` suffix. */
  pinned: string[];

  // Look
  shellDesign: ShellDesignId;
  /** Opt-in live application of a constructor layout. */
  constructorLayoutEnabled: boolean;
  /** Last applied sanitised constructor document (legacy/global mirror). */
  constructorLayoutJson: string;
  /** Live layouts keyed by display/output name; `*` means every output. */
  constructorLayouts: Record<string, string>;
  panelDesign: DesignComponentChoice;
  dockDesign: DesignComponentChoice;
  launcherDesign: DesignComponentChoice;
  windowDesign: DesignComponentChoice;
  extraPanels: ExtraDesignLayer[];
  extraDocks: ExtraDesignLayer[];
  autoThemeFromWallpaper: boolean;
  autoBackup: boolean;
  backupKeep: number;
  /** Reveals developer-only editors and coding tools in Settings. */
  developerMode: boolean;
  /** iPlay 2.0 (Infinity Play) web app; the classic IPlay stays available. */
  iplay2Enabled: boolean;
  themeMode: ThemeMode;
  customTheme: CustomTheme;
  gradientOptions: Record<GradientSurface, GradientOptions>;
  accent: string;
  wallpaper: WallpaperName;
  wallpaperMode: WallpaperMode;
  wallpaperImage: string;
  wallpaperFolder: string;
  /** Absolute or ~ path to a local .html/.htm wallpaper document. */
  wallpaperHtml: string;
  /** HTTPS page shown in a sandboxed iframe; many sites refuse framing. */
  wallpaperUrl: string;
  /** Allow scripts in a local HTML wallpaper (developer mode only). */
  wallpaperHtmlScripts: boolean;
  /** Pause an HTML/website wallpaper while on battery. */
  wallpaperPauseOnBattery: boolean;
  wallpaperRecent: string[];
  wallpaperFit: WallpaperFit;
  /** The user picked their own wallpaper instead of the design backdrop. */
  wallpaperCustom: boolean;
  fontFamily: string;
  iconTheme: string;
  iconPack: IconPack;
  cursorTheme: string;
  cursorSize: number;
  widgets: WidgetInstance[];
  windowIcons: { close: string; minimize: string; maximize: string };
  windowActions: { close: WindowAction; minimize: WindowAction; maximize: WindowAction };
  titlebarButtons: TitlebarButton[];
  manualUi: string[];
  extensions: ExtensionDef[];
  calendarEvents: CalendarEvent[];
  wallpaperDim: number;
  wallpaperAnimated: boolean;
  animations: boolean;
  reducedMotion: boolean;

  // Panel
  panelPosition: PanelPosition;
  panelHeight: number;
  panelSideWidth: number;
  panelOpacity: number;
  panelBlur: number;
  panelRadius: number;
  /** Liquid-glass highlights and refraction on top of the panel tint. */
  panelLiquidGlass: boolean;
  /** Backdrop saturation multiplier, 1-2. */
  panelSaturation: number;
  panelBorder: boolean;
  /** Panel drop-shadow strength, percent. */
  panelShadowStrength: number;
  panelShadow: boolean;
  panelShowBrand: boolean;
  panelShowWorkspaces: boolean;
  panelShowActiveTitle: boolean;
  /** macOS app menus (File, Edit, View, Go, Window, Help) in the menu bar. */
  panelShowMacMenus: boolean;
  panelShowClock: boolean;
  panelShowTray: boolean;
  panelShowNetwork: boolean;
  panelShowVolume: boolean;
  panelShowBattery: boolean;
  inputFocusRing: boolean;
  showLayoutIndicator: boolean;
  /** Control-center entries the user chose to hide. */
  controlCenterHidden: string[];
  panelShowNotifications: boolean;
  panelShowOverview: boolean;
  panelShowControl: boolean;
  panelShowPower: boolean;
  panelClockCentered: boolean;
  /** Hide the panel when the pointer is away from its screen edge. */
  panelAutoHide: boolean;
  /** Hide the panel while the focused window is maximized or fullscreen. */
  panelSmartHide: boolean;
  /** Windows 11: put the Start button and app group on the left edge. */
  win11MenuLeft: boolean;
  panelHoverPopovers: boolean;
  panelPopoverMerge: boolean;
  popoverCustom: boolean;
  popoverPlacement: PopoverPlacement;
  popoverOffsetX: number;
  popoverOffsetY: number;
  popoverMaxWidth: number;
  popoverMaxHeight: number;
  popoverRadius: number;
  popoverOpacity: number;
  popoverBlur: number;
  popoverSaturation: number;
  popoverTint: string;
  popoverBorderWidth: number;
  popoverBorderColor: string;
  popoverShadow: number;
  popoverGap: number;
  popoverAnimation: boolean;
  popoverAnimationDuration: number;

  // Desktop and shell chrome
  desktopAllowModify: boolean;
  dockEqualizer: boolean;
  dockEqualizerBars: number;
  dockEqualizerHeight: number;
  dockEqualizerOpacity: number;
  desktopIconSize: number;
  desktopSort: "name" | "size" | "type" | "date" | "none";
  customNavCollapsed: boolean;
  settingsNavCollapsed: boolean;

  // Dock
  dock: DockPosition;
  dockScope: DockScope;
  dockSize: number;
  dockOffset: number;
  dockOpacity: number;
  dockRadius: number;
  dockAutoHide: boolean;
  dockSmartHide: boolean;
  dockMagnify: boolean;
  dockShowRunning: boolean;
  dockShowLauncher: boolean;
  dockSeparator: boolean;

  // Windows
  gaps: number;
  windowRadius: number;
  windowOpacity: number;
  windowBlur: number;
  windowBorderWidth: number;
  inactiveDim: number;
  inactiveBlur: number;
  inactiveDesaturate: number;
  windowShadow: boolean;
  /** Allow normal/floating windows to overlap the panel and dock. */
  windowsOverBars: boolean;
  titlebarHeight: number;
  titlebarStyle: TitlebarStyle;
  windowButtons: WindowButtons;
  windowButtonSide: WindowButtonSide;
  macosWindowButtonSide: WindowButtonSide;
  macosStandardWindowButtons: boolean;
  windowEffect: WindowEffect;
  windowCloseEffect: WindowCloseEffect;
  windowMinimizeEffect: WindowMinimizeEffect;
  windowRestoreEffect: WindowRestoreEffect;
  windowDragEffect: WindowDragEffect;
  windowAnimationDuration: number;
  windowAnimationEasing: AnimationEasing;
  shaderEffects: boolean;
  shaderOpenEffect: ShaderEffectName;
  shaderCloseEffect: ShaderEffectName;
  shaderIntensity: number;
  shaderFrost: boolean;
  /** Backdrop shader used when `shaderFrost` is on. */
  shaderFrostEffect: ShaderEffectName;
  shaderLiquidGlass: boolean;
  shaderOverviewDepth: boolean;
  /** Wallpaper shader used when `shaderOverviewDepth` is on. */
  shaderOverviewEffect: ShaderEffectName;
  shaderThemeWipe: boolean;
  /** Transition shader used when `shaderThemeWipe` is on. */
  shaderThemeEffect: ShaderEffectName;
  shaderWorkspaceEffect: ShaderEffectName;
  customWindowCss: string;
  customWindowJs: string;
  customWindowJsEnabled: boolean;
  cursorEffect: CursorEffect;
  cursorEffectColor: string;
  cursorEffectSize: number;
  cursorEffectDensity: number;
  customCursorCss: string;
  /** Shell window/UI sounds. Off by default; every event has its own preset. */
  soundEnabled: boolean;
  soundVolume: number;
  soundEvents: SoundEventMap;
  soundCustom: SoundCustomMap;
  snapEnabled: boolean;
  snapThreshold: number;
  focusFollowsMouse: boolean;
  doubleClickMaximize: boolean;
  activeBorder: number;

  // Workspaces and overview
  workspaces: number;
  workspaceButtonMode: WorkspaceButtonMode;
  overviewStyle: OverviewStyle;
  overviewColumns: number;

  // Tiling and per-application rules
  tilingMode: boolean;
  tilingLayout: TilingLayout;
  tilingRatio: number;
  tilingScrollWidth: number;
  appRules: Record<string, AppRule>;

  // Keybindings and custom CSS
  shortcuts: ShortcutMap;
  customCss: string;
  customHtml: string;
  customJs: string;

  // Launcher
  launcherStyle: LauncherStyle;
  launcherLayout: LauncherLayout;
  launcherFolders: LauncherFolder[];
  launcherWidth: number;
  launcherColumns: number;
  launcherIconSize: number;
  launcherOpacity: number;
  launcherBlur: number;
  launcherShowComments: boolean;
  launcherShowPinned: boolean;
  launcherShowRecent: boolean;
  /** Show system/config/search-only apps in the browse grid, not just search. */
  launcherShowSystemApps: boolean;

  // Notifications
  notificationEnabled: boolean;
  notificationTimeout: number;
  notificationPosition: NotificationPosition;
  notificationMax: number;
  notificationShowBody: boolean;
  notificationDoNotDisturb: boolean;

  // OSD
  osdEnabled: boolean;
  osdPosition: OsdPosition;
  osdTimeout: number;
  osdStyle: OsdStyle;

  // Clock and calendar
  clockSeconds: boolean;
  clockFormat: ClockFormat;
  weekStart: WeekStart;

  // Lock screen
  lockBlur: number;
  lockDim: number;
  lockShowClock: boolean;
  lockShowDate: boolean;
  lockShowUser: boolean;
  lockShowAvatar: boolean;
  lockClockSeconds: boolean;
  lockShowWidgets: boolean;
  lockShowActions: boolean;
  lockShowNotifications: boolean;
  lockLayout: "center" | "split";
  lockBackground: "wallpaper" | "dark" | "accent";
  lockDesign: LockDesignId;
  /** Saved constructor lock theme currently applied, if any. */
  lockThemeId: string;
  lockWidgets: string[];
  lockTitle: string;
  companionEnabled: boolean;
  companionAi: boolean;
  companionAgent: boolean;
  companionPopups: boolean;
  /** Species id used by the desktop scene, or "mix" for a mixed flock. */
  companionSpecies: string;
  /** Number of creatures on the desktop, 1..16. */
  companionCount: number;
  companionMacros: CompanionMacro[];
  speechGlobal: boolean;

  // Legacy key kept so settings written by build 0.1 still load.
  clockSecondsLegacy?: boolean;
};

export type CompanionMacroAction = "command" | "js" | "python" | "text";

export type CompanionMacro = {
  id: string;
  name: string;
  triggers: string[];
  /** Command, JavaScript, Python source or comma-separated text variants. */
  command: string;
  action: CompanionMacroAction;
  confirm: boolean;
  enabled: boolean;
};

const DEFAULT_COMPANION_MACROS: CompanionMacro[] = [
  {
    id: "open-browser",
    name: "Открыть браузер",
    triggers: [
      "открой браузер",
      "открыть браузер",
      "запусти браузер",
      "браузер",
      "/firefox",
      "/firefirefox",
      "firefirefox",
    ],
    command: "firefox",
    action: "command",
    confirm: false,
    enabled: true,
  },
  {
    id: "open-terminal",
    name: "Открыть терминал",
    triggers: ["открой терминал", "открыть терминал", "запусти терминал", "терминал", "/terminal", "/foot"],
    command: "foot",
    action: "command",
    confirm: false,
    enabled: true,
  },
  {
    id: "open-files",
    name: "Открыть файлы",
    triggers: ["открой файлы", "открыть файлы", "файловый менеджер", "/files", "/nautilus"],
    command: "xdg-open ~",
    action: "command",
    confirm: false,
    enabled: true,
  },
  {
    id: "open-settings",
    name: "Открыть настройки",
    triggers: ["открой настройки", "настройки системы", "настройки", "/settings"],
    command: "shell:settings",
    action: "command",
    confirm: false,
    enabled: true,
  },
  {
    id: "lock-session",
    name: "Заблокировать сеанс",
    triggers: ["заблокируй", "заблокировать", "lock", "/lock"],
    command: "shell:lock",
    action: "command",
    confirm: false,
    enabled: true,
  },
];

export const DEFAULT_SETTINGS: Settings = {
  language: "ru",
  pinned: ["org.gnome.Nautilus", "zen-browser", "foot", "org.gnome.Loupe"],

  shellDesign: "domicile",
  constructorLayoutEnabled: false,
  constructorLayoutJson: "",
  constructorLayouts: {},
  panelDesign: "inherit",
  dockDesign: "inherit",
  launcherDesign: "inherit",
  windowDesign: "inherit",
  extraPanels: [],
  extraDocks: [],
  autoThemeFromWallpaper: false,
  autoBackup: true,
  backupKeep: 10,
  developerMode: false,
  iplay2Enabled: true,
  themeMode: "dark",
  customTheme: {
    background: "#05070d",
    gradientFrom: "#0d1830",
    gradientTo: "#05070d",
    backgroundImage: "",
    surface: "#10141f",
    surfaceStrong: "#171c2a",
    surfaceSoft: "#1c2233",
    text: "#e9edf8",
    textDim: "#aab4c8",
    border: "#2a3348",
    borderStrong: "#3a465f",
    panel: "#10141f",
    dock: "#10141f",
    window: "#10141f",
    launcher: "#10141f",
    popover: "#10141f",
    panelGradient: "",
    dockGradient: "",
    windowGradient: "",
    launcherGradient: "",
    popoverGradient: "",
    borderGradient: "",
    accent: "#7aa2ff",
  },
  accent: "#7aa2ff",
  gradientOptions: {
    panel: { style: "linear", angle: 135, palette: "aurora" },
    dock: { style: "linear", angle: 135, palette: "aurora" },
    window: { style: "linear", angle: 135, palette: "aurora" },
    launcher: { style: "linear", angle: 135, palette: "aurora" },
    popover: { style: "linear", angle: 135, palette: "aurora" },
    border: { style: "linear", angle: 135, palette: "aurora" },
  },
  wallpaper: "start",
  wallpaperMode: "builtin",
  wallpaperImage: "",
  wallpaperFolder: "~/Pictures",
  wallpaperHtml: "",
  wallpaperUrl: "",
  wallpaperHtmlScripts: false,
  wallpaperPauseOnBattery: true,
  wallpaperRecent: [],
  wallpaperFit: "cover",
  wallpaperCustom: false,
  fontFamily: "Inter, Noto Sans, DejaVu Sans, system-ui, sans-serif",
  iconTheme: "Adwaita",
  iconPack: "domicile",
  cursorTheme: "InfinityOS",
  cursorSize: 24,
  widgets: [],
  windowIcons: { close: "", minimize: "", maximize: "" },
  windowActions: { close: "default", minimize: "default", maximize: "default" },
  titlebarButtons: [],
  manualUi: [],
  extensions: [],
  calendarEvents: [],
  wallpaperDim: 22,
  wallpaperAnimated: true,
  animations: true,
  reducedMotion: false,

  panelPosition: "top",
  panelHeight: 46,
  panelSideWidth: 64,
  panelOpacity: 0.72,
  panelBlur: 22,
  panelRadius: 18,
  panelLiquidGlass: false,
  panelSaturation: 1.3,
  panelBorder: true,
  panelShadowStrength: 100,
  panelShadow: true,
  panelShowBrand: true,
  panelShowWorkspaces: true,
  panelShowActiveTitle: true,
  panelShowMacMenus: true,
  panelShowClock: true,
  panelShowTray: true,
  panelShowNetwork: true,
  panelShowVolume: true,
  panelShowBattery: true,
  inputFocusRing: false,
  showLayoutIndicator: true,
  controlCenterHidden: [],
  panelShowNotifications: true,
  panelShowOverview: true,
  panelShowControl: true,
  panelShowPower: true,
  panelClockCentered: true,
  panelAutoHide: false,
  panelSmartHide: false,
  win11MenuLeft: false,
  panelHoverPopovers: false,
  panelPopoverMerge: false,
  popoverCustom: false,
  popoverPlacement: "anchored",
  popoverOffsetX: 0,
  popoverOffsetY: 0,
  popoverMaxWidth: 520,
  popoverMaxHeight: 620,
  popoverRadius: 20,
  popoverOpacity: 92,
  popoverBlur: 28,
  popoverSaturation: 1.35,
  popoverTint: "#10141f",
  popoverBorderWidth: 1,
  popoverBorderColor: "#2a3348",
  popoverShadow: 60,
  popoverGap: 10,
  popoverAnimation: true,
  popoverAnimationDuration: 160,

  desktopAllowModify: true,
  dockEqualizer: true,
  dockEqualizerBars: 40,
  dockEqualizerHeight: 16,
  dockEqualizerOpacity: 0.82,
  desktopIconSize: 64,
  desktopSort: "name",
  customNavCollapsed: false,
  settingsNavCollapsed: false,

  dock: "bottom",
  dockScope: "all",
  dockSize: 56,
  dockOffset: 50,
  dockOpacity: 0.78,
  dockRadius: 24,
  dockAutoHide: false,
  dockSmartHide: false,
  dockMagnify: true,
  dockShowRunning: true,
  dockShowLauncher: true,
  dockSeparator: true,

  gaps: 10,
  windowRadius: 16,
  windowOpacity: 0.96,
  windowBlur: 18,
  windowBorderWidth: 1,
  inactiveDim: 0,
  inactiveBlur: 0,
  inactiveDesaturate: 0,
  windowShadow: true,
  windowsOverBars: false,
  titlebarHeight: 38,
  titlebarStyle: "glass",
  windowButtons: "all",
  windowButtonSide: "right",
  macosWindowButtonSide: "left",
  macosStandardWindowButtons: false,
  windowEffect: "none",
  windowCloseEffect: "none",
  windowMinimizeEffect: "none",
  windowRestoreEffect: "none",
  windowDragEffect: "none",
  windowAnimationDuration: 280,
  windowAnimationEasing: "smooth",
  shaderEffects: false,
  shaderOpenEffect: "dissolve",
  shaderCloseEffect: "smoke",
  shaderIntensity: 70,
  shaderFrost: false,
  shaderFrostEffect: "frost",
  shaderLiquidGlass: false,
  shaderOverviewDepth: false,
  shaderOverviewEffect: "depth-of-field",
  shaderThemeWipe: false,
  shaderThemeEffect: "theme-wipe",
  shaderWorkspaceEffect: "none",
  customWindowCss: "",
  customWindowJs: "",
  customWindowJsEnabled: false,
  cursorEffect: "none",
  cursorEffectColor: "#7aa2ff",
  cursorEffectSize: 7,
  cursorEffectDensity: 4,
  customCursorCss: "",
  soundEnabled: false,
  soundVolume: 60,
  soundEvents: {
    windowOpen: "soft",
    windowClose: "pop",
    windowMinimize: "click",
    windowMaximize: "chime",
    windowRestore: "soft",
    uiClick: "click",
  },
  soundCustom: {
    windowOpen: "",
    windowClose: "",
    windowMinimize: "",
    windowMaximize: "",
    windowRestore: "",
    uiClick: "",
  },
  snapEnabled: true,
  snapThreshold: 18,
  focusFollowsMouse: false,
  doubleClickMaximize: true,
  activeBorder: 1,

  workspaces: 6,
  workspaceButtonMode: "overview",
  overviewStyle: "grid",
  overviewColumns: 3,

  tilingMode: false,
  tilingLayout: "dwindle",
  tilingRatio: 0.6,
  tilingScrollWidth: 0.45,
  appRules: { ...DEFAULT_APP_RULES },

  shortcuts: { ...DEFAULT_SHORTCUTS },
  customCss: "",
  customHtml: "",
  customJs: "",

  launcherStyle: "full",
  launcherLayout: "modern",
  launcherFolders: [],
  launcherWidth: 880,
  launcherColumns: 4,
  launcherIconSize: 44,
  launcherOpacity: 0.86,
  launcherBlur: 30,
  launcherShowComments: true,
  launcherShowPinned: true,
  launcherShowRecent: true,
  launcherShowSystemApps: false,

  notificationEnabled: true,
  notificationTimeout: 6,
  notificationPosition: "top-right",
  notificationMax: 4,
  notificationShowBody: true,
  notificationDoNotDisturb: false,

  osdEnabled: true,
  osdPosition: "center",
  osdTimeout: 1700,
  osdStyle: "bar",

  clockSeconds: false,
  clockFormat: "24h",
  weekStart: "monday",

  lockBlur: 28,
  lockDim: 30,
  lockShowClock: true,
  lockShowDate: true,
  lockShowUser: true,
  lockShowAvatar: true,
  lockClockSeconds: true,
  lockShowWidgets: true,
  lockShowActions: true,
  lockShowNotifications: true,
  lockLayout: "center",
  lockBackground: "wallpaper",
  lockDesign: "infinity",
  lockThemeId: "",
  lockWidgets: ["calendar", "notes", "system", "media"],
  lockTitle: "InfinityOS",
  companionEnabled: false,
  companionAi: false,
  companionAgent: false,
  companionPopups: false,
  companionSpecies: "mix",
  companionCount: 8,
  companionMacros: DEFAULT_COMPANION_MACROS.map((macro) => ({
    ...macro,
    triggers: [...macro.triggers],
  })),
  speechGlobal: true,
};

const SETTINGS_KEY = "infinityos.domicile.settings.v2";
const LEGACY_SETTINGS_KEY = "infinityos.domicile.settings.v1";

const asBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;
const asNumber = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
const asString = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T => (typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback);

const SHADER_EFFECT_NAMES: readonly ShaderEffectName[] = [
  "none",
  "dissolve",
  "smoke",
  "swarm",
  "cloth",
  "liquid-glass",
  "cube",
  "frost",
  "theme-wipe",
  "slide-blur",
  "depth-of-field",
];

/**
 * Shader names are either a built-in effect or a user shader saved by
 * `custom-shaders.ts`. The custom name survives a settings reload even when
 * its definition is missing; the animator then falls back to CSS.
 */
const shaderChoice = (
  source: Record<string, unknown>,
  key: keyof Settings,
  fallback: ShaderEffectName,
): ShaderEffectName => {
  const value = source[key];
  if (typeof value !== "string") return fallback;
  if ((SHADER_EFFECT_NAMES as readonly string[]).includes(value)) {
    return value as ShaderEffectName;
  }
  if (/^custom-[a-z0-9][a-z0-9-]{0,39}$/.test(value)) {
    return value as ShaderEffectName;
  }
  return fallback;
};
const asAccent = (value: unknown, fallback: string): string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

const num = (source: Record<string, unknown>, key: keyof Settings, min: number, max: number): number =>
  asNumber(source[key], DEFAULT_SETTINGS[key] as number, min, max);
const bool = (source: Record<string, unknown>, key: keyof Settings): boolean =>
  asBoolean(source[key], DEFAULT_SETTINGS[key] as boolean);
const choice = <T extends string>(
  source: Record<string, unknown>,
  key: keyof Settings,
  allowed: readonly T[],
): T => asString(source[key], allowed, DEFAULT_SETTINGS[key] as T);

const normaliseRules = (raw: unknown): Record<string, AppRule> => {
  const rules: Record<string, AppRule> = {};
  for (const [key, rule] of Object.entries(DEFAULT_APP_RULES)) {
    rules[key] = { ...rule };
  }
  if (raw === null || typeof raw !== "object") return rules;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key.length > 200 || value === null || typeof value !== "object") continue;
    const rule = value as Record<string, unknown>;
    const next: AppRule = {};
    if (typeof rule.floating === "boolean") next.floating = rule.floating;
    if (typeof rule.maximized === "boolean") next.maximized = rule.maximized;
    if (typeof rule.fullscreen === "boolean") next.fullscreen = rule.fullscreen;
    if (typeof rule.alwaysOnTop === "boolean") next.alwaysOnTop = rule.alwaysOnTop;
    if (typeof rule.noTitlebar === "boolean") next.noTitlebar = rule.noTitlebar;
    if (typeof rule.autostart === "boolean") next.autostart = rule.autostart;
    if (typeof rule.singleInstance === "boolean") next.singleInstance = rule.singleInstance;
    if (typeof rule.pinned === "boolean") next.pinned = rule.pinned;
    if (typeof rule.hidden === "boolean") next.hidden = rule.hidden;
    if (typeof rule.skipTaskbar === "boolean") next.skipTaskbar = rule.skipTaskbar;
    if (typeof rule.shortcut === "string") {
      const shortcut = rule.shortcut.trim();
      if (isSafeShortcut(shortcut)) next.shortcut = shortcut;
    }
    if (typeof rule.command === "string") next.command = rule.command.slice(0, 1000);
    if (typeof rule.args === "string") next.args = rule.args.slice(0, 1000);
    if (typeof rule.cwd === "string") next.cwd = rule.cwd.slice(0, 1000);
    if (typeof rule.env === "string") next.env = rule.env.slice(0, 4000);
    if (typeof rule.opacity === "number") next.opacity = Math.min(1, Math.max(0.1, rule.opacity));
    if (typeof rule.radius === "number") next.radius = Math.min(40, Math.max(0, rule.radius));
    if (typeof rule.borderColor === "string" && /^#[0-9a-f]{6}$/i.test(rule.borderColor)) next.borderColor = rule.borderColor;
    if (typeof rule.titlebarColor === "string" && /^#[0-9a-f]{6}$/i.test(rule.titlebarColor)) next.titlebarColor = rule.titlebarColor;
    if (typeof rule.width === "number") next.width = Math.round(rule.width);
    if (typeof rule.height === "number") next.height = Math.round(rule.height);
    if (typeof rule.x === "number") next.x = Math.round(rule.x);
    if (typeof rule.y === "number") next.y = Math.round(rule.y);
    if (typeof rule.css === "string") next.css = rule.css.slice(0, 20_000);
    if (typeof rule.html === "string") next.html = rule.html.slice(0, 20_000);
    if (typeof rule.js === "string") next.js = rule.js.slice(0, 20_000);
    if (typeof rule.workspace === "number" && Number.isFinite(rule.workspace)) {
      next.workspace = Math.round(Math.min(9, Math.max(1, rule.workspace)));
    }
    if (Object.keys(next).length > 0) {
      // Merge into an existing canonical key (including a default rule) so a
      // saved `infinityhub.desktop` and the default `infinityhub` do not both
      // exist and fight over which fullscreen value wins.
      const canonical = key.replace(/\.desktop$/i, "").toLowerCase();
      let target = key;
      for (const existing of Object.keys(rules)) {
        if (existing.replace(/\.desktop$/i, "").toLowerCase() === canonical) {
          target = existing;
          break;
        }
      }
      rules[target] = { ...(rules[target] ?? {}), ...next };
    }
  }
  return rules;
};

const normaliseTheme = (raw: unknown): CustomTheme => {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const color = (key: keyof CustomTheme): string =>
    typeof source[key] === "string" && /^#[0-9a-f]{6}$/i.test(source[key] as string)
      ? (source[key] as string)
      : DEFAULT_SETTINGS.customTheme[key];
  return {
    background: color("background"),
    gradientFrom: color("gradientFrom"),
    gradientTo: color("gradientTo"),
    // The theme picker accepts images up to 1.5 MB; as a data URL that is
    // roughly 2 MB of text.  Truncating at 2000 characters silently broke
    // every saved custom background on the next launch.
    backgroundImage:
      typeof source.backgroundImage === "string" ? source.backgroundImage.slice(0, 2_500_000) : "",
    panelGradient: typeof source.panelGradient === "string" ? source.panelGradient.slice(0, 2000) : "",
    dockGradient: typeof source.dockGradient === "string" ? source.dockGradient.slice(0, 2000) : "",
    windowGradient: typeof source.windowGradient === "string" ? source.windowGradient.slice(0, 2000) : "",
    launcherGradient: typeof source.launcherGradient === "string" ? source.launcherGradient.slice(0, 2000) : "",
    popoverGradient: typeof source.popoverGradient === "string" ? source.popoverGradient.slice(0, 2000) : "",
    borderGradient: typeof source.borderGradient === "string" ? source.borderGradient.slice(0, 2000) : "",
    surface: color("surface"),
    surfaceStrong: color("surfaceStrong"),
    surfaceSoft: color("surfaceSoft"),
    text: color("text"),
    textDim: color("textDim"),
    border: color("border"),
    borderStrong: color("borderStrong"),
    panel: color("panel"),
    dock: color("dock"),
    window: color("window"),
    launcher: color("launcher"),
    popover: color("popover"),
    accent: color("accent"),
  };
};

export const WIDGET_TYPES: readonly WidgetType[] = [
  "clock",
  "date",
  "calendar",
  "system",
  "battery",
  "network",
  "volume",
  "weather",
  "notes",
  "todo",
  "media",
  "clipboard",
  "launcher",
  "sysinfo",
  "countdown",
  "stopwatch",
  "calculator",
  "news",
  "quote",
  "disk",
  "processes",
  "worldclock",
  "shortcuts",
  "rss",
  "timer",
  "python",
  "custom",
];

const normaliseRepoOrigin = (raw: unknown): RepoOrigin | undefined => {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const text = (key: string, max: number): string =>
    typeof source[key] === "string" ? (source[key] as string).slice(0, max) : "";
  const repoId = text("repoId", 80);
  const repoUrl = text("repoUrl", 2000);
  const itemId = text("itemId", 80);
  if (repoId === "" || repoUrl === "" || itemId === "") return undefined;
  return {
    repoId,
    repoUrl,
    itemId,
    ...(typeof source.version === "string" ? { version: source.version.slice(0, 40) } : {}),
  };
};

const normalisePermissions = (raw: unknown): ExtensionPermission[] => {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(EXTENSION_PERMISSIONS);
  return [...new Set(raw.filter((item): item is string => typeof item === "string" && allowed.has(item)))]
    .slice(0, EXTENSION_PERMISSIONS.length) as ExtensionPermission[];
};

const normaliseWidgets = (raw: unknown): WidgetInstance[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
    .slice(0, 80)
    .flatMap((item, index) => {
      const type = item.type;
      if (typeof type !== "string" || !(WIDGET_TYPES as readonly string[]).includes(type)) return [];
      const number = (key: string, fallback: number, min: number, max: number): number =>
        typeof item[key] === "number" && Number.isFinite(item[key])
          ? Math.min(max, Math.max(min, item[key] as number))
          : fallback;
      return [{
        id: typeof item.id === "string" && item.id !== "" ? item.id.slice(0, 80) : `w${index}`,
        type: type as WidgetType,
        x: number("x", 24, -4000, 8000),
        y: number("y", 80, 0, 8000),
        width: number("width", 240, 140, 1200),
        height: number("height", 160, 80, 900),
        color:
          typeof item.color === "string" && /^#[0-9a-f]{6}$/i.test(item.color)
            ? item.color
            : undefined,
        opacity: typeof item.opacity === "number" ? Math.min(1, Math.max(0.1, item.opacity)) : undefined,
        radius: typeof item.radius === "number" ? Math.min(36, Math.max(0, item.radius)) : undefined,
        title: typeof item.title === "string" ? item.title.slice(0, 80) : undefined,
        text: typeof item.text === "string" ? item.text.slice(0, 4000) : undefined,
        city: typeof item.city === "string" ? item.city.slice(0, 120) : undefined,
        value: typeof item.value === "string" ? item.value.slice(0, 500) : undefined,
        expanded: item.expanded === true ? true : undefined,
        compactWidth:
          typeof item.compactWidth === "number" && Number.isFinite(item.compactWidth)
            ? Math.min(1200, Math.max(140, item.compactWidth))
            : undefined,
        compactHeight:
          typeof item.compactHeight === "number" && Number.isFinite(item.compactHeight)
            ? Math.min(900, Math.max(80, item.compactHeight))
            : undefined,
        scriptEnabled: item.scriptEnabled === true ? true : undefined,
        origin: normaliseRepoOrigin(item.origin),
      }];
    });
};

const normaliseExtensions = (raw: unknown): ExtensionDef[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
    .slice(0, 40)
    .flatMap((item, index) => {
      if (typeof item.id !== "string" || item.id.trim() === "") return [];
      return [{
        id: item.id.slice(0, 80),
        name: typeof item.name === "string" ? item.name.slice(0, 120) : `Extension ${index + 1}`,
        enabled: item.enabled !== false,
        css: typeof item.css === "string" ? item.css.slice(0, 50_000) : "",
        html: typeof item.html === "string" ? item.html.slice(0, 50_000) : "",
        js: typeof item.js === "string" ? item.js.slice(0, 50_000) : "",
        python: typeof item.python === "string" ? item.python.slice(0, 50_000) : "",
        pythonEnabled: item.pythonEnabled === true,
        permissions: normalisePermissions(item.permissions),
        homepage: typeof item.homepage === "string" ? item.homepage.slice(0, 500) : undefined,
        origin: normaliseRepoOrigin(item.origin),
      }];
    });
};

const normaliseDesignChoice = (raw: unknown): DesignComponentChoice =>
  typeof raw === "string" && (SHELL_DESIGNS as readonly string[]).includes(raw)
    ? (raw as ShellDesignId)
    : "inherit";

const normaliseExtraLayers = (raw: unknown, prefix: string): ExtraDesignLayer[] => {
  if (!Array.isArray(raw)) return [];
  const layers: ExtraDesignLayer[] = [];
  const ids = new Set<string>();
  for (const [index, item] of raw.entries()) {
    if (item === null || typeof item !== "object") continue;
    const value = item as Record<string, unknown>;
    const design = normaliseDesignChoice(value.design);
    const position =
      value.position === "top" ||
      value.position === "bottom" ||
      value.position === "left" ||
      value.position === "right"
        ? value.position
        : "top";
    let id =
      typeof value.id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(value.id)
        ? value.id
        : `${prefix}-${index + 1}`;
    while (ids.has(id)) id = `${id}-${index + 1}`;
    ids.add(id);
    layers.push({ id, design, position });
    if (layers.length >= 6) break;
  }
  return layers;
};

export const normaliseLockDesign = (raw: unknown): LockDesignId =>
  typeof raw === "string" && (LOCK_DESIGNS as readonly string[]).includes(raw)
    ? (raw as LockDesignId)
    : "infinity";

const normaliseManualUi = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  return [...new Set(
    raw.filter(
      (key): key is string =>
        typeof key === "string" && (MANUAL_UI_KEYS as readonly string[]).includes(key),
    ),
  )].slice(0, MANUAL_UI_KEYS.length);
};

const normaliseLauncherFolders = (raw: unknown): LauncherFolder[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
    .slice(0, 40)
    .flatMap((item, index) => {
      if (typeof item.name !== "string" || item.name.trim() === "") return [];
      const apps = Array.isArray(item.apps)
        ? [...new Set(
            item.apps.filter((key): key is string => typeof key === "string" && key !== "")
              .map((key) => key.slice(0, 300)),
          )].slice(0, 100)
        : [];
      return [{
        id: typeof item.id === "string" && item.id !== "" ? item.id.slice(0, 80) : `folder${index}`,
        name: item.name.trim().slice(0, 60),
        apps,
      }];
    });
};

const normaliseTitlebarButtons = (raw: unknown): TitlebarButton[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
    .slice(0, 8)
    .flatMap((item, index) => {
      const action =
        typeof item.action === "string" &&
        (TITLEBAR_ACTIONS as readonly string[]).includes(item.action)
          ? (item.action as TitlebarButtonAction)
          : "pin";
      return [{
        id: typeof item.id === "string" && item.id !== "" ? item.id.slice(0, 80) : `tb${index}`,
        label: typeof item.label === "string" ? item.label.slice(0, 80) : "",
        icon: typeof item.icon === "string" ? item.icon.slice(0, 300_000) : "",
        action,
        side: item.side === "left" ? "left" : "right",
        script: typeof item.script === "string" ? item.script.slice(0, 20_000) : "",
      }];
    });
};

const normaliseEvents = (raw: unknown): CalendarEvent[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
    .filter(
      (item) =>
        typeof item.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
        typeof item.title === "string",
    )
    .slice(0, 500)
    .map((item) => ({ date: item.date as string, title: (item.title as string).slice(0, 200) }));
};

const SHORTCUT_MODIFIER = /(?:^|\+)(?:Meta|Ctrl|Control|Alt|Super|Mod[1-5])(?:\+|$)/i;
const SAFE_SHORTCUT_ALONE = /^(?:F(?:[1-9]|1[0-9]|2[0-4])|Print|PrintScreen)$/i;
const SAFE_SHIFT_SHORTCUT = /^Shift\+(?:F(?:[1-9]|1[0-9]|2[0-4])|Print|PrintScreen)$/i;

/**
 * A global grab must not swallow ordinary typing.  Require a real modifier;
 * only the function keys, Print Screen, and Shift+Print are safe alone.  The
 * Alt+Shift layout gesture is the one modifier-only chord the shell handles.
 */
export const isSafeShortcut = (value: string): boolean => {
  const chord = value.trim();
  if (chord === "" || !/^[A-Za-z0-9+_-]{1,80}$/.test(chord)) return false;
  if (chord.toLowerCase() === "alt+shift") return true;
  if (SAFE_SHORTCUT_ALONE.test(chord) || SAFE_SHIFT_SHORTCUT.test(chord)) return true;
  const modifiers = new Set(["meta", "ctrl", "control", "alt", "shift", "super", "mod1", "mod2", "mod3", "mod4", "mod5"]);
  const hasKey = chord
    .split("+")
    .map((part) => part.trim().toLowerCase())
    .some((part) => part !== "" && !modifiers.has(part));
  return hasKey && SHORTCUT_MODIFIER.test(chord);
};

const normaliseShortcuts = (raw: unknown): ShortcutMap => {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const shortcuts: ShortcutMap = {};
  for (const key of Object.keys(DEFAULT_SHORTCUTS)) {
    const value = source[key];
    shortcuts[key] =
      typeof value === "string" && isSafeShortcut(value)
        ? value
        : (DEFAULT_SHORTCUTS[key] as string);
  }
  for (const [key, value] of Object.entries(source)) {
    if (key in shortcuts) continue;
    if (typeof value !== "string" || !isSafeShortcut(value)) continue;
    shortcuts[key] = value;
  }
  return shortcuts;
};

const normaliseGradientOptions = (raw: unknown): Record<GradientSurface, GradientOptions> => {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const one = (surface: GradientSurface): GradientOptions => {
    const item =
      source[surface] !== null && typeof source[surface] === "object"
        ? (source[surface] as Record<string, unknown>)
        : {};
    return {
      style: item.style === "radial" || item.style === "conic" ? item.style : "linear",
      angle:
        typeof item.angle === "number"
          ? Math.min(360, Math.max(0, Math.round(item.angle)))
          : 135,
      palette: typeof item.palette === "string" ? item.palette.slice(0, 40) : "aurora",
    };
  };
  return {
    panel: one("panel"),
    dock: one("dock"),
    window: one("window"),
    launcher: one("launcher"),
    popover: one("popover"),
    border: one("border"),
  };
};

const normaliseWindowAction = (value: unknown): WindowAction =>
  value === "close" || value === "minimize" || value === "maximize" || value === "fullscreen"
    ? value
    : "default";

const normaliseCompanionMacros = (value: unknown): CompanionMacro[] => {
  if (!Array.isArray(value)) {
    return DEFAULT_COMPANION_MACROS.map((macro) => ({
      ...macro,
      triggers: [...macro.triggers],
    }));
  }
  const macros: CompanionMacro[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (item === null || typeof item !== "object") continue;
    const source = item as Record<string, unknown>;
    const command =
      typeof source.command === "string" ? source.command.trim().slice(0, 500) : "";
    const triggers = Array.isArray(source.triggers)
      ? source.triggers
          .filter((trigger): trigger is string => typeof trigger === "string")
          .map((trigger) => trigger.trim().slice(0, 120))
          .filter((trigger) => trigger !== "")
          .slice(0, 20)
      : [];
    if (command === "" || triggers.length === 0) continue;
    const id =
      typeof source.id === "string" && source.id.trim() !== ""
        ? source.id.trim().slice(0, 64)
        : `macro-${macros.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const action: CompanionMacroAction =
      source.action === "js" ||
      source.action === "python" ||
      source.action === "text" ||
      source.action === "command"
        ? source.action
        : "command";
    macros.push({
      id,
      name:
        typeof source.name === "string" && source.name.trim() !== ""
          ? source.name.trim().slice(0, 80)
          : triggers[0] ?? "Macro",
      triggers,
      command,
      action,
      confirm: source.confirm === true,
      enabled: source.enabled !== false,
    });
    if (macros.length >= 50) break;
  }
  return macros;
};

const normaliseSoundPreset = (value: unknown, fallback: SoundPreset): SoundPreset =>
  typeof value === "string" && (SOUND_PRESETS as readonly string[]).includes(value)
    ? (value as SoundPreset)
    : fallback;

const normaliseSoundEvents = (raw: unknown): SoundEventMap => {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = { ...DEFAULT_SETTINGS.soundEvents };
  for (const event of SOUND_EVENTS) {
    result[event] = normaliseSoundPreset(source[event], result[event]);
  }
  return result;
};

const normaliseSoundCustom = (raw: unknown): SoundCustomMap => {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = { ...DEFAULT_SETTINGS.soundCustom };
  let total = 0;
  for (const event of SOUND_EVENTS) {
    const value = source[event];
    if (typeof value !== "string" || !value.startsWith("data:")) {
      result[event] = "";
      continue;
    }
    // A short UI sound is well under this; the cap protects localStorage from
    // an accidental multi-megabyte music file.
    if (value.length > 1_500_000 || total + value.length > 3_000_000) {
      result[event] = "";
      continue;
    }
    total += value.length;
    result[event] = value;
  }
  return result;
};

/** Take only known keys with values the shell can use. */
export const normaliseSettings = (raw: unknown): Settings => {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawLayout = source.constructorLayoutJson;
  const layoutJson = typeof rawLayout === "string" ? rawLayout : "";
  // Never persist a truncated layout: a half-written JSON string would turn a
  // recoverable oversized import into a permanently broken one. An empty JSON
  // string also cannot be an active live layout.
  const layoutUsable = layoutJson.trim() !== "" && layoutJson.length <= 500_000;
  const layoutMap = normaliseConstructorLayouts(source.constructorLayouts);
  const hasLayoutMap = Object.keys(layoutMap).length > 0;
  const layoutEnabled = (layoutUsable || hasLayoutMap) && bool(source, "constructorLayoutEnabled");
  return {
    language: choice(source, "language", ["ru", "en"] as const),
    pinned: Array.isArray(source.pinned)
      ? source.pinned.filter((id): id is string => typeof id === "string").slice(0, 32)
      : [...DEFAULT_SETTINGS.pinned],

    shellDesign: choice(source, "shellDesign", SHELL_DESIGNS),
    constructorLayoutEnabled: layoutEnabled,
    constructorLayoutJson: layoutUsable ? layoutJson : "",
    constructorLayouts: layoutMap,
    panelDesign: normaliseDesignChoice(source.panelDesign),
    dockDesign: normaliseDesignChoice(source.dockDesign),
    launcherDesign: normaliseDesignChoice(source.launcherDesign),
    windowDesign: normaliseDesignChoice(source.windowDesign),
    extraPanels: normaliseExtraLayers(source.extraPanels, "panel"),
    extraDocks: normaliseExtraLayers(source.extraDocks, "dock"),
    autoThemeFromWallpaper: bool(source, "autoThemeFromWallpaper"),
    autoBackup: bool(source, "autoBackup"),
    backupKeep: Math.round(num(source, "backupKeep", 1, 30)),
    developerMode: bool(source, "developerMode"),
    iplay2Enabled: bool(source, "iplay2Enabled"),
    themeMode: choice(source, "themeMode", ["auto", "light", "dark", "custom"] as const),
    customTheme: normaliseTheme(source.customTheme),
    gradientOptions: normaliseGradientOptions(source.gradientOptions),
    accent: asAccent(source.accent, DEFAULT_SETTINGS.accent),
    wallpaper: choice(source, "wallpaper", ["start", "aurora", "midnight", "graphite", "ocean"] as const),
    wallpaperMode: choice(source, "wallpaperMode", [
      "builtin",
      "image",
      "folder",
      "html",
      "url",
    ] as const),
    wallpaperImage:
      typeof source.wallpaperImage === "string"
        ? source.wallpaperImage.slice(0, 4096)
        : "",
    wallpaperFolder:
      typeof source.wallpaperFolder === "string" && source.wallpaperFolder.trim() !== ""
        ? source.wallpaperFolder.slice(0, 4096)
        : DEFAULT_SETTINGS.wallpaperFolder,
    wallpaperHtml:
      typeof source.wallpaperHtml === "string"
        ? source.wallpaperHtml.trim().slice(0, 4096)
        : "",
    wallpaperUrl: (() => {
      const value =
        typeof source.wallpaperUrl === "string" ? source.wallpaperUrl.trim().slice(0, 4096) : "";
      return /^https:\/\/[^\s]+$/i.test(value) ? value : "";
    })(),
    wallpaperHtmlScripts:
      bool(source, "wallpaperHtmlScripts") && bool(source, "developerMode"),
    wallpaperPauseOnBattery:
      typeof source.wallpaperPauseOnBattery === "boolean"
        ? source.wallpaperPauseOnBattery
        : true,
    wallpaperRecent: Array.isArray(source.wallpaperRecent)
      ? source.wallpaperRecent
          .filter((value): value is string => typeof value === "string")
          .slice(0, 12)
      : [],
    wallpaperFit: choice(source, "wallpaperFit", [
      "cover",
      "contain",
      "stretch",
      "center",
      "tile",
    ]),
    wallpaperCustom:
      typeof source.wallpaperCustom === "boolean"
        ? source.wallpaperCustom
        : source.wallpaperMode === "image" ||
          source.wallpaperMode === "folder" ||
          source.wallpaperMode === "html" ||
          source.wallpaperMode === "url",
    fontFamily:
      typeof source.fontFamily === "string" && source.fontFamily.trim() !== ""
        ? source.fontFamily.slice(0, 200)
        : DEFAULT_SETTINGS.fontFamily,
    iconTheme:
      typeof source.iconTheme === "string" &&
      /^[A-Za-z0-9._-]{1,100}$/.test(source.iconTheme.trim())
        ? source.iconTheme.trim()
        : DEFAULT_SETTINGS.iconTheme,
    iconPack: choice(source, "iconPack", ICON_PACKS),
    cursorTheme:
      typeof source.cursorTheme === "string" &&
      /^[A-Za-z0-9._-]{1,100}$/.test(source.cursorTheme.trim())
        ? source.cursorTheme.trim()
        : DEFAULT_SETTINGS.cursorTheme,
    cursorSize: num(source, "cursorSize", 16, 64),
    widgets: normaliseWidgets(source.widgets),
    windowIcons: {
      close:
        typeof (source.windowIcons as Record<string, unknown> | undefined)?.close === "string"
          ? ((source.windowIcons as Record<string, unknown>).close as string).slice(0, 300_000)
          : "",
      minimize:
        typeof (source.windowIcons as Record<string, unknown> | undefined)?.minimize === "string"
          ? ((source.windowIcons as Record<string, unknown>).minimize as string).slice(0, 300_000)
          : "",
      maximize:
        typeof (source.windowIcons as Record<string, unknown> | undefined)?.maximize === "string"
          ? ((source.windowIcons as Record<string, unknown>).maximize as string).slice(0, 300_000)
          : "",
    },
    windowActions: {
      close: normaliseWindowAction((source.windowActions as Record<string, unknown> | undefined)?.close),
      minimize: normaliseWindowAction((source.windowActions as Record<string, unknown> | undefined)?.minimize),
      maximize: normaliseWindowAction((source.windowActions as Record<string, unknown> | undefined)?.maximize),
    },
    titlebarButtons: normaliseTitlebarButtons(source.titlebarButtons),
    manualUi: normaliseManualUi(source.manualUi),
    extensions: normaliseExtensions(source.extensions),
    calendarEvents: normaliseEvents(source.calendarEvents),
    wallpaperDim: num(source, "wallpaperDim", 0, 80),
    wallpaperAnimated: bool(source, "wallpaperAnimated"),
    animations: bool(source, "animations"),
    reducedMotion: bool(source, "reducedMotion"),

    panelPosition: choice(source, "panelPosition", [
      "top",
      "bottom",
      "left",
      "right",
    ] as const),
    panelHeight: num(source, "panelHeight", 36, 96),
    panelSideWidth: Math.round(num(source, "panelSideWidth", 48, 320)),
    panelOpacity: num(source, "panelOpacity", 0, 1),
    panelBlur: num(source, "panelBlur", 0, 80),
    panelRadius: num(source, "panelRadius", 0, 40),
    panelLiquidGlass: bool(source, "panelLiquidGlass"),
    panelSaturation: num(source, "panelSaturation", 1, 2),
    panelBorder: bool(source, "panelBorder"),
    panelShadowStrength: num(source, "panelShadowStrength", 0, 100),
    panelShadow: bool(source, "panelShadow"),
    panelShowBrand: bool(source, "panelShowBrand"),
    panelShowWorkspaces: bool(source, "panelShowWorkspaces"),
    panelShowActiveTitle: bool(source, "panelShowActiveTitle"),
    panelShowMacMenus: bool(source, "panelShowMacMenus"),
    panelShowClock: bool(source, "panelShowClock"),
    panelShowTray: bool(source, "panelShowTray"),
    panelShowNetwork: bool(source, "panelShowNetwork"),
    panelShowVolume: bool(source, "panelShowVolume"),
    panelShowBattery: bool(source, "panelShowBattery"),
    inputFocusRing: bool(source, "inputFocusRing"),
    showLayoutIndicator: bool(source, "showLayoutIndicator"),
    controlCenterHidden: Array.isArray(source.controlCenterHidden)
      ? source.controlCenterHidden
          .filter((value): value is string => typeof value === "string")
          .slice(0, 32)
      : [...DEFAULT_SETTINGS.controlCenterHidden],
    panelShowNotifications: bool(source, "panelShowNotifications"),
    panelShowOverview: bool(source, "panelShowOverview"),
    panelShowControl: bool(source, "panelShowControl"),
    panelShowPower: bool(source, "panelShowPower"),
    panelClockCentered: bool(source, "panelClockCentered"),
    panelAutoHide: bool(source, "panelAutoHide"),
    panelSmartHide: bool(source, "panelSmartHide"),
    win11MenuLeft: bool(source, "win11MenuLeft"),
    panelHoverPopovers: bool(source, "panelHoverPopovers"),
    panelPopoverMerge: bool(source, "panelPopoverMerge"),
    popoverCustom: bool(source, "popoverCustom"),
    popoverPlacement: choice(source, "popoverPlacement", [
      "anchored",
      "center",
      "top-left",
      "top-center",
      "top-right",
      "bottom-left",
      "bottom-center",
      "bottom-right",
    ] as const),
    popoverOffsetX: num(source, "popoverOffsetX", -200, 200),
    popoverOffsetY: num(source, "popoverOffsetY", -200, 200),
    popoverMaxWidth: num(source, "popoverMaxWidth", 240, 900),
    popoverMaxHeight: num(source, "popoverMaxHeight", 240, 900),
    popoverRadius: num(source, "popoverRadius", 0, 40),
    popoverOpacity: num(source, "popoverOpacity", 20, 100),
    popoverBlur: num(source, "popoverBlur", 0, 64),
    popoverSaturation: num(source, "popoverSaturation", 1, 2),
    popoverTint: asAccent(source.popoverTint, DEFAULT_SETTINGS.popoverTint),
    popoverBorderWidth: num(source, "popoverBorderWidth", 0, 4),
    popoverBorderColor: asAccent(source.popoverBorderColor, DEFAULT_SETTINGS.popoverBorderColor),
    popoverShadow: num(source, "popoverShadow", 0, 100),
    popoverGap: num(source, "popoverGap", 0, 80),
    popoverAnimation: bool(source, "popoverAnimation"),
    popoverAnimationDuration: num(source, "popoverAnimationDuration", 60, 400),

    desktopAllowModify: bool(source, "desktopAllowModify"),
    dockEqualizer: bool(source, "dockEqualizer"),
    dockEqualizerBars: Math.round(num(source, "dockEqualizerBars", 8, 64)),
    dockEqualizerHeight: Math.round(num(source, "dockEqualizerHeight", 4, 32)),
    dockEqualizerOpacity: num(source, "dockEqualizerOpacity", 0.1, 1),
    desktopIconSize: num(source, "desktopIconSize", 40, 96),
    desktopSort: choice(source, "desktopSort", ["name", "size", "type", "date", "none"] as const),
    customNavCollapsed: bool(source, "customNavCollapsed"),
    settingsNavCollapsed: bool(source, "settingsNavCollapsed"),

    dock: choice(source, "dock", ["bottom", "left", "off"] as const),
    dockScope: choice(source, "dockScope", ["primary", "active", "all"] as const),
    dockSize: num(source, "dockSize", 36, 96),
    dockOffset: num(source, "dockOffset", 0, 160),
    dockOpacity: num(source, "dockOpacity", 0.1, 1),
    dockRadius: num(source, "dockRadius", 0, 40),
    dockAutoHide: bool(source, "dockAutoHide"),
    dockSmartHide: bool(source, "dockSmartHide"),
    dockMagnify: bool(source, "dockMagnify"),
    dockShowRunning: bool(source, "dockShowRunning"),
    dockShowLauncher: bool(source, "dockShowLauncher"),
    dockSeparator: bool(source, "dockSeparator"),

    gaps: num(source, "gaps", 0, 64),
    windowRadius: num(source, "windowRadius", 0, 32),
    windowOpacity: num(source, "windowOpacity", 0.5, 1),
    windowBlur: num(source, "windowBlur", 0, 50),
    windowBorderWidth: num(source, "windowBorderWidth", 0, 4),
    inactiveDim: num(source, "inactiveDim", 0, 70),
    inactiveBlur: num(source, "inactiveBlur", 0, 8),
    inactiveDesaturate: num(source, "inactiveDesaturate", 0, 100),
    windowShadow: bool(source, "windowShadow"),
    windowsOverBars: bool(source, "windowsOverBars"),
    titlebarHeight: num(source, "titlebarHeight", 28, 56),
    titlebarStyle: choice(source, "titlebarStyle", ["glass", "solid", "minimal"] as const),
    windowButtons: choice(source, "windowButtons", ["all", "close", "none"] as const),
    windowButtonSide: choice(source, "windowButtonSide", ["left", "right"] as const),
    macosWindowButtonSide: choice(source, "macosWindowButtonSide", ["left", "right"] as const),
    macosStandardWindowButtons: bool(source, "macosStandardWindowButtons"),
    windowEffect: choice(source, "windowEffect", [
      "fade",
      "scale",
      "slide",
      "blur",
      "particles",
      "assemble",
      "rise",
      "unfold",
      "glide",
      "bloom",
      "none",
      "custom",
    ] as const),
    windowCloseEffect: choice(source, "windowCloseEffect", [
      "fade",
      "scale",
      "slide",
      "blur",
      "particles",
      "sand",
      "implode",
      "drop",
      "dissolve",
      "swoosh",
      "rise",
      "unfold",
      "glide",
      "bloom",
      "assemble",
      "none",
      "custom",
    ] as const),
    windowMinimizeEffect: choice(source, "windowMinimizeEffect", [
      "genie",
      "scale",
      "fade",
      "slide",
      "fold",
      "whirl",
      "suck",
      "foldup",
      "bounce",
      "shrink",
      "none",
      "custom",
    ] as const),
    windowRestoreEffect: choice(source, "windowRestoreEffect", [
      "zoom",
      "fade",
      "slide",
      "elastic",
      "flip",
      "spring",
      "rise",
      "unfold",
      "wave",
      "glide",
      "none",
      "custom",
    ] as const),
    windowDragEffect: choice(source, "windowDragEffect", [
      "tilt",
      "lag",
      "float",
      "glow",
      "ripple",
      "wave",
      "jelly",
      "pulse",
      "swing",
      "wobble",
      "none",
      "custom",
    ] as const),
    windowAnimationDuration: Math.round(num(source, "windowAnimationDuration", 80, 1200)),
    windowAnimationEasing: choice(source, "windowAnimationEasing", [
      "smooth",
      "snappy",
      "bounce",
      "linear",
    ] as const),
    shaderEffects: bool(source, "shaderEffects"),
    shaderOpenEffect: shaderChoice(source, "shaderOpenEffect", "dissolve"),
    shaderCloseEffect: shaderChoice(source, "shaderCloseEffect", "smoke"),
    shaderIntensity: Math.round(num(source, "shaderIntensity", 0, 100)),
    shaderFrost: bool(source, "shaderFrost"),
    shaderFrostEffect: shaderChoice(source, "shaderFrostEffect", "frost"),
    shaderLiquidGlass: bool(source, "shaderLiquidGlass"),
    shaderOverviewDepth: bool(source, "shaderOverviewDepth"),
    shaderOverviewEffect: shaderChoice(source, "shaderOverviewEffect", "depth-of-field"),
    shaderThemeWipe: bool(source, "shaderThemeWipe"),
    shaderThemeEffect: shaderChoice(source, "shaderThemeEffect", "theme-wipe"),
    shaderWorkspaceEffect: shaderChoice(source, "shaderWorkspaceEffect", "none"),
    customWindowCss:
      typeof source.customWindowCss === "string"
        ? source.customWindowCss.slice(0, 50_000)
        : "",
    customWindowJs:
      typeof source.customWindowJs === "string"
        ? source.customWindowJs.slice(0, 50_000)
        : "",
    customWindowJsEnabled: bool(source, "customWindowJsEnabled"),
    cursorEffect: choice(source, "cursorEffect", [
      "none",
      "glow",
      "trail",
      "particles",
      "comet",
      "sparkle",
      "custom",
    ] as const),
    cursorEffectColor: asAccent(source.cursorEffectColor, DEFAULT_SETTINGS.cursorEffectColor),
    cursorEffectSize: Math.round(num(source, "cursorEffectSize", 2, 24)),
    cursorEffectDensity: Math.round(num(source, "cursorEffectDensity", 1, 10)),
    customCursorCss:
      typeof source.customCursorCss === "string"
        ? source.customCursorCss.slice(0, 30_000)
        : "",
    soundEnabled: bool(source, "soundEnabled"),
    soundVolume: Math.round(num(source, "soundVolume", 0, 100)),
    soundEvents: normaliseSoundEvents(source.soundEvents),
    soundCustom: normaliseSoundCustom(source.soundCustom),
    snapEnabled: bool(source, "snapEnabled"),
    snapThreshold: num(source, "snapThreshold", 4, 48),
    focusFollowsMouse: bool(source, "focusFollowsMouse"),
    doubleClickMaximize: bool(source, "doubleClickMaximize"),
    activeBorder: num(source, "activeBorder", 0, 4),

    workspaces: Math.round(num(source, "workspaces", 1, 9)),
    workspaceButtonMode: choice(source, "workspaceButtonMode", ["overview", "numbers"] as const),
    overviewStyle: choice(source, "overviewStyle", ["grid", "stack"] as const),
    overviewColumns: Math.round(num(source, "overviewColumns", 1, 5)),

    tilingMode: bool(source, "tilingMode"),
    tilingLayout: choice(source, "tilingLayout", ["dwindle", "master", "columns", "grid", "scroll"] as const),
    tilingRatio: num(source, "tilingRatio", 0.3, 0.8),
    tilingScrollWidth: num(source, "tilingScrollWidth", 0.25, 0.8),
    appRules: normaliseRules(source.appRules),

    shortcuts: normaliseShortcuts(source.shortcuts),
    customCss:
      typeof source.customCss === "string" ? source.customCss.slice(0, 100_000) : "",
    customHtml:
      typeof source.customHtml === "string" ? source.customHtml.slice(0, 100_000) : "",
    customJs:
      typeof source.customJs === "string" ? source.customJs.slice(0, 100_000) : "",

    launcherStyle: choice(source, "launcherStyle", ["full", "compact"] as const),
    launcherLayout: choice(source, "launcherLayout", [
      "modern",
      "classic",
      "grid",
      "sidebar",
      "spotlight",
    ] as const),
    launcherFolders: normaliseLauncherFolders(source.launcherFolders),
    launcherWidth: num(source, "launcherWidth", 560, 1400),
    launcherColumns: Math.round(num(source, "launcherColumns", 2, 8)),
    launcherIconSize: num(source, "launcherIconSize", 32, 72),
    launcherOpacity: num(source, "launcherOpacity", 0.3, 1),
    launcherBlur: num(source, "launcherBlur", 0, 60),
    launcherShowComments: bool(source, "launcherShowComments"),
    launcherShowPinned: bool(source, "launcherShowPinned"),
    launcherShowRecent: bool(source, "launcherShowRecent"),
    launcherShowSystemApps: bool(source, "launcherShowSystemApps"),

    notificationEnabled: bool(source, "notificationEnabled"),
    notificationTimeout: num(source, "notificationTimeout", 2, 30),
    notificationPosition: choice(
      source,
      "notificationPosition",
      ["top-right", "top-left", "bottom-right", "bottom-left"] as const,
    ),
    notificationMax: Math.round(num(source, "notificationMax", 1, 8)),
    notificationShowBody: bool(source, "notificationShowBody"),
    notificationDoNotDisturb: bool(source, "notificationDoNotDisturb"),

    osdEnabled: bool(source, "osdEnabled"),
    osdPosition: choice(source, "osdPosition", ["center", "bottom", "top"] as const),
    osdTimeout: num(source, "osdTimeout", 600, 6000),
    osdStyle: choice(source, "osdStyle", ["bar", "ring"] as const),

    clockSeconds: bool(source, "clockSeconds"),
    clockFormat: choice(source, "clockFormat", ["24h", "12h"] as const),
    weekStart: choice(source, "weekStart", ["monday", "sunday"] as const),

    lockBlur: num(source, "lockBlur", 0, 60),
    lockDim: num(source, "lockDim", 0, 80),
    lockShowClock: bool(source, "lockShowClock"),
    lockShowDate: bool(source, "lockShowDate"),
    lockShowUser: bool(source, "lockShowUser"),
    lockShowAvatar: bool(source, "lockShowAvatar"),
    lockClockSeconds: bool(source, "lockClockSeconds"),
    lockShowWidgets: bool(source, "lockShowWidgets"),
    lockShowActions: bool(source, "lockShowActions"),
    lockShowNotifications: bool(source, "lockShowNotifications"),
    lockLayout: choice(source, "lockLayout", ["center", "split"] as const),
    lockBackground: choice(source, "lockBackground", ["wallpaper", "dark", "accent"] as const),
    lockDesign: normaliseLockDesign(source.lockDesign),
    lockThemeId:
      typeof source.lockThemeId === "string" ? source.lockThemeId.trim().slice(0, 120) : "",
    lockWidgets: Array.isArray(source.lockWidgets)
      ? source.lockWidgets
          .filter((value): value is string => typeof value === "string")
          .filter((value) =>
            ["clock", "date", "calendar", "notes", "quickNote", "system", "media", "battery", "network"].includes(value),
          )
          .slice(0, 12)
      : [...DEFAULT_SETTINGS.lockWidgets],
    lockTitle:
      typeof source.lockTitle === "string" && source.lockTitle.trim() !== ""
        ? source.lockTitle.slice(0, 40)
        : DEFAULT_SETTINGS.lockTitle,
    speechGlobal: bool(source, "speechGlobal"),
    companionEnabled: bool(source, "companionEnabled"),
    companionAi: bool(source, "companionAi"),
    companionAgent: bool(source, "companionAgent"),
    companionPopups: bool(source, "companionPopups"),
    companionSpecies:
      typeof source.companionSpecies === "string" && source.companionSpecies.trim() !== ""
        ? source.companionSpecies.trim().slice(0, 32)
        : DEFAULT_SETTINGS.companionSpecies,
    companionCount: asNumber(
      source.companionCount,
      DEFAULT_SETTINGS.companionCount,
      1,
      16,
    ),
    companionMacros: normaliseCompanionMacros(source.companionMacros),
  };
};

export class SettingsStore {
  private values: Settings;
  private listeners = new Set<(settings: Settings) => void>();

  constructor() {
    this.values = this.load();
    // Persist normalised defaults (including companion macros) so the
    // same-origin companion frames can read them before the first change.
    this.save();
  }

  get(): Settings {
    return this.values;
  }

  set(patch: Partial<Settings>): void {
    const manual = new Set(this.values.manualUi);
    if (patch.manualUi === undefined) {
      for (const key of Object.keys(patch)) {
        if ((MANUAL_UI_KEYS as readonly string[]).includes(key)) manual.add(key);
      }
    }
    this.values = {
      ...this.values,
      ...patch,
      manualUi: patch.manualUi ?? [...manual],
    };
    this.save();
    for (const listener of this.listeners) listener(this.values);
  }

  subscribe(listener: (settings: Settings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The config's `shell_options` win over the stored values. */
  applyConfig(raw: unknown): void {
    const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const before = this.values;
    this.values = normaliseSettings({ ...this.values, ...source });
    if (JSON.stringify(before) !== JSON.stringify(this.values)) {
      this.save();
      for (const listener of this.listeners) listener(this.values);
    }
  }

  private load(): Settings {
    try {
      const text =
        localStorage.getItem(SETTINGS_KEY) ?? localStorage.getItem(LEGACY_SETTINGS_KEY);
      return normaliseSettings(text === null ? {} : JSON.parse(text));
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  exportJson(): string {
    return JSON.stringify(this.values, null, 2);
  }

  importJson(text: string): boolean {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const next: Record<string, unknown> = { ...parsed };
      // Older backups predate the live constructor fields. Restoring one must
      // return the native shell instead of preserving the currently applied
      // layout through the merge.
      if (!("constructorLayoutEnabled" in next)) next.constructorLayoutEnabled = false;
      if (!("constructorLayoutJson" in next)) next.constructorLayoutJson = "";
      if (!("constructorLayouts" in next)) next.constructorLayouts = {};
      this.values = normaliseSettings({ ...this.values, ...next });
      this.save();
      for (const listener of this.listeners) listener(this.values);
      return true;
    } catch {
      return false;
    }
  }

  private save(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.values));
    } catch {
      // A read-only or full profile still gets a working desktop.
    }
  }
}

/* ------------------------------------------------------------------ */
/* Domicile API, narrowed to what this shell calls.                    */
/* ------------------------------------------------------------------ */

export type Box = { x: number; y: number; width: number; height: number };

export type ResultLike<T> = {
  isOk?: () => boolean;
  isSome?: () => boolean;
  unwrap?: () => T;
  unwrapOr?: (fallback: T) => T;
  map?: (fn: (value: T) => T) => ResultLike<T>;
};

export const resultOr = <T>(result: unknown, fallback: T): T => {
  const value = result as ResultLike<T> | null | undefined;
  try {
    if (value?.unwrapOr !== undefined) return value.unwrapOr(fallback);
    if (value?.isOk?.() === true && value.unwrap !== undefined) return value.unwrap();
  } catch {
    return fallback;
  }
  return fallback;
};

export type DirEntry = { name: string; fileType: number };
export type Ran = { code?: number; signal?: string; stderr: string; stdout: string };

export type ClientWindowLike = {
  appId: string;
  desktopId?: string;
  title: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
  parent?: string;
  transientFor?: string;
  dialog?: boolean;
  clientFrame?: boolean;
  urgent?: boolean;
  /** CSS cursor keyword the client asked for over its window. */
  cursor?: string;
  /** A client-drawn cursor as a CSS cursor value, or null for a named cursor. */
  cursorImage?: string | null;
  /** The agent seat holding this window, `agent-<session>`. */
  heldBy?: string;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
};

export type BrowserWindowLike = {
  id: string;
  title: string;
  url: string;
  /** False for a background tab (chrome.tabs.create({active:false})). */
  active?: boolean;
  loading?: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  profile?: string | null;
  isPrivate?: boolean;
  isApp?: boolean;
  appId?: string;
  favicon?: string;
};

export type BrowserProfileLike = {
  id: string;
  name: string;
  color: string;
  isPrivate: boolean;
  isDefault: boolean;
  isDefaultPrivate: boolean;
  pinnedSites?: readonly string[];
  configSites?: readonly string[];
};

export type AgentSeatLike = {
  id: string;
  name: string;
  pointer?: { x: number; y: number };
  focused?: string;
  holds: readonly string[];
  taken: readonly string[];
};

export type ExtensionActionLike = {
  id: string;
  name: string;
  title: string;
  icon: string;
  badgeText: string;
  badgeColor: string;
  enabled: boolean;
  popup?: string;
  profile: string;
};

export type InstalledExtensionLike = {
  id: string;
  name: string;
  icon: string;
  enabled: boolean;
  fromConfig: boolean;
  optionsUrl?: string;
  siteAccess?: "all_sites" | "on_click" | "specific_sites";
  sites: readonly string[];
  fileAccess?: boolean;
  userScripts?: boolean;
};

export type DisplayLike = {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale?: number;
  modeWidth?: number;
  modeHeight?: number;
  refreshMhz?: number;
  adaptiveSync?: "unsupported" | "off" | "on";
  hdr?: "unsupported" | "off" | "on";
  peakLuminance?: number;
  sdrWhite?: number;
};

export type NotificationLike = {
  id: number;
  appName: string;
  summary: string;
  body: string;
  icon?: string;
  /** SDK 3.0 sends low/normal/critical; older hosts sent 0/1/2. */
  urgency: number | "low" | "normal" | "critical";
  time: number;
  timeoutMs?: number;
  actions: readonly { key: string; label: string }[];
  clickable?: boolean;
};

export type TrayItemLike = {
  id: string;
  title: string;
  icon?: string;
  menu?: string;
  itemIsMenu?: boolean;
  bus: string;
};

export type PortalRequestLike = {
  id: number;
  appId: string;
  parentAppId?: string;
  kind: number;
  body?: Record<string, unknown>;
  wireKind?: string;
};

export type PortalAnswerLike = Record<string, unknown>;

export type ShortcutLike = {
  chord: string;
  keycode: number;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
};

/** A browser download as the Domicile engine reports it. */
export type DownloadLike = {
  id: string;
  page: string;
  path: string;
  receivedBytes: number;
  /** 0 = in progress, 1 = complete, 2 = failed; older engines may send the string. */
  state: number | "in-progress" | "complete" | "failed";
  totalBytes: number;
  window?: string;
};

export type DownloadsLike = {
  readonly list?: readonly DownloadLike[];
  cancel: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  on: (type: "change", listener: () => void) => () => void;
};

export type DomicileLike = {
  windows: {
    list?: readonly ClientWindowLike[];
    focused?: string;
    focus: (appId: string) => void;
    focusShell: () => void;
    close: (appId: string) => void;
    setBounds: (appId: string, box: Box) => void;
    setStates?: (appId: string, states: readonly number[]) => Promise<unknown>;
    on: (type: "change" | "focuschange" | "focusrequest", listener: (arg?: never) => void) => () => void;
  };
  browser: {
    windows?: readonly BrowserWindowLike[];
    profiles?: readonly BrowserProfileLike[];
    profileFor?: (url: string) => Promise<string>;
    siteFor?: (url: string) => Promise<string | undefined>;
    pin?: (site: string, profile: string) => Promise<void>;
    setExtensionEnabled?: (
      profile: string,
      id: string,
      enabled: boolean,
    ) => Promise<void>;
    reopen?: (id: string, profile: string) => void;
    open: (url: string, options?: { profile?: string; partition?: string }) => void;
    openPrivate?: (url: string) => void;
    openApp?: (url: string, options?: { id?: string; reuse?: number; profile?: string }) => void;
    close: (id: string) => void;
    on: (type: "change" | "profilesChange", listener: () => void) => () => void;
  };
  /** Present on Domicile 1.4+; the browser degrades if an older host omits it. */
  downloads?: DownloadsLike;
  displays: {
    list?: readonly DisplayLike[];
    setColorTemperature?: (kelvin: number, display?: string) => Promise<unknown>;
    on: (type: "change", listener: () => void) => () => void;
  };
  keyboard: {
    /**
     * Domicile 1.5+ accepts grab options. `whileInhibited` keeps shell
     * shortcuts alive in fullscreen apps/VMs that inhibit keys; older hosts
     * ignore the second argument and the DOM fallback covers them.
     */
    grab: (
      chord: string,
      options?: { whileInhibited?: boolean; longestTap?: number },
    ) => void | boolean | Promise<unknown>;
    ungrab: (chord: string) => void;
    on: (type: "shortcut", listener: (shortcut: ShortcutLike) => void) => () => void;
  };
  session: {
    locked?: boolean;
    idle?: boolean;
    lock: () => void;
    unlock: (passphrase: string) => void;
    on: (type: "lockchange" | "idlechange", listener: () => void) => () => void;
  };
  theme: {
    current?: ThemeName;
    set: (theme: ThemeName) => void;
    on: (type: "change", listener: () => void) => () => void;
  };
  appearance: {
    accentColor?: string;
    reducedMotion?: boolean;
    highContrast?: boolean;
    on: (type: "change", listener: () => void) => () => void;
  };
  notifications: {
    list?: readonly NotificationLike[];
    dismiss: (ids: readonly number[]) => void;
    invoke: (id: number, action: string) => void;
    reply: (id: number, text: string) => void;
    on: (type: "change", listener: () => void) => () => void;
  };
  tray: {
    items?: readonly TrayItemLike[];
    activate: (id: string, action: unknown) => void;
    on: (type: "change", listener: () => void) => () => void;
  };
  portals: {
    requests?: readonly PortalRequestLike[];
    answer: (id: number, answer: PortalAnswerLike) => void;
    on: (type: "change", listener: () => void) => () => void;
  };
  capture?: {
    preview: (window: { id: string; kind: 0 | 1 }) => Promise<unknown>;
  };
  clipboard: {
    entries?: readonly { id: number; image: boolean; preview: string; thumbnail?: string }[];
    copy: (id: number) => void;
    on: (type: "change", listener: () => void) => () => void;
  };
  shell: {
    options?: Readonly<Record<string, unknown>>;
    commands?: () => Promise<unknown>;
    on: (type: "optionschange", listener: () => void) => () => void;
  };
  /** Domicile 1.4 shader effects; absent on an older engine. */
  effects?: {
    register: (name: string, effect: unknown) => Promise<unknown>;
  };
  /** Chrome extensions in the desk's browser windows; absent when none. */
  extensions?: {
    list?: readonly ExtensionActionLike[];
    installed?: readonly InstalledExtensionLike[];
    activate: (id: string) => void;
    setProfile: (profile: string) => void;
    uninstall: (id: string) => Promise<void>;
    on: (type: "change" | "installed" | "popup", listener: (arg?: never) => void) => () => void;
  };
  /** Agents driving their own seats beside the user; absent on an older engine. */
  seats?: {
    list?: readonly AgentSeatLike[];
    takeOver: (appId: string) => void;
    giveBack: (appId: string) => void;
    on: (type: "change", listener: () => void) => () => void;
  };
  processes: {
    launch: (argv: readonly string[]) => void;
    run: (
      argv: readonly string[],
      options?: { cwd?: string; env?: Record<string, string> },
    ) => Promise<unknown>;
    spawn?: (argv: readonly string[], options?: object) => Promise<unknown>;
  };
  /** Session-bus signals; IPlay uses this for external .exe launches. */
  dbus?: {
    match: (match: {
      bus: number;
      sender?: string;
      path?: string;
      interface?: string;
      member?: string;
    }) => {
      items: ReadableStream<{
        kind: number;
        item?: { signature: string; body: unknown[] };
      }>;
      stop: () => void;
    };
  };
  files: {
    readText: (path: string) => Promise<unknown>;
    readDir: (path: string) => Promise<unknown>;
    stat: (path: string) => Promise<unknown>;
    read: (path: string) => Promise<unknown>;
    write: (path: string, data: string | Uint8Array, options?: object) => Promise<unknown>;
    createDir?: (path: string) => Promise<unknown>;
    search?: (query: string) => Promise<unknown>;
  };
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const pad2 = (value: number): string => String(value).padStart(2, "0");

export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });

export const raf = (fn: () => void): number => requestAnimationFrame(() => fn());

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const isUrl = (value: string): boolean => {
  const text = value.trim();
  return /^https?:\/\/\S+$/i.test(text) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text);
};

export const asUrl = (value: string): string =>
  /^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`;

export const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

/** A deterministic hue for an application without an icon. */
export const hueOf = (text: string): number => {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash % 360;
};

export const ICON_THEME_CONTEXTS = ["apps", "actions", "status", "places", "devices"] as const;

export const formatTime = (
  date: Date,
  seconds: boolean,
  lang: Lang,
  twelveHour = false,
  timeZone?: string,
): string => {
  try {
    return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: seconds ? "2-digit" : undefined,
      hour12: twelveHour,
      timeZone,
    }).format(date);
  } catch {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
};

export const formatDate = (date: Date, lang: Lang): string => {
  try {
    return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(date);
  } catch {
    return date.toDateString();
  }
};
