import { Result } from "@cprussin/option-result";
import { KeymapChoice } from "@domicile-desktop/sdk/keymap-choice";
import { canonicalChord, cyrillicChordAlias, isLayoutShortcut, keymapsFromEvent, normalizeChord, physicalKeyFromCode } from "./keyboard-chords";
import { WindowAnimator } from "./animations";
import { ShaderEffects } from "./shader-effects";
import { ShellSounds } from "./sounds";
import { AgentSeatsOverlay } from "./agent-seats";
import { ShellBackups } from "./backups";
import { AppCatalog, isSearchOnlyApp, keyOf, pinnedApps, sameApp, type AppRecord } from "./apps";
import {
  DEFAULT_SETTINGS,
  asUrl,
  clamp,
  effectivePanelPosition,
  formatDate,
  formatTime,
  isUrl,
  normaliseSettings,
  resultOr,
  type AppRule,
  type Box,
  type DisplayLike,
  type DomicileLike,
  type Lang,
  type LauncherFolder,
  type LauncherLayout,
  type NotificationLike,
  type Settings,
  type ShellDesignId,
  type ShellEdge,
  type ThemeName,
  type TitlebarButton,
  SettingsStore,
} from "./core";
import { h, icon, replace } from "./dom";
import { CustomizationCenter } from "./customization";
import { applyInspectorStyles, setInspectorScope } from "./inspector";
import { applyShellDesign, designThemeMode, MANUAL_SHELL_DESIGNS, SHELL_DESIGNS_META } from "./design-packs";
import {
  CompanionDesktopLayer,
  companionApiOrigin,
  companionFallbackOrigin,
  type CompanionPet,
} from "./companion-desktop";
import { companionPostTargetOrigin, isAllowedCompanionOrigin } from "./companion-protocol";
import { monitorPathsForUid, resolveMonitorUid, type MonitorPaths } from "./monitor-paths";
import { DesktopIcons, type DesktopMenuItem } from "./desktop-icons";
import { DictationOverlay, SpeechController } from "./dictation";
import { LockScreen, type LockScreenConfig, type LockSnapshot, type LockWidgetId } from "./lock-screen";
import { MediaPlayerService, type MediaState } from "./media-player";
import { MiniPlayer, DockEqualizer, type MiniPlayerTrack, type MiniPlayerTrackInfo } from "./mini-player";
import { MiniVideoPlayer } from "./mini-video";
import { wallpaperPalette, type WallpaperPalette } from "./wallpaper-theme";
import { FilePickerDialog, WallpaperFilePicker, WallpaperQuickPicker, urlForPath } from "./wallpaper-picker";
import { FilesApp } from "./files-app";
import { AiApp } from "./ai-app";
import { BrowserApp } from "./browser-app";
import { HermesClient } from "./hermes-client";
import { MiniAgent } from "./mini-agent";
import { NotesApp } from "./notes-app";
import { NotepadApp, type PickFileRequest, type PickFileResult } from "./notepad-app";
import { NotesClient } from "./notes-client";
import { QuickNotesPalette } from "./quick-notes";
import { TorrentApp } from "./torrent-app";
import { StoreApp } from "./store-app";
import { SnapshotsApp } from "./snapshots-app";
import { VaultApp } from "./vault-app";
import { WebAppsApp } from "./webapps-app";
import { ToolsApp, type ToolsTab } from "./tools-app";
import { TranslatorApp } from "./translator-app";
import { CalculatorApp } from "./calculator-app";
import { frameHasContent, looksLikeErrorDocument, probeFrameSource } from "./iframe-health";
import { iplay2FlagOverride, iplay2Url, isWindowsLaunchFile } from "./iplay2";
import { dataUrlBytes, planPigmentSave, unwrapFileResult } from "./pigment-file";
import { isMetaRelease } from "./overview-chord";
import { StopwatchApp } from "./stopwatch-app";
import { TimerApp } from "./timer-app";
import { SecurityApp } from "./security-app";
import { OptimizerApp } from "./optimizer-app";
import { ServiceApp } from "./service-app";
import { ShellInspector } from "./inspector";
import {
  ConstructorLiveLayout,
  type ConstructorLiveApp,
  type ConstructorLiveBridge,
  type ConstructorLiveDisplay,
  type ConstructorLiveSnapshot,
} from "./constructor-live";
import {
  CONSTRUCTOR_LAYOUTS_FILE,
  effectiveConstructorLayouts,
  resolveDisplayLayouts,
} from "./constructor-layouts";
import { nodeCount, sanitiseDoc, walkNodes, type ScDoc, type ScNode } from "./shell-constructor-model";
import { PortProtonApp } from "./portproton-app";
import "./mini-apps.css";
import "./portproton-app.css";
import "./iplay.css";
import "./icon-packs.css";
import "./launcher-classic.css";
import { I18n } from "./i18n";
import { ModalHost } from "./modal";
import { PortalDialogHost } from "./portal-dialog";
import { PerformanceAdvisor } from "./performance-advisor";
import { SystemSettings } from "./system-settings";
import { MinimalRing } from "./minimal-ring";
import { ShortcutSheet } from "./shortcut-sheet";
import { ShellApi, SHELL_API_BASE_URL } from "./shell-api";
import { nmcliFields, parseWifiList, wifiIsConnected, wifiNeedsPassword } from "./network";
import { releaseFor } from "./listener-registry";
import { TaskManagerApp } from "./tasks-app";
import { WidgetManager } from "./widgets";
import { WindowManager, type ManagedWindow, type WorkAreaChrome, type WorkspaceShaderTransition } from "./wm";
import {
  BatteryHistory,
  batteryChartSvg,
  batteryGauge,
  formatDuration,
  readBatteryDetails,
  type BatteryDetails,
  type BatteryRange,
} from "./battery-panel";

const DANGEROUS_HTML_TAGS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "form",
  "meta",
  "base",
  "link",
  "style",
  "svg",
  "math",
  "template",
]);

const sanitizeUserHtml = (value: string): string => {
  if (value.trim() === "") return "";
  const template = document.createElement("template");
  template.innerHTML = value;
  for (const element of [...template.content.querySelectorAll("*")]) {
    const tag = element.tagName.toLowerCase();
    if (DANGEROUS_HTML_TAGS.has(tag)) {
      element.remove();
      continue;
    }
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const raw = attribute.value.trim();
      if (name.startsWith("on") || name === "srcdoc" || name === "formaction") {
        element.removeAttribute(attribute.name);
        continue;
      }
      if (name === "href" || name === "src" || name === "xlink:href") {
        const compact = raw.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
        if (
          compact.startsWith("javascript:") ||
          compact.startsWith("vbscript:") ||
          compact.startsWith("data:text/html") ||
          compact.startsWith("data:image/svg")
        ) {
          element.removeAttribute(attribute.name);
        }
      }
    }
  }
  return template.innerHTML;
};

type ViewTransitionLike = {
  readonly finished: Promise<void>;
  readonly ready: Promise<void>;
  readonly updateCallbackDone: Promise<void>;
  skipTransition: () => void;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => ViewTransitionLike;
};

type KeymapsValue = {
  active: string;
  keymaps: readonly { name: string; description?: string }[];
};

const recordOf = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const textOf = (value: unknown): string =>
  typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);

/** What `domicile list-shell-commands` prints for this shell. */
const SHELL_COMMAND_HELP = [
  { usage: "set <json>", description: "Patch the shell's settings from JSON." },
  { usage: "theme dark|light", description: "Switch the shell and the desktop theme." },
  { usage: "accent <#rrggbb>", description: "Set the accent colour." },
  { usage: "wallpaper <name>", description: "Pick one of the built-in wallpapers." },
  { usage: "tiling on|off", description: "Turn tiling on or off." },
  { usage: "layout", description: "Switch to the next keyboard layout." },
  { usage: "companion on|off", description: "Show or hide the desktop companions." },
  { usage: "open [system]", description: "Open the customization or system settings." },
  { usage: "launcher", description: "Open the application launcher." },
  { usage: "overview", description: "Toggle the workspace overview." },
  { usage: "notify <text>", description: "Show a desktop notification." },
  { usage: "screenshot", description: "Capture the desktop." },
  { usage: "screenshot-region", description: "Capture the desktop and open the crop editor." },
  { usage: "screenshot-app <full|region>", description: "Capture without the Screenshots window and reopen the editor." },
  { usage: "lock", description: "Lock the desktop." },
] as const;

type PopoverKind =
  | "none"
  | "control"
  | "notifications"
  | "calendar"
  | "settings"
  | "power"
  | "tray"
  | "network"
  | "volume"
  | "battery"
  | "clipboard";

type NotchTab = "control" | "notifications" | "media";

type LauncherItem =
  | { kind: "app"; app: AppRecord }
  | { kind: "url"; url: string }
  | { kind: "action"; id: string; label: string; hint: string; icon: string; action: () => void }
  | { kind: "window"; window: ManagedWindow }
  | { kind: "calc"; expression: string; result: string }
  | { kind: "web"; query: string };

type Status = {
  volume: number;
  muted: boolean;
  brightness: number;
  wifi: boolean;
  wifiRadio: boolean;
  network: string;
  battery?: number;
  charging: boolean;
  bluetooth: boolean;
  trayCount: number;
  clipboardCount: number;
  media?: {
    title: string;
    artist: string;
    playing: boolean;
  };
};

/**
 * Legacy GTK/WebKit app windows.  These pages are already served by the
 * Python backend at SHELL_API_BASE_URL; hosting the same URL in a Domicile
 * webview preserves the backend, Qdrant/llama.cpp and cross-app integration.
 * The old shell remains a fallback until every entry has been verified.
 */
const LEGACY_PAGE_APPS = [
  { match: "infinity-zim", name: "zim", title: "ZIM", path: "/apps/zim", width: 1240, height: 840 },
  { match: "infinity-books", name: "books", title: "Books", path: "/apps/books", width: 1240, height: 840 },
  { match: "infinity-education", name: "education", title: "Education", path: "/apps/education", width: 1440, height: 920 },
  { match: "infinity-media", name: "media", title: "Media", path: "/apps/media", width: 1400, height: 900 },
  { match: "infinity-downloads", name: "downloads", title: "Downloads", path: "/downloads", width: 1320, height: 880 },
  { match: "infinity-htmlviewer", name: "htmlviewer", title: "HTML viewer", path: "/html/viewer", width: 1280, height: 860 },
  { match: "infinity-kb", name: "kb", title: "Knowledge base", path: "/apps/kb", width: 1280, height: 840 },
  { match: "infinity-agent", name: "agent", title: "Agent", path: "/apps/agent", width: 1440, height: 920 },
  { match: "infinity-screenshots", name: "screenshots", title: "Screenshots", path: "/apps/screenshots", width: 1320, height: 880 },
  { match: "infinity-docker", name: "docker", title: "Docker", path: "/apps/docker", width: 1280, height: 840 },
  { match: "infinity-calendar", name: "calendar", title: "Calendar", path: "/apps/calendar", width: 1180, height: 820 },
  { match: "infinity-fractalis", name: "fractalis", title: "Fractalis", path: "/apps/fractalis", width: 1360, height: 900 },
] as const;

const AUDIO_EXTENSIONS = new Set([
  ".mp3", ".mp2", ".flac", ".ogg", ".opus", ".spx", ".wav", ".m4a",
  ".m4b", ".alac", ".aac", ".wma", ".ape", ".mka", ".weba", ".aiff",
  ".aif", ".amr",
]);
const VIDEO_EXTENSIONS = new Set([
  ".mp4", ".m4v", ".mkv", ".webm", ".avi", ".mov", ".mpg", ".mpeg",
  ".wmv", ".asf", ".flv", ".ts", ".m2ts", ".mts", ".vob", ".ogv",
  ".3gp", ".3g2", ".f4v",
]);
const BOOK_EXTENSIONS = new Set([
  ".epub", ".fb2", ".pdf", ".mobi", ".azw3", ".azw", ".azw1", ".azw4",
  ".prc", ".djvu", ".djv", ".cbz", ".cbr", ".cb7", ".cbc", ".cbt",
  ".doc", ".docx", ".odt", ".rtf",
]);
const TEXT_EXTENSIONS = new Set([
  ".txt", ".text", ".md", ".markdown", ".mdown", ".mkd",
]);
const IMAGE_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff",
  ".avif", ".heic", ".heif", ".jxl", ".svg",
]);
const ARCHIVE_EXTENSIONS = new Set([
  ".zip", ".7z", ".rar", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".zst", ".jar",
]);

/**
 * Application names accepted by `infinity-open --app`.  They are the
 * `Exec=infinity-open --app …` desktop entries; launchApp() has a handler for
 * every one.  Keeping the list here prevents an unknown name from falling
 * through to `processes.launch(["infinity-open", …])` and re-entering the
 * shim.
 */
const OPEN_APP_NAMES = new Set([
  "agent", "ai", "books", "browser", "calculator", "calendar",
  "decentralization", "docker", "downloads", "education", "extensions",
  "files", "fractalis", "htmlviewer", "infinityhub", "iplay", "iplay2", "kb", "media", "mini-video", "miniplayer", "monitor",
  "notepad", "notes", "optimizer", "pigment", "screenshots", "security",
  "service", "settings", "snapshots", "stopwatch", "store", "timer", "tools",
  "torrent", "translator", "vault", "webapps", "zim",
]);

/** One live constructor runtime mounted on one output. */
type ConstructorLayoutMount = {
  key: string;
  json: string;
  display: ConstructorLiveDisplay | null;
  host: HTMLElement;
  popoverHost: HTMLElement;
  launcherHost: HTMLElement;
  runtime: ConstructorLiveLayout;
};

/** The subset of the Rust monitor JSON used by the panel and media widgets. */
type MonitorPanel = {
  timestamp?: number;
  process_count?: number;
  network_ssid?: string;
  network_name?: string;
  audio?: { ok?: boolean; volume?: number; muted?: boolean };
  media?: {
    active?: boolean;
    playing?: boolean;
    title?: string;
    artist?: string;
    album?: string;
    art?: string;
    player?: string;
    position?: number;
    duration?: number;
  };
  battery?: { present?: boolean; percent?: number; charging?: boolean };
  brightness?: { present?: boolean; percent?: number };
  bluetooth?: { powered?: boolean };
};

const RECENT_APPS_KEY = "infinityos.launcher.recent.v1";
const MAX_RECENT_APPS = 8;
const MAX_PENDING_NOTIFICATIONS = 128;
/** Grace period for crossing the gap between the edge hotzone and the dock. */
const DOCK_HIDE_DELAY_MS = 420;

const PORTAL = {
  Access: 0,
  AppChooser: 1,
  FileChooser: 2,
  Inhibit: 3,
  RemoteDesktop: 4,
  InputCapture: 5,
  DynamicLauncher: 6,
  Usb: 7,
  Account: 8,
  GlobalShortcuts: 9,
  Wallpaper: 10,
  ScreenCast: 11,
  Print: 12,
  Screenshot: 13,
  PickColor: 14,
  Unknown: 15,
} as const;

const ANSWER = {
  Access: 0,
  Canceled: 18,
  Refused: 19,
  DynamicLauncher: 11,
} as const;

export class InfinityShell {
  private readonly domicile: DomicileLike;
  private readonly root: HTMLElement;
  private readonly settings = new SettingsStore();
  private readonly catalog: AppCatalog;
  private readonly i18n: I18n;
  private readonly wm: WindowManager;
  private readonly sounds: ShellSounds;
  private shaderEffectsWasEnabled = false;
  private readonly customization: CustomizationCenter;
  private readonly systemSettings: SystemSettings;
  private readonly widgets: WidgetManager;

  private readonly desktop: HTMLElement;
  private readonly wallpaperEl: HTMLElement;
  private readonly wallpaperHtmlEl: HTMLElement;
  private readonly wallpaperFrame: HTMLIFrameElement;
  private wallpaperHtmlKey = "";
  private wallpaperPausedFor = "";
  private readonly wallpaperQuick: WallpaperQuickPicker;
  private readonly backups: ShellBackups;
  private wallpaperFilePicker: WallpaperFilePicker | null = null;
  private wallpaperFolderKey = "";
  private wallpaperFolderPath = "";
  private wallpaperFolderGeneration = 0;
  private wallpaperHome = "";
  private wallpaperRetryKey = "";
  private autoWallpaperPalette: WallpaperPalette | undefined;
  private autoWallpaperKey = "";
  private autoWallpaperPending = "";
  private readonly desktopIconsLayer: HTMLElement;
  private desktopIcons: DesktopIcons | null = null;
  private readonly userHtmlLayer: HTMLElement;
  private readonly widgetLayer: HTMLElement;
  private inspectorDesignScope = "";
  private readonly extensionHtmlLayer: HTMLElement;
  private readonly extensionSandboxLayer: HTMLElement;
  private readonly panelLayer: HTMLElement;
  private readonly extraPanelLayer: HTMLElement;
  private readonly dockLayer: HTMLElement;
  private readonly extraDockLayer: HTMLElement;
  private readonly constructorLayoutLayer: HTMLElement;
  private readonly constructorPopoverLayer: HTMLElement;
  private readonly constructorLauncherLayer: HTMLElement;
  /** Live layouts currently mounted, one per connected output. */
  private readonly constructorLayoutMounts = new Map<string, ConstructorLayoutMount>();
  private constructorLayoutInvalid = false;
  private constructorLayoutKey = "";
  private constructorLayoutMapRef: Record<string, string> | null = null;
  private constructorLayoutDisplaysKey = "";
  private constructorWeather: { text: string; icon: string; at: number } | null = null;
  private constructorWeatherPromise: Promise<void> | null = null;
  /** Rendered chrome rectangles, cached per display and invalidated on render. */
  private readonly workAreaChromeCache = new Map<string, WorkAreaChrome | null>();
  private workAreaChromeGeneration = 0;
  private workAreaChromeRetryGeneration = -1;
  private workAreaChromeRaf: number | undefined;
  private readonly popoverLayer: HTMLElement;
  private readonly overlayLayer: HTMLElement;
  /** Always-on-top dialogs (modals, settings, file pickers, portals). */
  private readonly dialogLayer: HTMLElement;
  private readonly launcherLayer: HTMLElement;
  private readonly wmLayer: HTMLElement;
  private readonly minimalRingLayer: HTMLElement;
  private minimalRing: MinimalRing | undefined;
  private readonly shortcutSheet: ShortcutSheet;
  private appearanceApi: ShellApi | null = null;
  private lockApi: ShellApi | null = null;
  private legacyApi: ShellApi | null = null;
  private readonly legacyViews = new Map<string, HTMLElement>();
  private appearanceSignature = "";
  private appearanceTimer: number | undefined;
  private appearanceRetries = 0;
  private appearanceApplied = {
    cursorTheme: "",
    cursorSize: 0,
    iconTheme: "",
    fontFamily: "",
    theme: "",
    accent: "",
    reducedMotion: false,
  };
  private readonly companionDesktop: CompanionDesktopLayer;
  private readonly modal: ModalHost;
  private readonly performance: PerformanceAdvisor;
  private readonly portalDialogs: PortalDialogHost;
  private readonly toastLayer: HTMLElement;
  private readonly osdLayer: HTMLElement;

  private clockEls: { time: HTMLElement; date: HTMLElement }[] = [];
  private statusEls: { label: HTMLElement; button: HTMLElement }[] = [];
  private popover: PopoverKind = "none";
  private popoverEl: HTMLElement | null = null;
  private popoverBridgeEl: HTMLElement | null = null;
  private hoverOpenTimer: number | null = null;
  private hoverCloseTimer: number | null = null;
  private popoverHoverOpened = false;
  private calendarCursor = new Date();
  private calendarYear = false;
  private calendarView: "month" | "week" | "day" = "month";
  private calendarDeleteAt = 0;
  private theme: ThemeName = "dark";
  private shellAccent = "#7aa2ff";
  private nightLight = false;
  private recordingPid: number | null = null;
  private recordingPath = "";
  private recordingPaused = false;
  private recordingKind: "full" | "region" = "full";
  private recordingAudio = false;
  private companionMediaState: {
    playing: boolean;
    title: string;
    artist: string;
    kind: string;
  } | null = null;
  private companionThemeKey = "";
  private companionWallpaperKey = "";
  private oskOpen = false;
  private oskShift = false;
  private oskCtrl = false;
  private oskAlt = false;
  private oskEl: HTMLElement | null = null;
  private oskTargetKey: string | undefined;
  private keymaps: KeymapsValue | undefined;
  private layoutCycleAt = 0;
  private layoutPending = false;
  private status: Status = {
    volume: 50,
    muted: false,
    brightness: 60,
    wifi: false,
    wifiRadio: false,
    network: "",
    battery: undefined,
    charging: false,
    bluetooth: false,
    trayCount: 0,
    clipboardCount: 0,
  };
  private batteryDetails: BatteryDetails | undefined;
  private readonly batteryHistory = new BatteryHistory();
  private batteryRange: BatteryRange = "24h";
  private batteryExpanded = false;
  private batteryTop: { name: string; cpu: number }[] = [];
  private batteryTopAt = 0;
  private batterySessionStart: number | undefined;
  /** Last content signature shown for each backend id; ids can be reused. */
  private readonly notificationsSeen = new Map<number, string>();
  /** Content fingerprints suppress replays even if the backend renumbers ids. */
  private readonly notificationsRecent = new Map<string, number>();
  /** Events received while the desk is hidden, locked or idle are shown on return. */
  private readonly pendingNotifications = new Map<number, NotificationLike>();
  /** Timeout ids per live toast, so cap/click removal cancels them too. */
  private readonly toastTimers = new Map<HTMLElement, number[]>();
  /** Per-user monitor paths; resolved once from `id -u`. */
  private monitorPaths: MonitorPaths | null = null;
  private monitorPathsPromise: Promise<MonitorPaths> | null = null;
  /** Notifications newer than this arrived while the shell was still starting. */
  private readonly shellStartedAt = Date.now();
  private notificationsPrimed = false;
  private panelShape = "";
  private panelTaskSignature = "";
  private notchOpen = false;
  private notchTab: NotchTab = "control";
  private dockSignature = "";
  private dockPreview: HTMLElement | null = null;
  private dockPreviewToken = 0;
  private dockPreviewTimer: number | null = null;
  private dockPreviewAnchor: HTMLElement | null = null;
  private readonly dockPreviewCache = new Map<string, { at: number; url: string }>();
  private performanceMode = false;
  private workspaceOverviewOpen = false;
  /**
   * True when the window overview was last opened/cycled by Win+Tab or
   * Win+Shift+Tab.  Releasing Win then activates the highlighted window, like
   * Alt+Tab; a panel-button overview is not affected.
   */
  private overviewChordOpened = false;
  private workspaceOverviewEl: HTMLElement | null = null;
  private workspaceOverviewSelected = 1;
  private workspaceOverviewReturnKey: string | undefined;
  /** Close callbacks for every live context menu, including submenus. */
  private readonly contextMenuClosers = new Set<() => void>();
  private launcherOpen = false;
  private launcherQuery = "";
  private launcherIndex = 0;
  private launcherReturnKey: string | undefined;
  private launcherItems: LauncherItem[] = [];
  private launcherEl: HTMLElement | null = null;
  private launcherReturnFocus: HTMLElement | null = null;
  private launcherInput: HTMLInputElement | null = null;
  private launcherResults: HTMLElement | null = null;
  private launcherClassicSide: HTMLElement | null = null;
  private launcherFolderPopup: HTMLElement | null = null;
  private launcherLayoutOpen: LauncherLayout = "modern";
  private lockEl: HTMLElement | null = null;
  private osdEl: HTMLElement | null = null;
  private osdTimer: number | undefined;
  private refreshTimer: number | undefined;
  private catalogTimer: number | undefined;
  private wifiFillToken = 0;
  private clockTimer: number | undefined;
  /** Wake callbacks for polling loops; each checks whether the shell is active. */
  private readonly pollingResumers: (() => void)[] = [];
  private cleanups: (() => void)[] = [];
  private destroyed = false;
  private unlockReaderStarted = false;
  private lastFocusedTitle = "";
  private boundChords: string[] = [];
  private shortcutSignature = "";
  private shortcutRetryTimer: number | undefined;
  private shortcutRetryCount = 0;
  private autostartApplied = false;
  private lastChord = "";
  private lastChordAt = 0;
  private readonly failedChords = new Set<string>();
  private sessionEnvSignature = "";
  private extensionSandboxSignature = "";
  private extensionPythonSignature = "";
  private extensionFrames = new Map<string, HTMLIFrameElement>();
  private decentralizationFrame: HTMLIFrameElement | null = null;
  private hermesClient: HermesClient | null = null;
  private notesClient: NotesClient | null = null;
  private readonly inspector: ShellInspector;
  private portProtonApp: PortProtonApp | null = null;
  private silentIplayApp: PortProtonApp | null = null;
  private iplay2Frame: HTMLIFrameElement | null = null;
  private iplay2Opening = false;
  /** Explicit INFINITY_IPLAY2 override, or null when the variable is unset. */
  private iplay2EnvFlag: boolean | null = null;
  private iplay2EnvChecked = false;
  private iplay2EnvProbe: Promise<void> | null = null;
  private lastIplay2Setting = false;
  private miniAgent: MiniAgent | null = null;
  private quickNotesPalette: QuickNotesPalette | null = null;
  private notesApp: NotesApp | null = null;
  private notepadApp: NotepadApp | null = null;
  private notepadFilePicker: FilePickerDialog | null = null;
  private torrentApp: TorrentApp | null = null;
  private storeApp: StoreApp | null = null;
  private snapshotsApp: SnapshotsApp | null = null;
  private vaultApp: VaultApp | null = null;
  private webAppsApp: WebAppsApp | null = null;
  private toolsApp: ToolsApp | null = null;
  private translatorApp: TranslatorApp | null = null;
  private stopwatchApp: StopwatchApp | null = null;
  private calculatorApp: CalculatorApp | null = null;
  private timerApp: TimerApp | null = null;
  private pigmentFrame: HTMLIFrameElement | null = null;
  private browserApp: BrowserApp | null = null;
  private securityApp: SecurityApp | null = null;
  private optimizerApp: OptimizerApp | null = null;
  private serviceApp: ServiceApp | null = null;
  private filesApp: FilesApp | null = null;
  private readonly mediaPlayer: MediaPlayerService;
  private readonly animations: WindowAnimator;
  private readonly shaderEffects: ShaderEffects;
  private overviewDepthAnimation: Animation | null = null;
  private readonly overviewWallpaperEl: HTMLElement;
  private modalShaderObserver: MutationObserver | null = null;
  private lastThemeSignature = "";
  private themeTransitionActive = false;
  private themeWipeStyle: HTMLStyleElement | null = null;
  private suppressThemeWipe = false;
  private readonly agentSeats: AgentSeatsOverlay;
  private readonly dockEqualizer: DockEqualizer;
  private miniPlayer: MiniPlayer | null = null;
  private miniVideo: MiniVideoPlayer | null = null;
  private mediaTrack: MiniPlayerTrack | undefined;
  private mediaTimer: number | undefined;
  private readonly dictation: DictationOverlay;
  private readonly speech: SpeechController;
  private lockScreen: LockScreen | null = null;
  private lockUserName = "";
  private lockNotes: { id: string; title: string; preview: string }[] = [];
  private lockQuickNotes: { id: string; text: string }[] = [];
  private lockCpu: number | undefined;
  private lockMemory: number | undefined;
  private lockTicks = 0;

  constructor(domicile: DomicileLike, root: HTMLElement) {
    this.domicile = domicile;
    this.root = root;
    this.i18n = new I18n(this.settings.get().language);
    this.catalog = new AppCatalog(
      domicile,
      (argv) => this.runText(argv),
      () => this.iplay2Enabled(),
    );
    this.lastIplay2Setting = this.settings.get().iplay2Enabled;
    this.theme = domicile.theme.current ?? "dark";
    this.status.clipboardCount = domicile.clipboard.entries?.length ?? 0;

    root.classList.add("infinity-domicile");
    // React mounts the shell inside a display:contents host, so the class has
    // to reach <body> as well for the base font, selection policy and cursor
    // rule.  Before React this was the root element itself.
    const body = root.ownerDocument?.body;
    if (body !== undefined && body !== null && body !== root) {
      body.classList.add("infinity-domicile");
      this.cleanups.push(() => body.classList.remove("infinity-domicile"));
    }
    // Domicile draws the whole desktop in one Chromium page.  Linux Chromium
    // leaves GPU rasterization off by default (the live session also disables
    // it on NVIDIA), so backdrop-filter/filter/animation work runs on CPU and
    // can stall the same main thread that answers pointer hit-tests.  The
    // low-cost path is therefore the safe default; set
    // `localStorage.infinityos.performanceMode = "off"` to opt out for support
    // diagnostics.
    this.performanceMode = detectLowPowerShell();
    this.desktop = h("div", { class: "desktop" });
    this.sounds = new ShellSounds(this.settings.get());
    this.sounds.setErrorReporter((message) => {
      console.warn("infinity-domicile: sound", message);
    });
    this.wallpaperEl = h("div", { class: "wallpaper", attrs: { "aria-hidden": "true" } });
    this.wallpaperEl.innerHTML =
      '<div class="wallpaper-orb orb-a"></div><div class="wallpaper-orb orb-b"></div><div class="wallpaper-orb orb-c"></div><div class="wallpaper-grid"></div><div class="wallpaper-vignette"></div>';
    // A separate wallpaper surface for the overview.  Filtering a clone keeps
    // the live desktop wallpaper untouched and gives depth-of-field a layer
    // that exists only while the overview is open.
    this.overviewWallpaperEl = this.wallpaperEl.cloneNode(true) as HTMLElement;
    this.overviewWallpaperEl.classList.add("overview-wallpaper");
    this.overviewWallpaperEl.setAttribute("aria-hidden", "true");
    this.wallpaperHtmlEl = h("div", {
      class: "wallpaper-html",
      attrs: { "aria-hidden": "true" },
    });
    this.wallpaperFrame = document.createElement("iframe");
    this.wallpaperFrame.className = "wallpaper-frame";
    this.wallpaperFrame.setAttribute("sandbox", "");
    this.wallpaperFrame.setAttribute("referrerpolicy", "no-referrer");
    this.wallpaperFrame.setAttribute("loading", "eager");
    this.wallpaperFrame.setAttribute("tabindex", "-1");
    this.wallpaperFrame.setAttribute("aria-hidden", "true");
    this.wallpaperFrame.setAttribute(
      "allow",
      "camera 'none'; microphone 'none'; geolocation 'none'; autoplay 'none'",
    );
    this.wallpaperHtmlEl.append(this.wallpaperFrame);
    this.wallpaperHtmlEl.hidden = true;
    const wmHost = h("div", { class: "wm-host" });
    this.wmLayer = wmHost;
    this.desktopIconsLayer = h("div", { class: "desktop-icons-layer" });
    this.userHtmlLayer = h("div", {
      class: "user-html",
      attrs: { id: "infinity-user-html" },
    });
    this.widgetLayer = h("div", { class: "widget-layer" });
    this.extensionHtmlLayer = h("div", {
      class: "extension-html",
      attrs: { id: "infinity-extension-html" },
    });
    this.extensionSandboxLayer = h("div", { class: "extension-sandbox" });
    const chrome = h("div", { class: "chrome" });
    this.panelLayer = h("div", { class: "panel-layer" });
    this.extraPanelLayer = h("div", { class: "panel-extra-layer" });
    this.dockLayer = h("div", { class: "dock-layer" });
    this.extraDockLayer = h("div", { class: "dock-extra-layer" });
    this.constructorLayoutLayer = h("div", { class: "constructor-layout-layer" });
    this.constructorPopoverLayer = h("div", { class: "constructor-popover-layer" });
    this.constructorLauncherLayer = h("div", { class: "constructor-launcher-layer" });
    this.popoverLayer = h("div", { class: "popover-layer" });
    this.toastLayer = h("div", { class: "toast-layer" });
    this.overlayLayer = h("div", { class: "overlay-layer" });
    this.dialogLayer = h("div", {
      class: "dialog-layer",
      attrs: { "data-shell-layer": "always-on-top" },
    });
    this.overlayLayer.append(this.dialogLayer);
    this.launcherLayer = h("div", { class: "launcher-layer" });
    this.minimalRingLayer = h("div", { class: "minimal-ring-layer" });
    this.modal = new ModalHost(this.dialogLayer);
    // A modal is global, but it almost always belongs to the focused app.
    // Closing that window must cancel the pending confirm/prompt; otherwise
    // the modal stays over the desktop and its promise keeps the app alive.
    const closeModalOnWindowClosed = (event: Event): void => {
      const detail = (event as CustomEvent<{ key?: unknown }>).detail;
      if (detail === undefined || typeof detail.key !== "string") return;
      this.modal.close();
    };
    document.addEventListener("domicile-window-closed", closeModalOnWindowClosed);
    this.cleanups.push(() =>
      document.removeEventListener("domicile-window-closed", closeModalOnWindowClosed),
    );
    this.shortcutSheet = new ShortcutSheet({
      host: this.overlayLayer,
      t: (key) => this.i18n.t(key),
      shortcuts: () => this.settings.get().shortcuts,
    });
    this.portalDialogs = new PortalDialogHost(
      {
        domicile: this.domicile,
        lang: this.settings.get().language,
        appInfo: (id) => {
          const app = this.catalog.get(id);
          return app === undefined ? undefined : { name: app.name, iconUrl: app.iconUrl };
        },
        onAnswered: () => this.renderPortals(),
      },
      this.dialogLayer,
    );
    this.osdLayer = h("div", { class: "osd-layer" });
    this.mediaPlayer = new MediaPlayerService((argv) => this.runText(argv));
    this.shaderEffects = new ShaderEffects(domicile.effects);
    const onCustomShaders = (): void => {
      if (this.settings.get().shaderEffects) {
        void this.shaderEffects.reloadCustom().then(() => {
          this.applyShaderSurfaces();
          if (this.wm.overview) this.applyOverviewDepth(true);
        });
      }
    };
    window.addEventListener("infinityos-shaders-change", onCustomShaders);
    this.cleanups.push(() =>
      window.removeEventListener("infinityos-shaders-change", onCustomShaders),
    );
    this.animations = new WindowAnimator({
      host: this.desktop,
      settings: this.settings,
      shader: this.shaderEffects,
    });
    this.agentSeats = new AgentSeatsOverlay({
      host: this.desktop,
      domicile,
      lang: () => this.settings.get().language,
    });
    this.wallpaperQuick = new WallpaperQuickPicker({
      host: this.dialogLayer,
      lang: this.settings.get().language,
      settings: this.settings,
      run: (argv) => this.runText(argv),
      onBrowseImage: () => this.chooseWallpaper("image"),
      onBrowseFolder: () => this.chooseWallpaper("folder"),
      onBrowseHtml: () => void this.chooseHtmlWallpaper(),
      onBrowseWebsite: () => void this.chooseWebsiteWallpaper(),
      onRandom: () => void this.randomizeWallpaper(),
    });
    this.backups = new ShellBackups({
      settings: this.settings,
      run: (argv) => this.runText(argv),
      write: (path, data) => this.domicile.files.write(path, data),
      notify: (message) => this.showNotice(message),
      lang: this.settings.get().language,
    });
    this.dockEqualizer = new DockEqualizer({
      lang: this.settings.get().language,
      onOpen: () => this.openMiniPlayer(),
      onToggle: () => this.mediaControl("toggle"),
    });
    this.dictation = new DictationOverlay({
      host: this.overlayLayer,
      lang: this.settings.get().language,
      transcribe: async (audio, mime) => {
        const result = await this.notes().transcribe(audio, mime);
        return {
          ok: result.ok,
          text: result.ok ? result.value : undefined,
          error: result.ok ? undefined : result.error,
        };
      },
      insertText: (text) => this.insertDictatedText(text),
      notify: (message) => this.showNotice(message),
    });
    this.speech = new SpeechController({
      client: {
        globalSpeech: (action, text) => this.notes().globalSpeech(action, text),
        setGlobalSpeechEnabled: (enabled) => this.notes().setGlobalSpeechEnabled(enabled),
        speechStatus: () => this.notes().speechStatus(),
      },
      lang: this.settings.get().language,
      notify: (message) => this.showNotice(message),
      isEnabled: () => this.settings.get().speechGlobal,
    });
    this.inspector = new ShellInspector({
      host: this.overlayLayer,
      notify: (message) => this.showNotice(message),
      language: () => this.settings.get().language,
      constructorLayout: {
        action: (action, node) => this.constructorLayoutAction(action, node),
        snapshot: () => this.constructorLiveSnapshot(),
        language: () => this.settings.get().language,
        notify: (message) => this.showNotice(message),
        isEnabled: (output) => this.constructorLayoutEnabledFor(output),
        onLauncherOpened: () => this.onConstructorLauncherOpened(),
        onLauncherClosed: () => this.onConstructorLauncherClosed(),
        setValue: (node, value) => this.constructorLayoutSetValue(node, value),
        apply: (json, enabled, output) => this.setLiveConstructorLayout(json, enabled, output),
        displays: () => this.constructorDisplays(),
        activeDisplay: () => this.constructorActiveDisplay(),
        apps: () => this.constructorAppCatalog(),
        loadLayouts: () => this.readConstructorLayoutFile(),
        saveLayouts: (json) => this.writeConstructorLayoutFile(json),
      },
    });
    chrome.append(
      this.panelLayer,
      this.extraPanelLayer,
      this.dockLayer,
      this.extraDockLayer,
      this.constructorLayoutLayer,
      this.toastLayer,
      this.popoverLayer,
      this.constructorPopoverLayer,
      this.launcherLayer,
      this.constructorLauncherLayer,
      this.minimalRingLayer,
      this.overlayLayer,
      this.osdLayer,
    );
    this.desktop.append(
      this.wallpaperEl,
      this.overviewWallpaperEl,
      this.wallpaperHtmlEl,
      this.desktopIconsLayer,
      this.userHtmlLayer,
      this.extensionHtmlLayer,
      this.extensionSandboxLayer,
      this.widgetLayer,
      wmHost,
      chrome,
    );
    root.append(this.desktop);
    this.cleanups.push(this.sounds.installUiClicks(this.desktop));
    const onWallpaperVisibility = (): void => this.updateWallpaperPause();
    document.addEventListener("visibilitychange", onWallpaperVisibility);
    this.cleanups.push(() =>
      document.removeEventListener("visibilitychange", onWallpaperVisibility),
    );

    // Modals are created by ModalHost inside the overlay layer. Re-paint the
    // frost scrim when one opens or closes without polling the DOM.
    this.modalShaderObserver = new MutationObserver((records) => {
      const touchesModal = records.some((record) => {
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.matches(".modal-backdrop, .portal-backdrop, .desktop-props-backdrop") ||
              node.querySelector(".modal-backdrop, .portal-backdrop, .desktop-props-backdrop") !== null) {
            return true;
          }
        }
        return false;
      });
      if (touchesModal) this.applyShaderSurfaces();
    });
    this.modalShaderObserver.observe(this.desktop, { childList: true, subtree: true });
    this.cleanups.push(() => {
      this.modalShaderObserver?.disconnect();
      this.modalShaderObserver = null;
    });

    this.companionDesktop = new CompanionDesktopLayer({
      desktop: this.desktop,
      hitBefore: this.desktopIconsLayer,
      bubbleBefore: this.userHtmlLayer,
      t: (key) => this.i18n.t(key),
      onOpenSettings: () => this.openCustomization("companion"),
      onContextMenu: (pet, event) => this.showCompanionContextMenu(pet, event),
      warmBackend: () => this.warmLocalBackend(),
    });

    this.customization = new CustomizationCenter({
      settings: this.settings,
      i18n: this.i18n,
      catalog: this.catalog,
      domicile: this.domicile,
      host: this.dialogLayer,
      run: (argv) => this.runText(argv),
      backups: this.backups,
      onNotify: (message) => this.showNotice(message),
      onOpenInspector: () => {
        this.customization.close();
        this.closeConstructorOverlays();
        this.inspector.start();
      },
      onOpenVisualEditor: () => {
        this.customization.close();
        this.closeConstructorOverlays();
        this.inspector.openVisualEditor();
      },
      onOpenConstructor: () => {
        if (this.domicile.session.locked === true) return;
        this.customization.close();
        this.closeConstructorOverlays();
        this.inspector.openConstructor();
      },
      onOpenWallpaperPicker: () => this.wallpaperQuick.open(),
      onOpenFractalis: () => void this.openFractalisApp(),
    });

    // The browser preview can boot straight into the constructor without
    // touching the packaged desktop: index.html?constructor=1
    try {
      const constructorParam = new URLSearchParams(globalThis.location?.search ?? "").get("constructor");
      if (constructorParam === "1" || constructorParam === "true") {
        window.setTimeout(() => {
          if (this.domicile.session.locked !== true) this.inspector.openConstructor();
        }, 450);
      }
    } catch {
      // A host without a location is perfectly valid.
    }

    this.performance = new PerformanceAdvisor({
      settings: this.settings,
      api: new ShellApi({ run: (argv) => this.runText(argv) }),
      modal: this.modal,
      lang: () => this.settings.get().language,
      notify: (message) => this.showNotice(message),
      isLocked: () => this.domicile.session.locked === true,
    });

    const runSystem = async (argv: string[]): Promise<string> => {
      const output = await this.runText(argv);
      // Settings changes the connection outside the shell's own Wi-Fi panel.
      // Wake the status poller immediately instead of waiting for the 15 s
      // tick, so the panel never shows "offline" after a successful connect.
      const joined = argv.join(" ");
      if (
        /(^|\s)nmcli(\s|$)/.test(joined) &&
        /(^|\s)(connect|disconnect|down|up|on|off|delete|modify|reload)(\s|$)/.test(joined)
      ) {
        window.dispatchEvent(new Event("infinityos-network-changed"));
      }
      return output;
    };
    this.systemSettings = new SystemSettings({
      host: this.dialogLayer,
      settings: this.settings,
      i18n: this.i18n,
      run: runSystem,
      displays: () => this.domicile.displays.list ?? [],
      apps: () => this.catalog.list().map((app) => ({ id: app.id, name: app.name })),
      setColorTemperature: (kelvin) => {
        void this.domicile.displays.setColorTemperature?.(kelvin);
      },
      setVolume: (value) => this.setVolume(value),
      toggleMute: () => this.toggleMute(),
      getLanguage: () => this.settings.get().language,
      setLanguage: (language) => this.settings.set({ language }),
      showKeyboard: () => {
        if (!this.oskOpen) this.toggleOnScreenKeyboard();
      },
      getLayoutIndicator: () => this.settings.get().showLayoutIndicator,
      setLayoutIndicator: (value) => {
        this.settings.set({ showLayoutIndicator: value });
        this.renderPanels();
      },
      confirm: (options) => this.modal.confirm(options),
      prompt: (options) => this.modal.prompt(options),
      notify: (message) => this.showNotice(message),
    });

    this.widgets = new WidgetManager({
      domicile,
      settings: this.settings,
      i18n: this.i18n,
      layer: this.widgetLayer,
      appNames: () => this.catalog.list().map((app) => ({ key: app.key, name: app.name, command: app.command })),
      onSave: () => {
        this.settings.set({
          widgets: this.settings.get().widgets.map((widget) => ({ ...widget })),
        });
      },
      onOpenSettings: () => this.openCustomization("widgets"),
      onOpenTaskManager: () => this.openTaskManager(),
    });

    this.wm = new WindowManager({
      domicile,
      catalog: this.catalog,
      settings: this.settings,
      animations: this.animations,
      sounds: this.sounds,
      layer: wmHost,
      t: (key, values) => this.i18n.t(key, values),
      onFocusChange: () => {
        this.renderDock();
        this.renderPanelTasks();
        this.updatePanelSmartVisibility();
        this.updateActiveTitle();
        this.updateWorkspaceUi();
        this.desktopIcons?.refreshSoon();
      },
      onWindowsChange: () => {
        this.renderDock();
        this.renderPanelTasks();
        this.updatePanelSmartVisibility();
        this.updateActiveTitle();
        this.renderPopoverIfOpen();
        this.minimalRing?.refresh();
        this.browserApp?.hostChanged();
        this.updateWallpaperPause();
      },
      onWindowMenu: (window, event) => this.openWindowMenu(window, event),
      onTitlebarScript: (button, window) => this.runTitlebarScript(button, window),
      onWebviewDialog: (event) => void this.answerWebviewDialog(event),
      workspaceEffect: (from, to) => this.workspaceShaderEffect(from, to),
      onOverviewChange: (open) => {
        this.applyOverviewDepth(open);
        // Closing by any route (activate, click, Escape, workspace switch) ends
        // the Win+Tab hold gesture.  A later Meta keyup must not re-open it.
        if (!open) this.overviewChordOpened = false;
        this.desktop.classList.toggle(
          "panel-force-visible",
          open || this.workspaceOverviewOpen,
        );
      },
      workAreaOverride: (display) => this.constructorLayoutWorkArea(display),
      workAreaChrome: (display) => this.measuredWorkAreaChrome(display),
    });

    // A viewport resize does not trigger a shell re-render, but the panel/dock
    // rectangles and the settings fallback both move with it.
    const onWindowResize = (): void => {
      this.invalidateMeasuredWorkArea();
      this.wm.applyLayout();
    };
    window.addEventListener("resize", onWindowResize);
    this.cleanups.push(() => {
      window.removeEventListener("resize", onWindowResize);
      if (this.workAreaChromeRaf !== undefined) {
        window.cancelAnimationFrame(this.workAreaChromeRaf);
        this.workAreaChromeRaf = undefined;
      }
    });
    this.cleanups.push(
      this.domicile.displays.on("change", () => {
        // Per-output constructor layouts are reconciled first: a disconnected
        // output keeps its saved document, and a reconnected one mounts it
        // again instead of inheriting another display's layout.
        this.applyConstructorLayout(this.settings.get());
        // Panel slots and the dock are laid out per display, so monitor
        // hotplug/resolution changes must rebuild the chrome before the WM
        // re-fits maximized windows.
        this.renderPanels();
        this.renderDock();
        // Re-anchor and re-clamp companions to the primary display; the scene
        // page re-clamps every saved pet position on its own resize event.
        this.syncCompanionWindow(this.settings.get());
        window.dispatchEvent(new CustomEvent("infinity-displays-changed"));
      }),
    );

    // A click on the wallpaper asks for the desktop, not for the last window.
    // Without this the shell keeps the old window logically focused (needed
    // for launcher restore) and Meta+W would close a window the user is not in.
    const desktopFocus = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".window, .chrome") !== null) return;
      this.wm.clearFocus();
    };
    this.desktop.addEventListener("pointerdown", desktopFocus, true);
    this.cleanups.push(() =>
      this.desktop.removeEventListener("pointerdown", desktopFocus, true),
    );

    this.minimalRing = new MinimalRing({
      host: this.minimalRingLayer,
      i18n: this.i18n,
      catalog: this.catalog,
      appIcon: (app, size) => this.appIcon(app, size),
      windows: () => [...this.wm.windows.values()],
      pinned: () => this.settings.get().pinned,
      focusedKey: () => this.wm.focusedKey ?? "",
      activeWorkspace: () => this.wm.activeWorkspace,
      workspaceCount: () => this.settings.get().workspaces,
      networkName: () => this.status.network,
      notificationCount: () => this.domicile.notifications.list?.length ?? 0,
      onFocusWindow: (window) => {
        this.wm.focus(window.key);
        this.renderDock();
      },
      onLaunchApp: (app) => this.launchApp(app),
      onTogglePin: (app) => {
        this.togglePinned(app);
        this.renderDock();
      },
      onWorkspace: (workspace) => {
        this.wm.switchWorkspace(workspace);
        this.updateWorkspaceUi();
        this.showOsd("workspace", workspace * 10,
          this.i18n.t("osd.workspace", { n: workspace }));
      },
      onLauncher: () => this.openLauncher(),
      onSettings: () => this.openCustomization(),
      onNetwork: () => this.systemSettings.open("network"),
      onNotifications: () => this.togglePopover("notifications"),
      onPower: () => this.togglePopover("power"),
    });

    this.desktopIcons = new DesktopIcons({
      host: this.desktopIconsLayer,
      surface: this.desktop,
      run: (argv) => this.runText(argv),
      writeText: (path, text) => this.domicile.files.write(path, text),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      prompt: (options) => this.modal.prompt(options),
      openFile: (path) => {
        if (/\.(exe|msi|lnk|bat|cmd|com|reg)$/i.test(path)) void this.openWindowsFile(path);
        else if (/\.(txt|md|markdown|mdown|mkd|text)$/i.test(path)) this.openNotepadApp(path);
        // Use the same native router as Files: audio/video/torrent/books/
        // browser/HTML before falling back to xdg-open.
        else this.openLegacyFile(path);
      },
      openFolder: (path) => this.openFilesApp(path),
      openWith: (path) => {
        const parent = path.replace(/\/+$/, "").replace(/\/[^/]+$/, "") || "/";
        this.openFilesApp(parent);
      },
      getSettings: () => {
        const settings = this.settings.get();
        return {
          language: settings.language,
          desktopAllowModify: settings.desktopAllowModify,
          desktopIconSize: settings.desktopIconSize,
          desktopSort: settings.desktopSort,
          shellDesign: settings.shellDesign,
          panelPosition: settings.panelPosition,
          panelHeight: settings.panelHeight,
          panelSideWidth: settings.panelSideWidth,
          panelAutoHide: settings.panelAutoHide,
          panelDesign: settings.panelDesign,
          dock: settings.dock,
          dockSize: settings.dockSize,
          dockOffset: settings.dockOffset,
          dockAutoHide: settings.dockAutoHide,
          dockDesign: settings.dockDesign,
          gaps: settings.gaps,
        };
      },
      setSettings: (patch) => this.settings.set(patch),
      openSettings: () => this.openSystemSettings(),
      openDesktopSettings: () => this.openCustomization("desktop"),
      onChanged: () => this.filesApp?.refresh(),
      apps: () =>
        this.catalog.list().map((app) => ({
          key: app.key,
          name: app.name,
          command: app.command,
          iconUrl: app.iconUrl,
          mimeTypes: app.mimeTypes,
        })),
      launch: (argv) => this.domicile.processes.launch([...argv]),
      workArea: () => {
        const settings = this.settings.get();
        // Desktop icons live on the primary monitor by convention.  Using the
        // focused monitor here made them migrate and persist on the wrong
        // screen whenever a window on another display took focus.
        const display = this.wm.primaryDisplay();
        const x = display?.x ?? 0;
        const y = display?.y ?? 0;
        const width = display?.width ?? globalThis.innerWidth;
        const height = display?.height ?? globalThis.innerHeight;
        const position = effectivePanelPosition(settings);
        const panelDesign =
          settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
        const panelAutoHide =
          settings.panelAutoHide || (panelDesign === "windows11" && settings.dockAutoHide);
        // Measure the painted panel and dock whenever possible so design-pack
        // overrides (macOS' 30px menu bar and floating dock, slim bars, …)
        // reserve the real chrome instead of the raw settings fallback.
        const chrome = this.measuredWorkAreaChrome(display);
        const panelRect = chrome?.panel;
        const dockRect = chrome?.dock;
        const valid = (rect: Box | null | undefined): rect is Box =>
          rect !== null &&
          rect !== undefined &&
          Number.isFinite(rect.x) &&
          Number.isFinite(rect.y) &&
          Number.isFinite(rect.width) &&
          Number.isFinite(rect.height) &&
          rect.width > 0 &&
          rect.height > 0;
        let left = 0;
        let right = 0;
        let top = 0;
        let bottom = 0;
        if (!panelAutoHide) {
          if (valid(panelRect)) {
            if (position === "top") top = Math.max(top, panelRect.y + panelRect.height - y);
            else if (position === "bottom") bottom = Math.max(bottom, y + height - panelRect.y);
            else if (position === "left") left = Math.max(left, panelRect.x + panelRect.width - x);
            else if (position === "right") right = Math.max(right, x + width - panelRect.x);
          } else if (position === "left") {
            left = settings.panelSideWidth;
          } else if (position === "right") {
            right = settings.panelSideWidth;
          } else if (position === "top") {
            top = settings.panelHeight;
          } else {
            bottom = settings.panelHeight;
          }
        }
        if (settings.dock !== "off" && !settings.dockAutoHide) {
          if (valid(dockRect) && (settings.dock === "left" || settings.dock === "bottom")) {
            if (settings.dock === "left") left = Math.max(left, dockRect.x + dockRect.width - x);
            else bottom = Math.max(bottom, y + height - dockRect.y);
          } else if (settings.dock === "left") {
            left = Math.max(left, settings.dockSize + 12);
          } else {
            bottom = Math.max(bottom, settings.dockSize + 12);
          }
        }
        return {
          x: x + left,
          y: y + top,
          width: Math.max(1, width - left - right),
          height: Math.max(1, height - top - bottom),
        };
      },
      contextMenu: (event, items) => this.showContextMenu(event, items),
    });

    this.cleanups.push(
      this.settings.subscribe((settings) => {
        const iplay2Changed = settings.iplay2Enabled !== this.lastIplay2Setting;
        this.lastIplay2Setting = settings.iplay2Enabled;
        this.applySettingsWithThemeWipe();
        // The launcher entry is conditional, so a flag change must rebuild
        // the catalogue rather than leaving a stale (or missing) iPlay 2.0 row.
        if (iplay2Changed) void this.catalog.load();
      }),
      this.catalog.subscribe(() => {
        this.dockSignature = "";
        this.renderDock();
        this.widgets.render();
        if (this.launcherOpen) this.renderLauncherPreservingScroll();
      }),
      domicile.theme.on("change", () => {
        this.theme = domicile.theme.current ?? this.theme;
        this.runThemeWipe(() => this.applySettings());
      }),
      domicile.session.on("lockchange", () => {
        this.syncBackendLock();
        this.shortcutSheet.close();
        this.minimalRing?.close();
        this.renderLock();
        this.renderPortals();
      }),
      domicile.session.on("idlechange", () => this.renderLock()),
      domicile.notifications.on("change", () => this.handleNotifications()),
      domicile.portals.on("change", () => this.renderPortals()),
      domicile.tray.on("change", () => {
        this.status.trayCount = domicile.tray.items?.length ?? 0;
        this.renderPanels();
        if (this.popover === "tray") this.renderPopover();
      }),
      domicile.clipboard.on("change", () => {
        this.status.clipboardCount = domicile.clipboard.entries?.length ?? 0;
        this.renderPanels();
        if (this.popover === "clipboard") this.renderPopover();
      }),
      domicile.shell.on("optionschange", () => this.applyConfigOptions()),
      domicile.keyboard.on("shortcut", (shortcut) => this.handleChord(shortcut.chord)),
    );

    const outside = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        this.wallpaperQuick.isOpen &&
        target.closest(".wallpaper-quick") === null &&
        target.closest(".wallpaper-picker-overlay") === null
      ) {
        this.wallpaperQuick.close();
      }
      if (this.notchOpen && target.closest(".panel") === null) this.closeNotch();
      if (this.popover === "none") return;
      if (target.closest(".popover, .panel, .dock") !== null) return;
      if (target.closest(".launcher") !== null) return;
      this.closePopover();
    };
    document.addEventListener("pointerdown", outside, true);
    const escape = (event: KeyboardEvent): void => {
      if (document.body.classList.contains("constructor-active")) return;
      if (event.key !== "Escape") return;
      if (this.wallpaperQuick.isOpen) {
        event.preventDefault();
        this.wallpaperQuick.close();
      } else if (this.launcherOpen) {
        event.preventDefault();
        this.closeLauncher();
      } else if (this.popover !== "none") {
        event.preventDefault();
        this.closePopover();
      } else if (this.notchOpen) {
        event.preventDefault();
        this.closeNotch();
      } else if (this.wm.overview) {
        event.preventDefault();
        this.wm.setOverview(false);
      }
    };
    document.addEventListener("keydown", escape);
    const minimalMiddle = (event: MouseEvent): void => {
      if (event.button !== 1) return;
      if (document.body.classList.contains("constructor-active")) return;
      if (this.settings.get().shellDesign !== "minimal-ring") return;
      if (this.domicile.session.locked === true) return;
      if (this.launcherOpen || this.wm.overview) return;
      const target = event.target;
      if (target instanceof Element && target.closest(".minimal-ring") !== null) {
        event.preventDefault();
        return;
      }
      if (target instanceof Element && target.closest(
        ".launcher, .modal-backdrop, input, textarea, select, [contenteditable='true']",
      ) !== null) return;
      event.preventDefault();
      event.stopPropagation();
      if (this.minimalRing?.isOpen === true) this.minimalRing.close();
      else this.minimalRing?.open(event.clientX, event.clientY);
    };
    const minimalAux = (event: MouseEvent): void => {
      if (event.button !== 1) return;
      if (document.body.classList.contains("constructor-active")) return;
      if (this.settings.get().shellDesign === "minimal-ring") event.preventDefault();
    };
    document.addEventListener("mousedown", minimalMiddle, true);
    document.addEventListener("auxclick", minimalAux, true);
    const extensionMessage = (event: MessageEvent): void => {
      const data = event.data as {
        infinityExtension?: string;
        action?: string;
        text?: string;
        requestId?: string;
        appId?: string;
        role?: string;
        className?: string;
        enabled?: boolean;
        command?: string;
        url?: string;
        key?: string;
        value?: string;
      } | null;
      if (data === null || typeof data.infinityExtension !== "string") return;
      const id = data.infinityExtension;
      const frame = this.extensionFrames.get(id);
      if (frame === undefined || event.source !== frame.contentWindow) return;
      const requestId = typeof data.requestId === "string" ? data.requestId.slice(0, 160) : "";
      const reply = (ok: boolean, value?: unknown, error?: string): void => {
        if (requestId === "") return;
        frame.contentWindow?.postMessage(
          { infinityExtensionResponse: id, requestId, ok, value, error },
          "*",
        );
      };
      if (data.action === "notify" && typeof data.text === "string") {
        this.showNotice(data.text.slice(0, 300));
        return;
      }
      if (data.action === "openSettings") {
        this.openCustomization("extensions");
        return;
      }
      const definition = this.settings.get().extensions.find((extension) => extension.id === id);
      const permissions = new Set(definition?.permissions ?? []);
      const extensionElement = (): HTMLElement | undefined => {
        for (const wrapper of this.extensionHtmlLayer.querySelectorAll<HTMLElement>("[data-ext]")) {
          if (wrapper.dataset.ext !== id) continue;
          const role = typeof data.role === "string" ? data.role.slice(0, 80) : "";
          for (const element of wrapper.querySelectorAll<HTMLElement>("[data-role]")) {
            if (element.dataset.role === role) return element;
          }
        }
        return undefined;
      };
      if (data.action === "domText") {
        const element = extensionElement();
        if (element === undefined) {
          reply(false, undefined, "element-not-found");
          return;
        }
        element.textContent = typeof data.text === "string" ? data.text.slice(0, 4000) : "";
        reply(true);
        return;
      }
      if (data.action === "domClass") {
        const element = extensionElement();
        const className = typeof data.className === "string" ? data.className.trim() : "";
        if (element === undefined || !/^[a-zA-Z0-9_-]{1,80}$/.test(className)) {
          reply(false, undefined, "element-not-found");
          return;
        }
        element.classList.toggle(className, data.enabled !== false);
        reply(true);
        return;
      }
      if (data.action === "openApp") {
        const appId = typeof data.appId === "string" ? data.appId.trim().slice(0, 80) : "";
        if (appId === "") {
          reply(false, undefined, "invalid-app");
          return;
        }
        reply(this.openExtensionApp(appId));
        return;
      }
      if (data.action === "run") {
        if (!permissions.has("commands")) {
          reply(false, undefined, "permission-denied");
          return;
        }
        const command = typeof data.command === "string" ? data.command.slice(0, 2000) : "";
        if (command.trim() === "") {
          reply(false, undefined, "empty-command");
          return;
        }
        void this.runText(["sh", "-lc", command])
          .then((output) => reply(true, output.slice(0, 1_000_000)))
          .catch((error: unknown) => reply(false, undefined, error instanceof Error ? error.message : String(error)));
        return;
      }
      if (data.action === "http") {
        if (!permissions.has("http")) {
          reply(false, undefined, "permission-denied");
          return;
        }
        const url = typeof data.url === "string" ? data.url.trim() : "";
        try {
          const parsed = new URL(url);
          if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("protocol");
        } catch {
          reply(false, undefined, "invalid-url");
          return;
        }
        const command = `curl -fsSL --max-time 20 --retry 1 -H 'Accept: */*' ${shellQuote(url)} 2>/dev/null || true`;
        void this.runText(["sh", "-c", command])
          .then((output) => reply(true, output.slice(0, 1_000_000)))
          .catch((error: unknown) => reply(false, undefined, error instanceof Error ? error.message : String(error)));
        return;
      }
      if (data.action === "clipboard") {
        if (!permissions.has("clipboard")) {
          reply(false, undefined, "permission-denied");
          return;
        }
        const text = typeof data.text === "string" ? data.text.slice(0, 100_000) : "";
        void this.runText(["sh", "-c", `printf %s ${shellQuote(text)} | wl-copy 2>/dev/null || true`])
          .then(() => reply(true))
          .catch((error: unknown) => reply(false, undefined, error instanceof Error ? error.message : String(error)));
        return;
      }
      if (data.action === "storageGet" || data.action === "storageSet" || data.action === "storageRemove") {
        const key = (typeof data.key === "string" ? data.key : "")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(0, 80);
        if (key === "") {
          reply(false, undefined, "invalid-key");
          return;
        }
        const storageKey = `infinityos.extension.storage.${id}.${key}`;
        try {
          if (data.action === "storageGet") {
            reply(true, localStorage.getItem(storageKey) ?? null);
          } else if (data.action === "storageRemove") {
            localStorage.removeItem(storageKey);
            reply(true);
          } else {
            const value = typeof data.value === "string" ? data.value.slice(0, 200_000) : "";
            localStorage.setItem(storageKey, value);
            reply(true);
          }
        } catch {
          reply(false, undefined, "storage-error");
        }
      }
    };
    const overviewKeys = (event: KeyboardEvent): void => {
      if (document.body.classList.contains("constructor-active")) return;
      // A locked desk or an open settings/launcher overlay owns its keys.
      if (this.domicile.session.locked === true) return;
      if (this.customization.isOpen || this.systemSettings.isOpen) return;
      if (this.workspaceOverviewOpen) {
        const count = this.settings.get().workspaces;
        const digits = /^[1-9]$/.test(event.key) ? Number(event.key) : 0;
        if (digits > 0 && digits <= count) {
          event.preventDefault();
          event.stopPropagation();
          this.activateWorkspace(digits);
          return;
        }
        let direction = 0;
        if (event.key === "ArrowLeft" || event.key === "ArrowUp") direction = -1;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") direction = 1;
        if (direction !== 0) {
          event.preventDefault();
          event.stopPropagation();
          const next =
            ((this.workspaceOverviewSelected - 1 + direction + count) % count) + 1;
          this.selectWorkspaceCard(next);
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          this.activateWorkspace(this.workspaceOverviewSelected);
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          this.closeWorkspaceOverview();
        }
        return;
      }
      if (!this.wm.overview) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        this.wm.activateOverview();
        this.updateWorkspaceUi();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.wm.setOverview(false);
        this.updateWorkspaceUi();
      }
    };
    document.addEventListener("keydown", overviewKeys, true);
    this.cleanups.push(() => document.removeEventListener("keydown", overviewKeys, true));
    /**
     * Win+Tab is a hold chord: releasing Win opens the highlighted window.
     * Keyup arrives on the shell when it has focus, and as the engine's
     * forwarded `domicile-guest-keyup` while a webview owns the keyboard.
     */
    const overviewRelease = (event: KeyboardEvent): void => {
      if (!this.overviewChordOpened) return;
      if (!isMetaRelease(event)) return;
      if (document.body.classList.contains("constructor-active")) {
        this.overviewChordOpened = false;
        return;
      }
      if (this.domicile.session.locked === true) {
        this.overviewChordOpened = false;
        return;
      }
      if (this.customization.isOpen || this.systemSettings.isOpen) {
        this.overviewChordOpened = false;
        return;
      }
      if (!this.wm.overview) {
        this.overviewChordOpened = false;
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.wm.activateOverview();
      this.overviewChordOpened = false;
      this.updateWorkspaceUi();
    };
    document.addEventListener("keyup", overviewRelease, true);
    document.addEventListener(
      "domicile-guest-keyup" as keyof DocumentEventMap,
      overviewRelease as EventListener,
      true,
    );
    this.cleanups.push(() => {
      document.removeEventListener("keyup", overviewRelease, true);
      document.removeEventListener(
        "domicile-guest-keyup" as keyof DocumentEventMap,
        overviewRelease as EventListener,
        true,
      );
    });
    const pigmentMessage = (event: MessageEvent): void => {
      const frame = this.pigmentFrame;
      if (frame === null || event.source !== frame.contentWindow) return;
      const data = event.data as {
        type?: string;
        name?: string;
        mime?: string;
        data?: string;
      };
      if (data?.type !== "infinity-pigment-save" || typeof data.data !== "string") return;
      void this.savePigmentFile(
        data.name ?? "pigment",
        data.mime ?? "",
        data.data,
      );
    };
    window.addEventListener("message", pigmentMessage);
    this.cleanups.push(() => window.removeEventListener("message", pigmentMessage));
    const extensionClick = (event: MouseEvent): void => {
      const target = (event.target as Element | null)?.closest<HTMLElement>("[data-infinity-app]");
      if (target === null || target === undefined || !this.extensionHtmlLayer.contains(target)) return;
      const appId = target.dataset.infinityApp ?? "";
      if (appId === "") return;
      event.preventDefault();
      event.stopPropagation();
      this.openExtensionApp(appId);
    };
    document.addEventListener("click", extensionClick);
    const companionMessage = (event: MessageEvent): void => {
      // The scene is served by the local API on 127.0.0.1:8787 while the shell
      // may run on domicile://. Allow exactly those two origins, then require
      // the message to come from the companion frame itself.
      if (
        !isAllowedCompanionOrigin(
          event.origin,
          location.origin,
          companionApiOrigin(),
          companionFallbackOrigin(),
        )
      ) {
        return;
      }
      if (!this.companionDesktop.ownsSource(event.source)) return;
      const data = event.data as {
        type?: string;
        command?: string;
        action?: string;
        macroId?: string;
        confirm?: boolean;
      } | null;
      if (data === null || data.type !== "infinity-companion-command") return;
      const command = typeof data.command === "string" ? data.command.trim() : "";
      if (command === "") return;
      void this.runCompanionCommand(command, data, event.source, event.origin);
    };
    const decentralizationMessage = (event: MessageEvent): void => {
      if (event.origin !== location.origin) return;
      if (
        this.decentralizationFrame === null ||
        !this.decentralizationFrame.isConnected ||
        event.source !== this.decentralizationFrame.contentWindow
      ) return;
      const data = event.data as {
        type?: string;
        action?: string;
        text?: string;
      } | null;
      if (data === null || data.type !== "infinity-decentralization") return;
      if (data.action === "notify" && typeof data.text === "string") {
        this.showNotice(data.text.slice(0, 300));
      }
    };
    window.addEventListener("message", extensionMessage);
    window.addEventListener("message", companionMessage);
    window.addEventListener("message", decentralizationMessage);
    this.cleanups.push(() => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("click", extensionClick);
      document.removeEventListener("mousedown", minimalMiddle, true);
      document.removeEventListener("auxclick", minimalAux, true);
      window.removeEventListener("message", extensionMessage);
      window.removeEventListener("message", companionMessage);
      window.removeEventListener("message", decentralizationMessage);
      this.minimalRing?.close();
      this.shortcutSheet.close();
    });

    this.applyConfigOptions();
    this.applyTheme();
    this.applySettings();
    // The session already starts the shell backend and waits for its token.
    // Do not spawn a supervisor probe on every shell boot: background/app
    // opening paths warm it explicitly when the token is missing.
    this.lastThemeSignature = this.themeSignature(this.settings.get());
    const themeMedia = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
    if (themeMedia !== undefined) {
      const follow = (): void => {
        if (this.settings.get().themeMode !== "auto") return;
        this.theme = themeMedia.matches ? "dark" : "light";
        this.runThemeWipe(() => this.applySettings());
      };
      themeMedia.addEventListener("change", follow);
      this.cleanups.push(() => themeMedia.removeEventListener("change", follow));
    }
    const reducedMotionMedia = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (reducedMotionMedia !== undefined) {
      const follow = (): void => this.applySettings();
      reducedMotionMedia.addEventListener("change", follow);
      this.cleanups.push(() => reducedMotionMedia.removeEventListener("change", follow));
    }
    this.backups.start();
    this.renderPanels();
    this.renderDock();
    this.renderLock();
    this.renderPortals();
    this.handleNotifications();
    this.startClocks();
    this.startBackgroundWatch();
    this.startStatusPolling();
    void this.refreshWifiRadio();
    this.startMediaPolling();
    this.startIdleWatch();
    void this.startKeymapWatch();
    this.bindKeys();
    const rebind = window.setTimeout(() => this.bindKeys(), 1600);
    this.cleanups.push(() => {
      window.clearTimeout(rebind);
      if (this.shortcutRetryTimer !== undefined) window.clearTimeout(this.shortcutRetryTimer);
    });
    const shortcutFallback = (event: KeyboardEvent): void => {
      if (document.body.classList.contains("constructor-active")) return;
      // A composing IME owns the key; repeats are handled by handleChord's
      // debounce only for engine-delivered events.
      if (event.isComposing || event.repeat) return;
      // A compositor that refuses or silently swallows the modifier-only
      // Alt+Shift grab still sends the DOM keydown.  Handle it here so the
      // layout cannot get stuck; cycleLayout debounces a double delivery.
      if (event.altKey && !event.metaKey && !event.ctrlKey) {
        const shift =
          event.code === "ShiftLeft"
            ? "Shift_L"
            : event.code === "ShiftRight"
              ? "Shift_R"
              : "";
        if (shift !== "") {
          event.preventDefault();
          this.handleChord(normalizeChord(`Alt+Shift+${shift}`));
          return;
        }
      }
      // The physical L key, whatever the active layout makes it type.
      if (event.metaKey && event.shiftKey && !event.ctrlKey && !event.altKey && event.code === "KeyL") {
        event.preventDefault();
        this.handleChord("Meta+Shift+l");
        return;
      }
      // Ctrl/Alt app shortcuts are not covered by the Meta-only fallback
      // below.  If the compositor grab failed, reconstruct the chord from the
      // physical US key so the app still launches.
      if (event.ctrlKey || event.altKey) {
        const physical = physicalKeyFromCode(event.code) ?? "";
        if (physical !== "") {
          const parts: string[] = [];
          if (event.metaKey) parts.push("Meta");
          if (event.ctrlKey) parts.push("Ctrl");
          if (event.altKey) parts.push("Alt");
          if (event.shiftKey) parts.push("Shift");
          parts.push(physical);
          const chord = normalizeChord(parts.join("+"));
          if (this.appRuleForChord(chord) !== undefined) {
            event.preventDefault();
            this.handleChord(chord);
          }
        }
        return;
      }
      if (!event.metaKey || event.ctrlKey || event.altKey) return;
      // Workspace switching is global; do not lose it when DOM focus is left
      // in a text field (for example a hidden page input).
      if (/^Digit[1-9]$/.test(event.code)) {
        event.preventDefault();
        this.handleChord(`Meta+${event.code.slice(5)}`);
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      const aliases: Record<string, string> = {
        " ": "space",
        Enter: "Return",
        ArrowLeft: "Left",
        ArrowRight: "Right",
        ArrowUp: "Up",
        ArrowDown: "Down",
      };
      // Prefer the physical code: with the Russian layout, event.key is
      // Cyrillic and would otherwise never match Meta+Shift+T.
      const physical = physicalKeyFromCode(event.code) ?? "";
      const key =
        physical !== ""
          ? physical
          : (aliases[event.key] ??
            (event.key.length === 1 ? event.key.toLowerCase() : event.key));
      const chord = `Meta+${event.shiftKey ? "Shift+" : ""}${key}`;
      // Do not gate this on failedChords: with the Russian layout the engine
      // may successfully grab the Cyrillic alias but never deliver the Latin
      // chord, and failedChords then contains only the alias.  The physical
      // code is layout-independent; handleChord() de-duplicates the engine and
      // DOM deliveries of the same action.
      if (!this.isKnownChord(chord)) return;
      event.preventDefault();
      this.handleChord(chord);
    };
    document.addEventListener("keydown", shortcutFallback, true);
    this.cleanups.push(() => document.removeEventListener("keydown", shortcutFallback, true));
    void this.catalog.load().then(() => {
      this.renderDock();
      if (this.launcherOpen) this.renderLauncherPreservingScroll();
      this.applyAutostartRules();
    });
    this.updateActiveTitle();
    this.startUnlockRefusals();
    this.startShellCommands();
    this.setupIPlayBridge();
    this.setupOpenBridge();
    this.setupAppCatalogBridge();
    this.startAppCatalogWatch();
    this.syncBackendLock();
    this.wm.reconcile();
    this.performance.scheduleFirstRun();
  }

  destroy(): void {
    this.destroyed = true;
    this.performance.destroy();
    this.catalog.destroy();
    this.clearToastTimers();
    this.pendingNotifications.clear();
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
    this.unbindKeys();
    if (this.appearanceTimer !== undefined) {
      window.clearTimeout(this.appearanceTimer);
      this.appearanceTimer = undefined;
    }
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    if (this.catalogTimer !== undefined) {
      window.clearInterval(this.catalogTimer);
      this.catalogTimer = undefined;
    }
    if (this.clockTimer !== undefined) window.clearTimeout(this.clockTimer);
    if (this.osdTimer !== undefined) window.clearTimeout(this.osdTimer);
    // Run each app's onClose before the WM drops its window map, so timers and
    // subscriptions do not survive a shell reload.
    for (const key of [...this.wm.windows.keys()]) this.wm.close(key);
    this.widgets.destroy();
    if (this.lockTimer !== undefined) window.clearInterval(this.lockTimer);
    this.lockTimer = undefined;
    this.wm.destroy();
    this.desktopIcons?.destroy();
    this.desktopIcons = null;
    this.lockScreen?.destroy();
    this.lockScreen = null;
    this.miniPlayer?.destroy();
    this.miniPlayer = null;
    this.miniVideo?.destroy();
    this.miniVideo = null;
    this.dictation.destroy();
    this.dockEqualizer.destroy();
    this.wallpaperQuick.close();
    this.wallpaperFilePicker?.close();
    this.notepadFilePicker?.close();
    this.notepadFilePicker = null;
    document.documentElement.classList.remove("no-input-focus-ring", "performance-mode");
    this.backups.stop();
    this.animations.destroy();
    this.companionDesktop.destroy();
    this.sounds.destroy();
    this.unmountConstructorMounts();
    this.desktop.remove();
  }

  /* ------------------------------------------------------------------ */
  /* Settings, theme, wallpaper                                          */
  /* ------------------------------------------------------------------ */

  /**
   * The documented `shell_options` schema is grouped (appearance, panel, dock,
   * windows, ...), while Settings is flat. Flatten it here so the Settings app
   * and the hand-written lite/VM configs both reach the same keys.
   */
  private flattenShellOptions(raw: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = { ...raw };
    const put = (key: string, value: unknown): void => {
      if (value !== undefined && value !== null) out[key] = value;
    };
    const a = raw.appearance as Record<string, unknown> | undefined;
    if (a !== undefined && a !== null) {
      put("language", a.language);
      put("themeMode", a.theme);
      put("accent", a.accent);
      put("wallpaper", a.wallpaper);
      if (a.wallpaper !== undefined) out.wallpaperMode = "builtin";
    }
    const p = raw.panel as Record<string, unknown> | undefined;
    if (p !== undefined && p !== null) {
      put("panelPosition", p.position);
      put("panelHeight", p.height);
      if (typeof p.opacity === "number") out.panelOpacity = p.opacity / 100;
    }
    const d = raw.dock as Record<string, unknown> | undefined;
    if (d !== undefined && d !== null) {
      put("dock", d.position);
      put("dockSize", d.size);
      put("dockAutoHide", d.autoHide);
    }
    const w = raw.windows as Record<string, unknown> | undefined;
    if (w !== undefined && w !== null) {
      put("gaps", w.gaps);
      put("windowRadius", w.radius);
      if (typeof w.opacity === "number") out.windowOpacity = w.opacity / 100;
      put("windowEffect", w.effect);
    }
    const ws = raw.workspaces as Record<string, unknown> | undefined;
    if (ws !== undefined && ws !== null) {
      put("workspaces", ws.count);
      put("overviewColumns", ws.overviewColumns);
    }
    const l = raw.launcher as Record<string, unknown> | undefined;
    if (l !== undefined && l !== null) {
      put("launcherStyle", l.style);
      put("launcherColumns", l.columns);
      put("launcherShowComments", l.showComments);
    }
    const n = raw.notifications as Record<string, unknown> | undefined;
    if (n !== undefined && n !== null) {
      put("notificationTimeout", n.timeout);
      if (n.doNotDisturb !== undefined) out.notificationDoNotDisturb = n.doNotDisturb;
      else if (n.enabled !== undefined) out.notificationDoNotDisturb = !n.enabled;
    }
    const c = raw.clock as Record<string, unknown> | undefined;
    if (c !== undefined && c !== null) {
      put("clockSeconds", c.seconds);
      put("clockFormat", c.format);
    }
    return out;
  }

  private applyConfigOptions(): void {
    const raw = this.domicile.shell.options;
    if (raw !== undefined) {
      const options = this.flattenShellOptions(raw as Record<string, unknown>);
      const current = this.settings.get();
      // A packaged default must not undo an explicit wallpaper choice.
      if (current.wallpaperCustom) {
        delete options.wallpaper;
        delete options.wallpaperMode;
        delete options.wallpaperFit;
        delete options.wallpaperCustom;
      }
      this.settings.applyConfig(options);
    }
    // shell_options win over stored values, so a lite login must re-apply its
    // overrides after the compositor sends a new config.
    if (this.performance.mode() === "lite") this.performance.setMode("lite");
  }

  /**
   * Built-in wallpapers have hand-tuned palettes.  Custom images and folders
   * are sampled by the backend so "adapt theme to wallpaper" follows the
   * actual picture instead of silently keeping the last built-in palette.
   */
  private autoWallpaperPaletteFor(
    settings: Settings,
    request = true,
  ): WallpaperPalette | undefined {
    if (!settings.autoThemeFromWallpaper) return undefined;
    // HTML and website wallpapers are live documents, not still images.  Keep
    // the theme accent authoritative instead of sampling a page that may
    // change or refuse to render.
    if (settings.wallpaperMode === "html" || settings.wallpaperMode === "url") {
      return undefined;
    }
    const fallback = wallpaperPalette(
      settings.wallpaper,
      settings.customTheme.accent,
      settings.customTheme.gradientTo,
    );
    if (settings.wallpaperMode === "builtin") return fallback;
    const path = (
      settings.wallpaperMode === "image"
        ? settings.wallpaperImage
        : this.wallpaperFolderPath
    ).trim();
    if (path === "") return fallback;
    const key = `${settings.wallpaperMode}|${path}`;
    if (this.autoWallpaperKey === key && this.autoWallpaperPalette !== undefined) {
      return this.autoWallpaperPalette;
    }
    if (request && this.autoWallpaperPending !== key) {
      this.autoWallpaperPending = key;
      this.requestAutoWallpaperPalette(key, path);
    }
    return fallback;
  }

  private clearAutoWallpaperPalette(): void {
    this.autoWallpaperKey = "";
    this.autoWallpaperPending = "";
    this.autoWallpaperPalette = undefined;
  }

  private requestAutoWallpaperPalette(key: string, path: string): void {
    void this.appearanceClient()
      .get<{ ok?: boolean; accent?: string; tint?: string }>(
        `/api/wallpaper/palette?path=${encodeURIComponent(path)}`,
        { timeoutSeconds: 20 },
      )
      .then((result) => {
        const value = result.value;
        if (!result.ok || value === null || value.ok !== true) {
          if (this.autoWallpaperPending === key) this.autoWallpaperPending = "";
          return;
        }
        const accent =
          typeof value.accent === "string" && /^#[0-9a-f]{6}$/i.test(value.accent)
            ? value.accent
            : "";
        const tint =
          typeof value.tint === "string" && /^#[0-9a-f]{6}$/i.test(value.tint)
            ? value.tint
            : accent;
        if (accent === "") {
          if (this.autoWallpaperPending === key) this.autoWallpaperPending = "";
          return;
        }
        const current = this.settings.get();
        const currentPath = (
          current.wallpaperMode === "image"
            ? current.wallpaperImage
            : this.wallpaperFolderPath
        ).trim();
        if (`${current.wallpaperMode}|${currentPath}` !== key) {
          if (this.autoWallpaperPending === key) this.autoWallpaperPending = "";
          return;
        }
        this.autoWallpaperPalette = { accent, tint };
        this.autoWallpaperKey = key;
        this.autoWallpaperPending = "";
        this.applySettings();
      })
      .catch(() => {
        if (this.autoWallpaperPending === key) this.autoWallpaperPending = "";
      });
  }

  private applyShaderSurfaces(): void {
    const settings = this.settings.get();
    // Shader filters are inline !important backdrops; clear them before the
    // performance-mode stylesheet can take over.  Otherwise a frozen inline
    // filter would keep the expensive readback alive.
    const lowPower = this.desktop.classList.contains("performance-mode");
    const frostEffect = settings.shaderFrostEffect;
    const frost =
      !lowPower && settings.shaderEffects && settings.shaderFrost && this.shaderEffects.has(frostEffect)
        ? this.shaderEffects.filter(frostEffect, 0.28)
        : "";
    const glass =
      !lowPower &&
      settings.shaderEffects &&
      settings.shaderLiquidGlass &&
      this.shaderEffects.has("liquid-glass")
        ? this.shaderEffects.filter("liquid-glass", 0.22)
        : "";

    // Frost owns the stable scrim behind the launcher and every modal.  Painting
    // it on the scrim, not on the moving window, avoids a backdrop filter that
    // samples its own animated contents and keeps the pass alive for as long as
    // the surface is open.
    const launcher = this.launcherLayer.querySelector<HTMLElement>(".launcher");
    this.paintBackdrop(launcher, frost === "" ? "" : `blur(6px) ${frost}`);
    for (const modal of this.desktop.querySelectorAll<HTMLElement>(
      ".modal-backdrop, .portal-backdrop, .desktop-props-backdrop",
    )) {
      const blur = modal.classList.contains("modal-backdrop") ? 10 : 8;
      this.paintBackdrop(modal, frost === "" ? "" : `blur(${blur}px) ${frost}`);
    }

    // Liquid glass remains a surface effect for the launcher window and dock.
    const launcherWindow = this.launcherLayer.querySelector<HTMLElement>(".launcher-window");
    this.paintBackdrop(
      launcherWindow,
      glass === "" ? "" : `blur(${settings.launcherBlur}px) ${glass}`,
    );
    const dock = this.desktop.querySelector<HTMLElement>(".dock");
    this.paintBackdrop(dock, glass === "" ? "" : `blur(18px) ${glass}`);
  }

  private paintBackdrop(element: HTMLElement | null, value: string): void {
    if (element === null) return;
    if (value === "") {
      element.style.removeProperty("backdrop-filter");
      element.style.removeProperty("-webkit-backdrop-filter");
      return;
    }
    element.style.setProperty("backdrop-filter", value, "important");
    element.style.setProperty("-webkit-backdrop-filter", value, "important");
  }

  private workspaceShaderEffect(
    from: number,
    to: number,
  ): WorkspaceShaderTransition | undefined {
    const settings = this.settings.get();
    const effect = settings.shaderWorkspaceEffect;
    if (
      this.desktop.classList.contains("performance-mode") ||
      !settings.shaderEffects ||
      !settings.animations ||
      settings.reducedMotion ||
      effect === "none" ||
      from === to ||
      !this.shaderEffects.has(effect)
    ) {
      return undefined;
    }
    const duration = Math.round(240 + settings.shaderIntensity * 1.6);
    const easing = "cubic-bezier(0.22, 0.9, 0.24, 1)";
    if (effect === "cube") {
      return {
        surface: "layer",
        duration,
        easing,
        shift: 0,
        filter: (progress) => this.shaderEffects.filter(effect, progress),
      };
    }
    return {
      surface: "windows",
      duration,
      easing,
      shift: 48,
      filter: (progress) => this.shaderEffects.filter(effect, progress),
    };
  }

  private applyOverviewDepth(open: boolean): void {
    this.overviewDepthAnimation?.cancel();
    this.overviewDepthAnimation = null;
    const settings = this.settings.get();
    const enabled =
      !this.desktop.classList.contains("performance-mode") &&
      settings.shaderEffects &&
      settings.shaderOverviewDepth &&
      this.shaderEffects.has(settings.shaderOverviewEffect);
    const hide = (): void => {
      this.overviewWallpaperEl.style.display = "none";
      this.overviewWallpaperEl.style.removeProperty("filter");
      this.desktop.classList.remove("overview-depth-active");
      this.wallpaperEl.style.removeProperty("filter");
    };
    if (!enabled) {
      hide();
      return;
    }
    const blur = this.shaderEffects.filter(settings.shaderOverviewEffect, 1);
    const animate = settings.animations && !settings.reducedMotion;
    if (!open) {
      if (this.overviewWallpaperEl.style.display !== "block") {
        hide();
        return;
      }
      if (!animate) {
        hide();
        return;
      }
      let animation: Animation;
      try {
        animation = this.overviewWallpaperEl.animate(
          [
            { filter: this.overviewWallpaperEl.style.filter || blur },
            { filter: "none" },
          ],
          { duration: 320, easing: "ease-out", fill: "both" },
        );
      } catch {
        hide();
        return;
      }
      this.overviewDepthAnimation = animation;
      animation.finished
        .then(() => {
          if (this.overviewDepthAnimation !== animation) return;
          animation.cancel();
          hide();
        })
        .catch(() => {
          if (this.overviewDepthAnimation !== animation) return;
          animation.cancel();
          hide();
        })
        .finally(() => {
          if (this.overviewDepthAnimation === animation) this.overviewDepthAnimation = null;
        });
      return;
    }
    this.overviewWallpaperEl.style.display = "block";
    this.desktop.classList.add("overview-depth-active");
    if (!animate) {
      this.overviewWallpaperEl.style.filter = blur;
      return;
    }
    this.overviewWallpaperEl.style.filter = "none";
    let animation: Animation;
    try {
      animation = this.overviewWallpaperEl.animate(
        [{ filter: "none" }, { filter: blur }],
        { duration: 420, easing: "ease-out", fill: "both" },
      );
    } catch {
      this.overviewWallpaperEl.style.filter = blur;
      return;
    }
    this.overviewDepthAnimation = animation;
    animation.finished
      .then(() => {
        if (this.overviewDepthAnimation !== animation) return;
        this.overviewWallpaperEl.style.filter = blur;
        animation.cancel();
      })
      .catch(() => undefined)
      .finally(() => {
        if (this.overviewDepthAnimation === animation) this.overviewDepthAnimation = null;
      });
  }

  private playThemeWipeFallback(): void {
    const settings = this.settings.get();
    if (this.desktop.classList.contains("performance-mode")) return;
    if (!settings.animations || settings.reducedMotion) return;
    if (!settings.shaderEffects || !settings.shaderThemeWipe) return;
    if (!this.shaderEffects.has(settings.shaderThemeEffect)) return;
    void this.shaderEffects.play(
      this.desktop,
      settings.shaderThemeEffect,
      "open",
      520,
      "ease-out",
    );
  }

  private themeSignature(settings: Settings): string {
    return [
      settings.themeMode,
      settings.accent,
      settings.customTheme.background,
      settings.customTheme.accent,
      this.theme,
    ].join("|");
  }

  private themeWipeAvailable(): boolean {
    const settings = this.settings.get();
    return (
      !this.desktop.classList.contains("performance-mode") &&
      settings.shaderEffects &&
      settings.shaderThemeWipe &&
      settings.shaderThemeEffect !== "none" &&
      settings.animations &&
      !settings.reducedMotion &&
      this.shaderEffects.has(settings.shaderThemeEffect) &&
      typeof (document as DocumentWithViewTransition).startViewTransition === "function"
    );
  }

  private installThemeWipeStyle(): boolean {
    this.removeThemeWipeStyle();
    if (!this.themeWipeAvailable()) return false;
    const settings = this.settings.get();
    const from = this.shaderEffects.filter(settings.shaderThemeEffect, 0);
    const to = this.shaderEffects.filter(settings.shaderThemeEffect, 1);
    if (from === "none" || to === "none") return false;
    const duration = Math.round(420 + settings.shaderIntensity * 1.2);
    const style = document.createElement("style");
    style.id = "infinity-theme-wipe-style";
    style.textContent = `
html.theme-wipe-running::view-transition-old(root) {
  animation: none !important;
  opacity: 1;
}
html.theme-wipe-running::view-transition-new(root) {
  animation: infinity-theme-wipe ${duration}ms cubic-bezier(0.22, 0.9, 0.24, 1) both !important;
  mix-blend-mode: normal;
}
@keyframes infinity-theme-wipe {
  from { filter: ${from}; }
  to { filter: ${to}; }
}
`;
    document.head.append(style);
    this.themeWipeStyle = style;
    document.documentElement.classList.add("theme-wipe-running");
    return true;
  }

  private removeThemeWipeStyle(): void {
    this.themeWipeStyle?.remove();
    this.themeWipeStyle = null;
    document.documentElement.classList.remove("theme-wipe-running");
  }

  /**
   * Run a theme mutation inside a View Transition so the old and new themes
   * are real compositor snapshots. The registered shader filters the incoming
   * snapshot; without View Transitions the old CSS-filter fallback still runs.
   */
  private applyThemeTransition(update: () => void): void {
    if (this.themeTransitionActive) {
      update();
      this.lastThemeSignature = this.themeSignature(this.settings.get());
      return;
    }
    if (!this.installThemeWipeStyle()) {
      update();
      this.lastThemeSignature = this.themeSignature(this.settings.get());
      this.removeThemeWipeStyle();
      this.playThemeWipeFallback();
      return;
    }
    const viewDocument = document as DocumentWithViewTransition;
    let applied = false;
    this.themeTransitionActive = true;
    try {
      const transition = viewDocument.startViewTransition?.(() => {
        update();
        applied = true;
      });
      if (transition === undefined) {
        this.themeTransitionActive = false;
        this.removeThemeWipeStyle();
        update();
        this.lastThemeSignature = this.themeSignature(this.settings.get());
        this.playThemeWipeFallback();
        return;
      }
      void transition.finished
        .catch(() => undefined)
        .finally(() => {
          if (!applied) update();
          this.themeTransitionActive = false;
          this.lastThemeSignature = this.themeSignature(this.settings.get());
          this.removeThemeWipeStyle();
        });
    } catch {
      this.themeTransitionActive = false;
      this.removeThemeWipeStyle();
      update();
      this.lastThemeSignature = this.themeSignature(this.settings.get());
      this.playThemeWipeFallback();
    }
  }

  private runThemeWipe(update: () => void): void {
    const signature = this.themeSignature(this.settings.get());
    if (this.lastThemeSignature === "") {
      update();
      this.lastThemeSignature = this.themeSignature(this.settings.get());
      return;
    }
    if (this.themeTransitionActive || signature === this.lastThemeSignature) {
      update();
      this.lastThemeSignature = this.themeSignature(this.settings.get());
      return;
    }
    this.applyThemeTransition(update);
  }

  private applySettingsWithThemeWipe(): void {
    if (this.suppressThemeWipe) {
      this.applySettings();
      return;
    }
    const signature = this.themeSignature(this.settings.get());
    if (this.lastThemeSignature === "") {
      this.applySettings();
      this.lastThemeSignature = this.themeSignature(this.settings.get());
      return;
    }
    if (this.themeTransitionActive || signature === this.lastThemeSignature) {
      this.applySettings();
      this.lastThemeSignature = this.themeSignature(this.settings.get());
      return;
    }
    this.applyThemeTransition(() => this.applySettings());
  }

  private onConstructorLauncherOpened(): void {
    this.shortcutSheet.close();
    this.closePopover();
    this.closeNotch();
    this.closeWorkspaceOverview();
    this.launcherReturnKey = this.wm.focusedKey;
    this.catalog.ensureIcons();
    this.companionDesktop.emit("launcher:open", {});
    try {
      this.domicile.windows.focusShell();
    } catch {
      // No seat yet.
    }
  }

  private onConstructorLauncherClosed(): void {
    const key = this.launcherReturnKey;
    this.launcherReturnKey = undefined;
    if (this.domicile.session.locked === true) return;
    if (key !== undefined && this.wm.windows.has(key)) this.wm.focus(key);
  }

  private setLiveConstructorLayout(
    json: string,
    enabled: boolean,
    output?: string,
  ): boolean {
    if (enabled) {
      if (json.length > 500_000) {
        this.showNotice(
          this.settings.get().language === "ru"
            ? "Макет слишком большой для живой оболочки (лимит 500 КБ)"
            : "The layout is too large for the live shell (500 KB limit)",
        );
        return false;
      }
      let doc: ScDoc | null = null;
      try {
        doc = sanitiseDoc(JSON.parse(json) as unknown);
      } catch {
        doc = null;
      }
      if (doc === null || doc.screen === "lock") {
        this.showNotice(
          this.settings.get().language === "ru"
            ? "Макет конструктора повреждён"
            : "The constructor layout is invalid",
        );
        return false;
      }
      const displays = this.constructorDisplays();
      let target = (output ?? doc.output ?? "").trim().slice(0, 120);
      if (target === "" && displays.length > 0) {
        target = this.constructorActiveDisplay() || displays[0]?.name || "*";
      }
      if (target === "") target = "*";
      doc.output = target === "*" ? undefined : target;
      const serialised = JSON.stringify(doc);
      const settings = this.settings.get();
      const current = effectiveConstructorLayouts(
        settings.constructorLayouts,
        settings.constructorLayoutJson,
        settings.constructorLayoutEnabled,
      );
      const nextMap =
        target === "*"
          ? { "*": serialised }
          : { ...current, [target]: serialised };
      this.constructorLayoutInvalid = false;
      this.settings.set({
        constructorLayoutJson: serialised,
        constructorLayouts: nextMap,
        constructorLayoutEnabled: true,
      });
      try {
        const raw = localStorage.getItem("infinityos.domicile.settings.v2");
        const saved =
          raw === null
            ? null
            : (JSON.parse(raw) as {
                constructorLayoutJson?: unknown;
                constructorLayouts?: unknown;
                constructorLayoutEnabled?: unknown;
              });
        const savedMap =
          saved !== null && saved.constructorLayouts !== null && typeof saved.constructorLayouts === "object"
            ? (saved.constructorLayouts as Record<string, unknown>)
            : {};
        if (
          saved === null ||
          saved.constructorLayoutEnabled !== true ||
          savedMap[target] !== serialised
        ) {
          this.showNotice(
            this.settings.get().language === "ru"
              ? "Макет применён в памяти, но не сохранился — не хватает места в localStorage"
              : "The layout is active in memory but was not saved — localStorage is full",
          );
        }
      } catch {
        // The in-memory layout still works; the notice above is best effort.
      }
      // The settings listener mounts or rejects the layout synchronously.
      return this.constructorLayoutEnabledFor(target === "*" ? undefined : target);
    }
    this.settings.set({
      constructorLayoutEnabled: false,
      constructorLayouts: {},
      constructorLayoutJson: "",
    });
    return this.constructorLayoutMounts.size === 0;
  }

  private constructorDisplays(): ConstructorLiveDisplay[] {
    const list = this.domicile.displays.list ?? [];
    return list.map((display, index) => ({
      name: display.name,
      x: display.x,
      y: display.y,
      width: display.width,
      height: display.height,
      primary: index === 0,
    }));
  }

  private constructorActiveDisplay(): string {
    const active = this.wm.activeDisplay() ?? this.wm.primaryDisplay();
    if (active !== undefined && active !== null) return active.name;
    return this.constructorDisplays()[0]?.name ?? "";
  }

  private constructorLayoutEnabledFor(output?: string): boolean {
    const settings = this.settings.get();
    if (settings.constructorLayoutEnabled !== true) return false;
    const map = effectiveConstructorLayouts(
      settings.constructorLayouts,
      settings.constructorLayoutJson,
      settings.constructorLayoutEnabled,
    );
    if (output === undefined || output.trim() === "") {
      return Object.keys(map).length > 0;
    }
    const key = output.trim();
    return Object.hasOwn(map, key) || Object.hasOwn(map, "*");
  }

  private constructorLayoutMountFor(display?: DisplayLike): ConstructorLayoutMount | null {
    const name = display?.name ?? this.constructorActiveDisplay();
    if (name !== "") {
      const match = this.constructorLayoutMounts.get(name);
      if (match !== undefined) return match;
    }
    const primary = this.constructorLayoutMounts.get("__primary__");
    if (primary !== undefined) return primary;
    if (display !== undefined && display.name !== "") return null;
    return this.constructorLayoutMounts.values().next().value ?? null;
  }

  private constructorLauncherOpenAny(): boolean {
    for (const mount of this.constructorLayoutMounts.values()) {
      if (mount.runtime.isLauncherOpen()) return true;
    }
    return false;
  }

  private closeConstructorOverlays(restoreFocus = false): boolean {
    let closed = false;
    for (const mount of this.constructorLayoutMounts.values()) {
      closed = mount.runtime.closeOverlays(restoreFocus) || closed;
    }
    return closed;
  }

  private openConstructorPopover(kind: string): boolean {
    const active = this.constructorLayoutMountFor();
    if (active?.runtime.openPopoverByKind(kind) === true) return true;
    for (const mount of this.constructorLayoutMounts.values()) {
      if (mount !== active && mount.runtime.openPopoverByKind(kind) === true) return true;
    }
    return false;
  }

  private closeConstructorLauncher(restoreFocus = false): boolean {
    let closed = false;
    for (const mount of this.constructorLayoutMounts.values()) {
      closed = mount.runtime.closeLauncher(restoreFocus) || closed;
    }
    return closed;
  }

  private constructorAppIcon(app: AppRecord): string {
    const text = `${app.icon ?? ""} ${app.key} ${app.name}`.toLowerCase();
    const icons: readonly [RegExp, string][] = [
      [/terminal|foot|console/, "terminal"],
      [/browser|chrome|firefox|web/, "globe"],
      [/file|folder|nautilus/, "folder"],
      [/setting|config/, "settings"],
      [/note|text|editor/, "text"],
      [/calcul|math/, "calculator"],
      [/camera|photo|screenshot/, "camera"],
      [/store|shop|app/, "apps"],
      [/shield|security|vault/, "shield"],
      [/gauge|optimiz|monitor|task/, "gauge"],
      [/play|media|music|video/, "play"],
      [/ai|agent|spark|assistant/, "spark"],
      [/mail|message|chat/, "mail"],
      [/calendar|clock/, "calendar"],
    ];
    for (const [pattern, name] of icons) {
      if (pattern.test(text)) return name;
    }
    return "apps";
  }

  private constructorAppCatalog(): ConstructorLiveApp[] {
    return this.catalog
      .list()
      .filter((app) => this.ruleForApp(app)?.hidden !== true)
      .slice(0, 400)
      .map((app) => ({
        name: app.name,
        icon: this.constructorAppIcon(app),
        hint: app.comment !== "" ? app.comment : app.key,
      }));
  }

  private async readConstructorLayoutFile(): Promise<string> {
    try {
      return await this.readText(CONSTRUCTOR_LAYOUTS_FILE);
    } catch {
      return "";
    }
  }

  private async writeConstructorLayoutFile(json: string): Promise<boolean> {
    try {
      await this.domicile.files.createDir?.(".config/infinityos/domicile");
    } catch {
      // A missing createDir falls through to write(); some SDK builds create
      // parent folders automatically.
    }
    try {
      const result = (await this.domicile.files.write(
        CONSTRUCTOR_LAYOUTS_FILE,
        json,
      )) as { isOk?: () => boolean };
      return typeof result?.isOk === "function" ? result.isOk() : true;
    } catch {
      return false;
    }
  }

  private constructorWeatherWanted(docs: readonly ScDoc[]): boolean {
    for (const doc of docs) {
      let wanted = false;
      walkNodes(doc.root, (node) => {
        if (String(node.props.bind ?? "") === "weather") wanted = true;
      });
      if (wanted) return true;
    }
    return false;
  }

  private ensureConstructorWeather(docs: readonly ScDoc[]): void {
    if (!this.constructorWeatherWanted(docs)) return;
    const cached = this.constructorWeather;
    if (cached !== null && Date.now() - cached.at < 10 * 60_000) return;
    if (this.constructorWeatherPromise !== null) return;
    this.constructorWeatherPromise = (async () => {
      let next = { text: "", icon: "cloud", at: Date.now() };
      try {
        const api = new ShellApi({ run: (argv) => this.runText(argv) });
        const result = await api.get<Record<string, unknown>>("/api/widgets/weather");
        const value = result.ok ? result.value : null;
        const temperature = value === null ? Number.NaN : Number(value.temperature);
        if (Number.isFinite(temperature)) {
          const code = Number(value?.code ?? 0);
          next = {
            text: `${Math.round(temperature)}°`,
            icon:
              code === 0 || code === 1
                ? value?.is_day === false
                  ? "moon"
                  : "sun"
                : code <= 3 || code === 45 || code === 48
                  ? "cloud"
                  : code <= 67 || (code >= 80 && code <= 82)
                    ? "rain"
                    : code <= 77 || (code >= 85 && code <= 86)
                      ? "snow"
                      : "storm",
            at: Date.now(),
          };
        }
      } catch {
        // A missing weather provider leaves the neutral placeholder in place.
      }
      this.constructorWeather = next;
    })().finally(() => {
      this.constructorWeatherPromise = null;
    });
  }

  private constructorLayoutSetValue(node: ScNode, value: number): boolean {
    const bind = String(node.props.bind ?? "");
    if (bind === "volume") {
      this.setVolume(value);
      return true;
    }
    if (bind === "brightness") {
      this.setBrightness(value);
      return true;
    }
    if (bind === "media-position") {
      const duration = this.mediaTrack?.duration ?? 0;
      if (duration <= 0) return false;
      void this.mediaPlayer
        .seek((Math.max(0, Math.min(100, value)) / 100) * duration)
        .then(() => this.refreshStatus());
      return true;
    }
    return false;
  }

  private constructorLayoutWorkArea(display?: DisplayLike): Box | null {
    if (this.settings.get().constructorLayoutEnabled !== true) return null;
    const mount = this.constructorLayoutMountFor(display);
    if (mount === null) return null;
    const target = display ?? mount.display ?? undefined;
    const local = mount.runtime.workArea({
      x: 0,
      y: 0,
      width: target?.width ?? globalThis.innerWidth,
      height: target?.height ?? globalThis.innerHeight,
    });
    return {
      x: (target?.x ?? 0) + local.x,
      y: (target?.y ?? 0) + local.y,
      width: local.width,
      height: local.height,
    };
  }

  private invalidateMeasuredWorkArea(): void {
    this.workAreaChromeCache.clear();
    this.workAreaChromeGeneration += 1;
  }

  /**
   * A real panel/dock rectangle. `undefined` means the element is translated
   * off-screen (auto-hidden), while `null` means it is expected but has no
   * usable box yet, so the caller should use the settings fallback.
   */
  private renderedChromeRect(element: HTMLElement, area: Box): Box | undefined | null {
    if (!element.isConnected) return null;
    const rect = element.getBoundingClientRect();
    if (
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return null;
    }
    const visible =
      rect.right > area.x &&
      rect.left < area.x + area.width &&
      rect.bottom > area.y &&
      rect.top < area.y + area.height;
    return visible
      ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
      : undefined;
  }

  /** True when a design pack removes an element from layout entirely. */
  private elementDisplayNone(element: HTMLElement): boolean {
    if (typeof globalThis.getComputedStyle !== "function") return false;
    try {
      return globalThis.getComputedStyle(element).display === "none";
    } catch {
      return false;
    }
  }

  /**
   * Measure the panel and dock the shell actually painted for a display.
   * The rectangles are cached per display and invalidated whenever the chrome
   * is rebuilt, a monitor changes, or the viewport resizes.
   */
  private measureWorkAreaChrome(display?: DisplayLike): WorkAreaChrome | null {
    const settings = this.settings.get();
    const displays = this.domicile.displays.list ?? [];
    const target = display ?? displays[0];
    const area: Box =
      target === undefined
        ? {
            x: 0,
            y: 0,
            width: globalThis.innerWidth,
            height: globalThis.innerHeight,
          }
        : { x: target.x, y: target.y, width: target.width, height: target.height };
    const minimal = settings.shellDesign === "minimal-ring";
    const name = target?.name;
    const chrome: WorkAreaChrome = {};

    const panels = [...this.panelLayer.querySelectorAll<HTMLElement>(".panel")];
    if (panels.length === 0) {
      // The first layout can run before renderPanels(); use settings until the
      // next frame instead of reporting a chrome-less work area.
      if (!minimal) return null;
    } else {
      const panel =
        name === undefined
          ? panels[0]
          : panels.find((element) => element.dataset.display === name);
      if (panel === undefined) return null;
      if (
        !minimal &&
        !panel.classList.contains("panel-auto-hide")
      ) {
        const rect = this.renderedChromeRect(panel, area);
        if (rect === null || rect === undefined) chrome.panel = null;
        else chrome.panel = rect;
      }
    }

    if (!minimal && settings.dock !== "off") {
      const docks = [...this.dockLayer.querySelectorAll<HTMLElement>(".dock")];
      if (docks.length === 0) return null;
      const dock =
        name === undefined
          ? docks[0]
          : docks.find((element) => element.dataset.display === name);
      // Some packs (Windows 11) hide the floating dock entirely and move the
      // running apps into the bottom panel. There is no dock strip to reserve.
      if (
        dock !== undefined &&
        !this.elementDisplayNone(this.dockLayer) &&
        !this.elementDisplayNone(dock)
      ) {
        if (settings.dockAutoHide) {
          // An auto-hidden dock is an overlay: it never reserves work area,
          // even while the pointer reveals it.
        } else if (
          dock.classList.contains("dock-auto-hide") &&
          !dock.classList.contains("dock-visible")
        ) {
          // A smart-hidden dock is translated off-screen. Report it as
          // unmeasured so this layout uses the settings fallback; the retry
          // below re-runs once renderDock has restored its home position.
          chrome.dock = null;
        } else {
          const rect = this.renderedChromeRect(dock, area);
          if (rect === null || rect === undefined) chrome.dock = null;
          else chrome.dock = rect;
        }
      }
    }
    return chrome;
  }

  private measuredWorkAreaChrome(display?: DisplayLike): WorkAreaChrome | null {
    const key = display?.name ?? "__primary__";
    const cached = this.workAreaChromeCache.has(key);
    if (cached) {
      const chrome = this.workAreaChromeCache.get(key) ?? null;
      if (chrome === null || chrome.panel === null || chrome.dock === null) {
        this.scheduleMeasuredWorkAreaRetry();
      }
      return chrome;
    }
    const chrome = this.measureWorkAreaChrome(display);
    this.workAreaChromeCache.set(key, chrome);
    if (chrome === null || chrome.panel === null || chrome.dock === null) {
      this.scheduleMeasuredWorkAreaRetry();
    }
    return chrome;
  }

  /**
   * If the first paint has not produced a panel/dock rect yet, retry once on
   * the next frame so maximized windows re-fit to the real chrome geometry.
   */
  private scheduleMeasuredWorkAreaRetry(): void {
    if (this.destroyed) return;
    const generation = this.workAreaChromeGeneration;
    if (this.workAreaChromeRetryGeneration === generation) return;
    this.workAreaChromeRetryGeneration = generation;
    if (this.workAreaChromeRaf !== undefined) return;
    this.workAreaChromeRaf = window.requestAnimationFrame(() => {
      this.workAreaChromeRaf = undefined;
      if (this.destroyed) return;
      this.workAreaChromeCache.clear();
      this.wm.applyLayout();
    });
  }

  private constructorLiveSnapshot(): ConstructorLiveSnapshot {
    return {
      volume: this.status.volume,
      muted: this.status.muted,
      brightness: this.status.brightness,
      battery: this.status.battery,
      charging: this.status.charging,
      wifi: this.status.wifi,
      network: this.status.network,
      bluetooth: this.status.bluetooth,
      mediaTitle: this.status.media?.title ?? "",
      mediaPlaying: this.status.media?.playing ?? false,
      mediaPosition: this.mediaTrack?.position ?? 0,
      mediaDuration: this.mediaTrack?.duration ?? 0,
      notifications: this.domicile.notifications.list?.length ?? 0,
      activeTitle:
        this.wm.focusedKey === undefined
          ? ""
          : this.wm.windows.get(this.wm.focusedKey)?.title ?? "",
      dnd: this.settings.get().notificationDoNotDisturb,
      nightLight: this.nightLight,
      workspace: this.wm.activeWorkspace,
      weather: this.constructorWeather?.text ?? "",
      weatherIcon: this.constructorWeather?.icon ?? "cloud",
    };
  }

  private constructorLayoutAction(action: string, node: ScNode): boolean {
    switch (action) {
      case "openSettings":
        this.openCustomization();
        return true;
      case "openApp": {
        const name = String(node.props.app || node.text || node.name).trim().toLowerCase();
        if (name === "") {
          this.showNotice(
            this.settings.get().language === "ru"
              ? "У кнопки приложения нет имени"
              : "The application button has no name",
          );
          return true;
        }
        if (name === "настройки" || name === "settings") {
          this.openCustomization();
          return true;
        }
        if (name === "помощник" || name === "assistant" || name === "ai") {
          this.openMiniAgent();
          return true;
        }
        if (name === "заметки" || name === "notes") {
          this.openNotesApp("notes");
          return true;
        }
        if (name === "календарь" || name === "calendar") {
          this.togglePopover("calendar");
          return true;
        }
        if (name === "музыка" || name === "music") {
          if (this.openConstructorPopover("media")) return true;
          this.toggleNotch("media");
          return true;
        }
        const aliases: Record<string, string> = {
          файлы: "files",
          терминал: "terminal",
          браузер: "browser",
          фото: "photos",
          почта: "mail",
          погода: "weather",
          калькулятор: "calculator",
          магазин: "store",
          загрузки: "downloads",
          монитор: "monitor",
          безопасность: "security",
          инструменты: "tools",
          переводчик: "translator",
          докер: "docker",
          снимки: "snapshots",
          пароли: "vault",
          оптимизация: "optimizer",
          сервис: "service",
          "веб-приложения": "webapps",
        };
        const wanted = aliases[name] ?? name;
        const app = this.catalog
          .list()
          .find((entry) => {
            const key = entry.key.toLowerCase();
            const id = entry.id?.toLowerCase() ?? "";
            const label = entry.name.toLowerCase();
            return (
              key === wanted ||
              key.endsWith(`-${wanted}`) ||
              id === wanted ||
              id.includes(wanted) ||
              label === wanted ||
              label.includes(wanted)
            );
          });
        if (app === undefined) {
          this.showNotice(
            this.settings.get().language === "ru"
              ? `Приложение «${node.name}» не найдено`
              : `Application “${node.name}” not found`,
          );
          return true;
        }
        this.launchOrFocus(app);
        return true;
      }
      case "openLauncher":
        this.openLauncher();
        return true;
      case "lock":
        this.domicile.session.lock();
        return true;
      case "restart":
        void this.confirmPower("power.restart", "power.restartConfirm", ["domicile", "reboot"]);
        return true;
      case "power":
        void this.confirmPower("power.shutdown", "power.shutdownConfirm", [
          "domicile",
          "power-off",
        ]);
        return true;
      case "screenshot":
        void this.takeScreenshot(false);
        return true;
      case "toggleTheme": {
        this.toggleTheme();
        return true;
      }
      case "toggleWifi":
        void this.runText(["nmcli", "radio", "wifi", this.status.wifi ? "off" : "on"], 8)
          .then(() => this.refreshStatus(true))
          .catch(() => this.showNotice("Wi-Fi"));
        return true;
      case "toggleBluetooth":
        void this.runText(
          [
            "sh",
            "-c",
            `rfkill unblock bluetooth 2>/dev/null; bluetoothctl power ${this.status.bluetooth ? "off" : "on"}`,
          ],
          10,
        )
          .then(() => this.refreshStatus(true))
          .catch(() => this.showNotice("Bluetooth"));
        return true;
      case "toggleDnd": {
        const settings = this.settings.get();
        this.settings.set({
          notificationDoNotDisturb: !settings.notificationDoNotDisturb,
        });
        return true;
      }
      case "toggleNightLight": {
        this.nightLight = !this.nightLight;
        void this.domicile.displays.setColorTemperature?.(this.nightLight ? 4000 : 6500);
        return true;
      }
      case "mediaPlay":
        this.mediaControl("toggle");
        return true;
      case "mediaNext":
        this.mediaControl("next");
        return true;
      case "mediaPrev":
        this.mediaControl("prev");
        return true;
      default:
        return false;
    }
  }

  private constructorLiveBridge(): ConstructorLiveBridge {
    return {
      action: (action, node) => this.constructorLayoutAction(action, node),
      snapshot: () => this.constructorLiveSnapshot(),
      language: () => this.settings.get().language,
      notify: (message) => this.showNotice(message),
      isEnabled: (output) => this.constructorLayoutEnabledFor(output),
      onLauncherOpened: () => this.onConstructorLauncherOpened(),
      onLauncherClosed: () => this.onConstructorLauncherClosed(),
      setValue: (node, value) => this.constructorLayoutSetValue(node, value),
      apply: (json, enabled, output) => this.setLiveConstructorLayout(json, enabled, output),
      displays: () => this.constructorDisplays(),
      activeDisplay: () => this.constructorActiveDisplay(),
      apps: () => this.constructorAppCatalog(),
      loadLayouts: () => this.readConstructorLayoutFile(),
      saveLayouts: (json) => this.writeConstructorLayoutFile(json),
    };
  }

  private applyConstructorLayout(settings: Settings): void {
    const displays = this.constructorDisplays();
    const displaysKey = displays
      .map(
        (display) =>
          `${display.name}:${display.x}:${display.y}:${display.width}:${display.height}`,
      )
      .join("|");
    const map = effectiveConstructorLayouts(
      settings.constructorLayouts,
      settings.constructorLayoutJson,
      settings.constructorLayoutEnabled,
    );
    const enabled = settings.constructorLayoutEnabled === true && Object.keys(map).length > 0;
    // Most settings changes leave the layout alone. Compare object references
    // (SettingsStore.set preserves them) so sliders and theme edits do not
    // reparse and rebuild every 500 KB document on each input event.
    if (
      enabled &&
      this.constructorLayoutMapRef === settings.constructorLayouts &&
      this.constructorLayoutKey === settings.constructorLayoutJson &&
      this.constructorLayoutDisplaysKey === displaysKey &&
      this.constructorLayoutMounts.size > 0
    ) {
      this.desktop.classList.add("constructor-layout-active");
      return;
    }
    this.constructorLayoutDisplaysKey = displaysKey;
    let emptyLayout = false;
    let invalidLayout = false;
    const valid: Record<string, string> = {};
    if (enabled) {
      for (const [key, json] of Object.entries(map)) {
        let doc: ScDoc | null = null;
        try {
          doc = sanitiseDoc(JSON.parse(json) as unknown);
        } catch {
          doc = null;
        }
        if (doc !== null && doc.screen === "lock") doc = null;
        if (
          doc !== null &&
          !doc.root.children.some((child) => child.hidden !== true && child.type !== "popover")
        ) {
          doc = null;
          emptyLayout = true;
        }
        if (doc !== null && nodeCount(doc.root) > 3000) doc = null;
        if (doc === null) {
          invalidLayout = true;
          continue;
        }
        valid[key] = json;
      }
    }
    const resolved = resolveDisplayLayouts(valid, displays);
    if (!enabled || resolved.length === 0) {
      const hadLayouts = this.constructorLayoutMounts.size > 0;
      this.unmountConstructorMounts();
      this.constructorLayoutKey = "";
      this.constructorLayoutMapRef = settings.constructorLayouts;
      if (!enabled) {
        this.constructorLayoutInvalid = false;
      } else if (!this.constructorLayoutInvalid && (emptyLayout || invalidLayout)) {
        this.constructorLayoutInvalid = true;
        this.showNotice(
          this.settings.get().language === "ru"
            ? emptyLayout
              ? "В макете нет видимых зон — добавьте панель, док или лаунчер"
              : "Макет конструктора повреждён — возвращена стандартная оболочка"
            : emptyLayout
              ? "The layout has no visible zones — add a panel, dock or launcher"
              : "The constructor layout is invalid — the native shell was restored",
        );
      }
      this.desktop.classList.remove("constructor-layout-active");
      this.syncConstructorNativeChrome();
      if (hadLayouts) window.dispatchEvent(new CustomEvent("infinity-live-layout-changed"));
      return;
    }
    this.constructorLayoutInvalid = false;
    this.constructorLayoutKey = settings.constructorLayoutJson;
    this.constructorLayoutMapRef = settings.constructorLayouts;
    const wanted = new Set<string>();
    for (const entry of resolved) {
      const mountKey = entry.display?.name ?? "__primary__";
      wanted.add(mountKey);
      const existing = this.constructorLayoutMounts.get(mountKey);
      if (
        existing !== undefined &&
        existing.key === entry.key &&
        existing.json === entry.json &&
        existing.display?.width === entry.display?.width &&
        existing.display?.height === entry.display?.height &&
        existing.display?.x === entry.display?.x &&
        existing.display?.y === entry.display?.y
      ) {
        continue;
      }
      if (existing !== undefined) this.unmountConstructorMount(existing);
      try {
        this.constructorLayoutMounts.set(
          mountKey,
          this.mountConstructorLayout(entry.key, entry.json, entry.display, entry.doc),
        );
      } catch (error) {
        console.error("infinity-domicile: live constructor layout failed", error);
        this.unmountConstructorMounts();
        this.constructorLayoutKey = "";
        const firstFailure = !this.constructorLayoutInvalid;
        this.constructorLayoutInvalid = true;
        this.desktop.classList.remove("constructor-layout-active");
        this.syncConstructorNativeChrome();
        if (firstFailure) {
          this.showNotice(
            this.settings.get().language === "ru"
              ? "Макет конструктора не удалось отрисовать — возвращена стандартная оболочка"
              : "The constructor layout could not be rendered — the native shell was restored",
          );
        }
        window.dispatchEvent(new CustomEvent("infinity-live-layout-changed"));
        return;
      }
    }
    for (const [mountKey, mount] of [...this.constructorLayoutMounts.entries()]) {
      if (wanted.has(mountKey)) continue;
      this.unmountConstructorMount(mount);
    }
    this.desktop.classList.toggle("constructor-layout-active", this.constructorLayoutMounts.size > 0);
    this.syncConstructorNativeChrome();
    this.ensureConstructorWeather(resolved.map((entry) => entry.doc));
    window.dispatchEvent(new CustomEvent("infinity-live-layout-changed"));
  }

  private mountConstructorLayout(
    key: string,
    json: string,
    display: ConstructorLiveDisplay | null,
    doc: ScDoc,
  ): ConstructorLayoutMount {
    const host = h("div", {
      class: `constructor-layout-layer${display === null ? "" : " constructor-layout-mount"} is-active`,
      dataset: { display: display?.name ?? "" },
    });
    const popoverHost = h("div", {
      class: `constructor-popover-layer${display === null ? "" : " constructor-layout-mount"}`,
    });
    const launcherHost = h("div", {
      class: `constructor-launcher-layer${display === null ? "" : " constructor-layout-mount"}`,
    });
    if (display !== null) {
      for (const element of [host, popoverHost, launcherHost]) {
        element.style.left = `${display.x}px`;
        element.style.top = `${display.y}px`;
        element.style.width = `${display.width}px`;
        element.style.height = `${display.height}px`;
      }
    }
    this.constructorLayoutLayer.append(host);
    this.constructorPopoverLayer.append(popoverHost);
    this.constructorLauncherLayer.append(launcherHost);
    const runtime = new ConstructorLiveLayout({
      host,
      popoverHost,
      launcherHost,
      bridge: this.constructorLiveBridge(),
      viewport:
        display === null
          ? undefined
          : {
              x: display.x,
              y: display.y,
              width: display.width,
              height: display.height,
            },
    });
    runtime.mount(doc);
    return { key, json, display, host, popoverHost, launcherHost, runtime };
  }

  private unmountConstructorMount(mount: ConstructorLayoutMount): void {
    mount.runtime.unmount();
    mount.host.remove();
    mount.popoverHost.remove();
    mount.launcherHost.remove();
    for (const [key, value] of [...this.constructorLayoutMounts.entries()]) {
      if (value === mount) this.constructorLayoutMounts.delete(key);
    }
  }

  private unmountConstructorMounts(): void {
    for (const mount of [...this.constructorLayoutMounts.values()]) {
      mount.runtime.unmount();
      mount.host.remove();
      mount.popoverHost.remove();
      mount.launcherHost.remove();
    }
    this.constructorLayoutMounts.clear();
    this.constructorLayoutLayer.replaceChildren();
    this.constructorPopoverLayer.replaceChildren();
    this.constructorLauncherLayer.replaceChildren();
  }

  /**
   * Hide the native panel/dock only on outputs that have a live constructor
   * layout. A laptop display with a custom layout must not blank the panel on
   * an external monitor that still uses the native shell.
   */
  private syncConstructorNativeChrome(): void {
    const all = this.constructorDisplays().length === 0;
    const names = new Set<string>();
    for (const mount of this.constructorLayoutMounts.values()) {
      if (mount.display === null) names.add("*");
      else names.add(mount.display.name);
    }
    const managed = (name: string | undefined): boolean =>
      names.has("*") || (name !== undefined && names.has(name)) || (all && names.size > 0);
    for (const slot of this.panelLayer.querySelectorAll<HTMLElement>(".panel-slot")) {
      if (managed(slot.dataset.display)) slot.dataset.constructorManaged = "true";
      else delete slot.dataset.constructorManaged;
    }
    for (const dock of this.dockLayer.querySelectorAll<HTMLElement>(".dock")) {
      if (managed(dock.dataset.display)) dock.dataset.constructorManaged = "true";
      else delete dock.dataset.constructorManaged;
    }
    for (const dock of this.extraDockLayer.querySelectorAll<HTMLElement>(".dock")) {
      if (managed(dock.dataset.display)) dock.dataset.constructorManaged = "true";
      else delete dock.dataset.constructorManaged;
    }
  }

  private applySettings(): void {
    this.invalidateMeasuredWorkArea();
    const settings = this.settings.get();
    // Shrinking the workspace count in Settings must not strand windows or
    // leave activeWorkspace past the last tab.
    this.wm.setWorkspaceCount(settings.workspaces);
    this.i18n.setLanguage(settings.language);
    // Low-cost live/NVIDIA path: drop every backdrop readback and decorative
    // animation while keeping the layout, colours and icons.  A user who
    // turned animations/reduced motion off gets the same opaque fast path.
    const performanceMode =
      this.performanceMode ||
      !settings.animations ||
      settings.reducedMotion ||
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    this.desktop.classList.toggle("performance-mode", performanceMode);
    this.animations.setPerformanceMode(performanceMode);
    // Keep an explicit diagnostic marker on the document too; outer overlays
    // and page-level styles follow the same decision as the desktop.
    document.documentElement.classList.toggle("performance-mode", performanceMode);
    this.animations.applySettings(settings);
    this.sounds.applySettings(settings);
    if (settings.shaderEffects && !performanceMode && !this.shaderEffectsWasEnabled) {
      this.shaderEffects.retry();
    }
    this.shaderEffectsWasEnabled = settings.shaderEffects && !performanceMode;
    if (settings.shaderEffects && !performanceMode) {
      void this.shaderEffects.register().then(() => {
        this.applyShaderSurfaces();
        if (this.wm.overview) this.applyOverviewDepth(true);
      });
    }
    this.applyShaderSurfaces();
    this.wm.refreshTitlebarButtons();
    this.wm.refreshWindowChrome();
    this.portalDialogs.setLanguage(settings.language);
    const root = this.desktop;
    const hasComponentDesign = this.hasMixedDesign(settings);
    // Legacy configs can still say "custom" while a whole pack is active. A
    // fixed pack owns its palette; an adaptive pack keeps only the lightness.
    const forcedTheme = this.forcedDesignAppearance(settings);
    const customTheme = settings.themeMode === "custom" && forcedTheme === undefined;
    const wallpaper = this.autoWallpaperPaletteFor(settings);
    const designAccent = this.designPackAccent(settings);
    const usingDesignAccent =
      wallpaper === undefined && !customTheme && designAccent !== undefined;
    const accent =
      wallpaper?.accent ??
      (customTheme ? settings.customTheme.accent : designAccent ?? settings.accent);
    const lightTheme =
      forcedTheme === "light" ||
      settings.themeMode === "light" ||
      (settings.themeMode === "auto" && this.theme === "light");
    // The default #7aa2ff is only 2.3:1 on the light surface.  Darken the
    // shell accent in light mode; custom themes and fixed packs already own
    // their palette, so keep their advertised swatch untouched.
    const uiAccent =
      lightTheme && !customTheme && !usingDesignAccent ? shade(accent, 0.72) : accent;
    this.shellAccent = uiAccent;
    root.dataset.autoTheme = settings.autoThemeFromWallpaper ? "true" : "false";
    applyShellDesign(root, hasComponentDesign ? "domicile" : settings.shellDesign);
    if (settings.shellDesign !== this.inspectorDesignScope) {
      this.inspectorDesignScope = settings.shellDesign;
      setInspectorScope(settings.shellDesign);
      applyInspectorStyles();
    }
    if (wallpaper === undefined) {
      root.style.removeProperty("--wallpaper-accent");
      root.style.removeProperty("--wallpaper-tint");
    } else {
      root.style.setProperty("--wallpaper-accent", wallpaper.accent);
      root.style.setProperty("--wallpaper-tint", wallpaper.tint);
    }
    root.style.setProperty("--font", settings.fontFamily);
    document.documentElement.style.setProperty("--font", settings.fontFamily);
    root.style.setProperty("--accent", uiAccent, customTheme ? "important" : "");
    root.style.setProperty("--accent-soft", hexToRgba(uiAccent, 0.18), customTheme ? "important" : "");
    root.style.setProperty("--accent-softer", hexToRgba(uiAccent, 0.08), customTheme ? "important" : "");
    root.style.setProperty("--panel-opacity", String(settings.panelOpacity));
    root.style.setProperty("--panel-blur", `${settings.panelBlur}px`);
    root.style.setProperty("--panel-saturate", String(settings.panelSaturation));
    root.style.setProperty("--panel-shadow-alpha", (0.24 * (settings.panelShadowStrength / 100)).toFixed(3));
    root.style.setProperty("--panel-glass-tint", hexToRgba(accent, 0.12 * settings.panelOpacity));
    root.style.setProperty(
      "--panel-glass-highlight",
      `rgba(255, 255, 255, ${(0.3 * settings.panelOpacity).toFixed(3)})`,
    );
    root.style.setProperty(
      "--panel-glass-edge",
      `rgba(255, 255, 255, ${(0.22 * settings.panelOpacity).toFixed(3)})`,
    );
    root.style.setProperty("--panel-radius", `${settings.panelRadius}px`);
    root.style.setProperty("--panel-height", `${settings.panelHeight}px`);
    root.style.setProperty("--panel-side-width", `${settings.panelSideWidth}px`);
    root.style.setProperty("--dock-size", `${settings.dockSize}px`);
    const dockOffset = Math.max(0, settings.dockOffset);
    root.style.setProperty("--dock-offset", `${dockOffset}px`);
    // Bottom overlays sit above the dock with a 24 px breathing room.
    root.style.setProperty(
      "--dock-clearance",
      `${dockOffset + settings.dockSize + 24}px`,
    );
    root.style.setProperty("--dock-opacity", String(settings.dockOpacity));
    this.dockEqualizer.configure({
      bars: settings.dockEqualizerBars,
      height: settings.dockEqualizerHeight,
      opacity: settings.dockEqualizerOpacity,
    });
    if (this.mediaTrack !== undefined) {
      // Toggling the setting must take effect now, not after the next media
      // poll (which can be several seconds away while paused).
      this.dockEqualizer.update(
        this.mediaTrack,
        settings.dockEqualizer && settings.dock !== "off",
      );
    }
    root.style.setProperty("--dock-radius", `${settings.dockRadius}px`);
    root.style.setProperty("--gaps", `${settings.gaps}px`);
    root.style.setProperty("--window-radius", `${settings.windowRadius}px`);
    root.style.setProperty("--window-opacity", String(settings.windowOpacity));
    root.style.setProperty("--window-blur", `${settings.windowBlur}px`);
    root.style.setProperty("--window-border", `${settings.windowBorderWidth}px`);
    root.style.setProperty("--inactive-dim", String(settings.inactiveDim / 100));
    root.style.setProperty("--inactive-blur", `${settings.inactiveBlur}px`);
    root.style.setProperty("--inactive-saturate", String(settings.inactiveDesaturate / 100));
    root.classList.toggle(
      "has-inactive-effect",
      settings.inactiveDim > 0 || settings.inactiveBlur > 0 || settings.inactiveDesaturate > 0,
    );
    root.style.setProperty("--active-border", `${settings.activeBorder}px`);
    root.style.setProperty("--titlebar-height", `${settings.titlebarHeight}px`);
    root.style.setProperty("--wallpaper-dim", `${settings.wallpaperDim}%`);
    root.style.setProperty("--launcher-width", `${settings.launcherWidth}px`);
    root.style.setProperty("--launcher-columns", String(settings.launcherColumns));
    root.style.setProperty("--launcher-icon", `${settings.launcherIconSize}px`);
    root.style.setProperty("--launcher-opacity", String(settings.launcherOpacity));
    root.style.setProperty("--launcher-blur", `${settings.launcherBlur}px`);
    root.style.setProperty("--notification-timeout", `${settings.notificationTimeout}s`);
    root.style.setProperty("--lock-blur", `${settings.lockBlur}px`);
    root.style.setProperty("--window-anim-duration", `${settings.windowAnimationDuration}ms`);
    root.style.setProperty(
      "--window-anim-easing",
      settings.windowAnimationEasing === "linear"
        ? "linear"
        : settings.windowAnimationEasing === "snappy"
          ? "cubic-bezier(0.2, 0, 0, 1)"
          : settings.windowAnimationEasing === "bounce"
            ? "cubic-bezier(0.34, 1.56, 0.64, 1)"
            : "cubic-bezier(0.2, 0.8, 0.2, 1)",
    );
    root.style.setProperty("--cursor-color", settings.cursorEffectColor);
    root.style.setProperty("--cursor-size", `${settings.cursorEffectSize}px`);
    const manual = new Set(settings.manualUi);
    root.dataset.manualUi = [...manual].join(" ");
    const manualVars: [string, string, string][] = [
      ["panelHeight", "--panel-height", `${settings.panelHeight}px`],
      ["panelSideWidth", "--panel-side-width", `${settings.panelSideWidth}px`],
      ["panelOpacity", "--panel-opacity", String(settings.panelOpacity)],
      ["panelBlur", "--panel-blur", `${settings.panelBlur}px`],
      ["panelRadius", "--panel-radius", `${settings.panelRadius}px`],
      ["dockSize", "--dock-size", `${settings.dockSize}px`],
      ["dockOpacity", "--dock-opacity", String(settings.dockOpacity)],
      ["dockRadius", "--dock-radius", `${settings.dockRadius}px`],
      ["windowRadius", "--window-radius", `${settings.windowRadius}px`],
      ["windowOpacity", "--window-opacity", String(settings.windowOpacity)],
      ["windowBlur", "--window-blur", `${settings.windowBlur}px`],
      ["windowBorderWidth", "--window-border", `${settings.windowBorderWidth}px`],
      ["activeBorder", "--active-border", `${settings.activeBorder}px`],
      ["titlebarHeight", "--titlebar-height", `${settings.titlebarHeight}px`],
      ["launcherWidth", "--launcher-width", `${settings.launcherWidth}px`],
      ["launcherColumns", "--launcher-columns", String(settings.launcherColumns)],
      ["launcherIconSize", "--launcher-icon", `${settings.launcherIconSize}px`],
      ["launcherOpacity", "--launcher-opacity", String(settings.launcherOpacity)],
      ["launcherBlur", "--launcher-blur", `${settings.launcherBlur}px`],
      ["gaps", "--gaps", `${settings.gaps}px`],
    ];
    for (const [key, variable, value] of manualVars) {
      root.style.removeProperty(variable);
      root.style.setProperty(variable, value, manual.has(key) ? "important" : "");
    }
    const manualMirrors: [string, string][] = [
      ["--manual-panel-height", `${settings.panelHeight}px`],
      ["--manual-panel-side-width", `${settings.panelSideWidth}px`],
      ["--manual-panel-radius", `${settings.panelRadius}px`],
      ["--manual-panel-blur", `${settings.panelBlur}px`],
      ["--manual-panel-opacity", String(settings.panelOpacity)],
      ["--manual-dock-size", `${settings.dockSize}px`],
      ["--manual-dock-radius", `${settings.dockRadius}px`],
      ["--manual-dock-opacity", String(settings.dockOpacity)],
      ["--manual-window-radius", `${settings.windowRadius}px`],
      ["--manual-window-border", `${settings.windowBorderWidth}px`],
      ["--manual-window-blur", `${settings.windowBlur}px`],
      ["--manual-window-opacity", String(settings.windowOpacity)],
      ["--manual-titlebar-height", `${settings.titlebarHeight}px`],
      ["--manual-launcher-width", `${settings.launcherWidth}px`],
      ["--manual-launcher-columns", String(settings.launcherColumns)],
      ["--manual-launcher-icon", `${settings.launcherIconSize}px`],
      ["--manual-launcher-blur", `${settings.launcherBlur}px`],
      ["--manual-launcher-opacity", String(settings.launcherOpacity)],
      ["--manual-gaps", `${settings.gaps}px`],
    ];
    for (const [variable, value] of manualMirrors) {
      root.style.setProperty(variable, value, "important");
    }
    root.dataset.wallpaper = settings.wallpaper;
    root.dataset.wallpaperCustom = settings.wallpaperCustom ? "true" : "false";
    root.dataset.panel = effectivePanelPosition(settings);
    root.style.setProperty("--popover-max-width", `${settings.popoverMaxWidth}px`);
    root.style.setProperty("--popover-max-height", `${settings.popoverMaxHeight}px`);
    root.style.setProperty("--popover-radius", `${settings.popoverRadius}px`);
    root.style.setProperty("--popover-opacity", `${settings.popoverOpacity}%`);
    root.style.setProperty("--popover-blur", `${settings.popoverBlur}px`);
    root.style.setProperty("--popover-saturate", String(settings.popoverSaturation));
    root.style.setProperty("--popover-tint", settings.popoverTint);
    root.style.setProperty("--popover-offset-x", `${settings.popoverOffsetX}px`);
    root.style.setProperty("--popover-offset-y", `${settings.popoverOffsetY}px`);
    root.style.setProperty("--popover-anim-duration", `${settings.popoverAnimationDuration}ms`);
    root.style.setProperty("--popover-border-width", `${settings.popoverBorderWidth}px`);
    root.style.setProperty("--popover-border-color", settings.popoverBorderColor);
    root.style.setProperty("--popover-shadow", String(settings.popoverShadow / 100));
    root.style.setProperty("--popover-gap", `${settings.popoverGap}px`);
    root.dataset.iconPack = settings.iconPack;
    this.applyWallpaper(settings);
    root.dataset.dock = settings.dock;
    root.dataset.launcher = settings.launcherStyle;
    root.dataset.notifications = settings.notificationPosition;
    root.dataset.osd = settings.osdPosition;
    root.dataset.titlebar = settings.titlebarStyle;
    root.classList.toggle(
      "no-animations",
      !settings.animations ||
        settings.reducedMotion ||
        globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
    );
    root.classList.toggle("no-wallpaper-animation", !settings.wallpaperAnimated || settings.reducedMotion);
    const effectivePanelDesign =
      settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
    const manualPanel =
      effectivePanelDesign === "domicile" || effectivePanelDesign === "blank";
    root.dataset.manualPanel = manualPanel ? "true" : "false";
    root.dataset.win11Menu = settings.win11MenuLeft ? "left" : "center";
    root.classList.toggle("panel-no-shadow", manualPanel && !settings.panelShadow);
    root.classList.toggle(
      "panel-liquid-glass",
      manualPanel && settings.panelLiquidGlass,
    );
    root.classList.toggle("panel-no-border", manualPanel && !settings.panelBorder);
    root.classList.toggle(
      "panel-clear",
      manualPanel && settings.panelOpacity <= 0.001,
    );
    root.classList.toggle("panel-popover-merge", settings.panelPopoverMerge);
    root.classList.toggle("popover-custom", settings.popoverCustom);
    root.classList.toggle("popover-no-animation", !settings.popoverAnimation);
    const focusRingOff = !settings.inputFocusRing;
    root.classList.toggle("no-input-focus-ring", focusRingOff);
    // Dialogs and file pickers can be portaled outside .desktop, so keep the
    // flag on <html> where the stylesheet expects it (and on the desktop for
    // compatibility with older selectors).
    document.documentElement.classList.toggle("no-input-focus-ring", focusRingOff);
    root.classList.toggle("panel-hover-popovers", settings.panelHoverPopovers);
    root.classList.toggle("window-no-shadow", !settings.windowShadow);
    root.classList.toggle("windows-over-bars", settings.windowsOverBars);
    root.classList.toggle("dock-no-magnify", !settings.dockMagnify);
    root.classList.toggle("dock-auto-hide", settings.dockAutoHide);
      root.classList.toggle("clock-centered", settings.panelClockCentered);
      root.classList.toggle("has-border-gradient", customTheme && settings.customTheme.borderGradient.trim() !== "");
    if (customTheme) {
      const theme = settings.customTheme;
      root.style.setProperty("--surface", theme.surface);
      root.style.setProperty("--surface-strong", theme.surfaceStrong);
      root.style.setProperty("--surface-soft", theme.surfaceSoft);
      root.style.setProperty("--text", theme.text);
      root.style.setProperty("--text-dim", theme.textDim);
      root.style.setProperty("--text-faint", hexToRgba(theme.text, 0.52));
      root.style.setProperty("--border", hexToRgba(theme.border, 0.7));
      root.style.setProperty("--border-strong", theme.borderStrong);
      root.style.setProperty("--panel-color", theme.panel);
      root.style.setProperty("--dock-color", theme.dock);
      root.style.setProperty("--window-color", theme.window);
      root.style.setProperty("--launcher-color", theme.launcher);
      root.style.setProperty("--custom-panel-color", theme.panel, "important");
      root.style.setProperty("--custom-dock-color", theme.dock, "important");
      root.style.setProperty("--custom-window-color", theme.window, "important");
      root.style.setProperty("--custom-launcher-color", theme.launcher, "important");
      root.style.setProperty("--custom-popover-color", theme.popover, "important");
      root.style.setProperty("--custom-text", theme.text, "important");
      root.style.setProperty("--custom-text-dim", theme.textDim, "important");
      root.style.setProperty("--custom-border", theme.border, "important");
      root.style.setProperty("--custom-border-strong", theme.borderStrong, "important");
      root.style.setProperty("--custom-surface", theme.surface, "important");
      root.style.setProperty("--custom-accent", theme.accent, "important");
      const gradients: readonly [string, string][] = [
        ["--panel-bg", theme.panelGradient],
        ["--dock-bg", theme.dockGradient],
        ["--window-bg", theme.windowGradient],
        ["--launcher-bg", theme.launcherGradient],
        ["--border-gradient", theme.borderGradient],
        ["--custom-panel-bg", theme.panelGradient],
        ["--custom-dock-bg", theme.dockGradient],
        ["--custom-window-bg", theme.windowGradient],
        ["--custom-launcher-bg", theme.launcherGradient],
        ["--custom-popover-bg", theme.popoverGradient],
      ];
      for (const [key, value] of gradients) {
        if (value.trim() === "") root.style.removeProperty(key);
        else root.style.setProperty(key, value);
      }
      root.style.setProperty("--surface-hover", hexToRgba(theme.text, 0.07));
      // An explicit wallpaper is a user choice; the custom theme paints the
      // backdrop only when no wallpaper was chosen.
      if (!settings.wallpaperCustom) {
        this.setWallpaperBackground("");
        this.desktop.classList.remove("has-image-wallpaper");
      }
      root.style.setProperty("--glass", hexToRgba(theme.surface, 0.8));
      root.style.setProperty("--glass-strong", hexToRgba(theme.surface, 0.94));
      root.style.setProperty("--scrim", hexToRgba(theme.background, 0.55));
      root.style.setProperty("--shadow", "0 24px 70px rgba(0, 0, 0, 0.45), 0 2px 10px rgba(0, 0, 0, 0.24)");
      this.desktop.classList.toggle("custom-theme-background", !settings.wallpaperCustom);
      if (theme.backgroundImage.trim() !== "") {
        this.desktop.style.background = `${theme.background} ${theme.backgroundImage}`;
        this.desktop.style.backgroundImage = `url("${theme.backgroundImage}")`;
        this.desktop.style.backgroundSize = "cover";
        this.desktop.style.backgroundPosition = "center";
      } else {
        this.desktop.style.background = `linear-gradient(145deg, ${theme.gradientFrom}, ${theme.gradientTo})`;
        this.desktop.style.backgroundImage = "";
      }
    } else {
      this.desktop.classList.remove("custom-theme-background");
      for (const key of [
        "--surface",
        "--surface-strong",
        "--surface-soft",
        "--surface-hover",
        "--text",
        "--text-dim",
        "--text-faint",
        "--border",
        "--border-strong",
        "--glass",
        "--glass-strong",
        "--scrim",
        "--shadow",
        "--panel-color",
        "--dock-color",
        "--window-color",
        "--launcher-color",
        "--panel-bg",
        "--dock-bg",
        "--window-bg",
        "--launcher-bg",
        "--border-gradient",
        "--custom-panel-bg",
        "--custom-dock-bg",
        "--custom-window-bg",
        "--custom-launcher-bg",
        "--custom-popover-bg",
        "--custom-panel-color",
        "--custom-dock-color",
        "--custom-window-color",
        "--custom-launcher-color",
        "--custom-popover-color",
        "--custom-text",
        "--custom-text-dim",
        "--custom-border",
        "--custom-border-strong",
        "--custom-surface",
        "--custom-accent",
      ]) {
        root.style.removeProperty(key);
      }
      this.desktop.style.removeProperty("background");
      this.desktop.style.removeProperty("background-image");
      this.desktop.style.removeProperty("background-size");
      this.desktop.style.removeProperty("background-position");
    }
    let custom = document.getElementById("infinity-custom-css");
    if (custom === null) {
      custom = document.createElement("style");
      custom.id = "infinity-custom-css";
      document.head.append(custom);
    }
    custom.textContent = settings.customCss;
    const safeCustomHtml = sanitizeUserHtml(settings.customHtml);
    if (this.userHtmlLayer.innerHTML !== safeCustomHtml) {
      this.userHtmlLayer.innerHTML = safeCustomHtml;
    }
    const enabled = settings.extensions.filter((extension) => extension.enabled);
    let extensionCss = document.getElementById("infinity-extension-css");
    if (extensionCss === null) {
      extensionCss = document.createElement("style");
      extensionCss.id = "infinity-extension-css";
      document.head.append(extensionCss);
    }
    extensionCss.textContent = enabled
      .map((extension) => `/* ${extension.id} */\n${extension.css}`)
      .join("\n\n");
    const extensionHtml = enabled
      .map(
        (extension) =>
          `<div class="extension-html-block" data-ext="${extension.id.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)}">${sanitizeUserHtml(extension.html)}</div>`,
      )
      .join("\n");
    if (this.extensionHtmlLayer.innerHTML !== extensionHtml) {
      this.extensionHtmlLayer.innerHTML = extensionHtml;
    }
    this.renderExtensionSandboxes(settings);
    this.renderExtensionPython(settings);
    this.theme =
      forcedTheme ??
      (settings.themeMode === "custom"
        ? this.theme
        : resolveTheme(settings.themeMode, this.theme));
    this.applyTheme();
    this.applyComponentDesigns(settings);
    if (this.domicile.session.locked === true) {
      this.lockScreen?.update(this.lockConfig(), this.lockSnapshot());
    }
    this.renderPanels();
    this.renderDock();
    this.applyConstructorLayout(settings);
    this.widgets.refresh();
    this.wm.applyLayout();
    if (settings.shellDesign !== "minimal-ring") this.minimalRing?.close();
    if (this.wm.overview) this.wm.setOverview(true);
    if (this.launcherOpen) {
      if (this.launcherLayoutOpen !== settings.launcherLayout) {
        this.closeLauncher();
        this.openLauncher();
      } else {
        this.renderLauncher();
      }
    }
    const shortcutSignature = this.shortcutSignatureFor();
    if (this.shortcutSignature !== "" && shortcutSignature !== this.shortcutSignature) {
      this.bindKeys();
    }
    const sessionSignature = `${settings.cursorTheme}:${settings.cursorSize}:${settings.iconTheme}`;
    if (sessionSignature !== this.sessionEnvSignature) {
      this.sessionEnvSignature = sessionSignature;
      void (async () => {
        try {
          const path = ".config/infinityos/domicile/session.env";
          const existing = await this.readText(path).catch(() => "");
          const kept = existing
            .split(/\r?\n/)
            .filter(
              (line) =>
                !/^\s*(?:export\s+)?(XCURSOR_THEME|XCURSOR_SIZE)=/.test(line),
            )
            .filter((line) => line.trim() !== "");
          const content = [
            ...kept,
            `export XCURSOR_THEME=${shellQuote(settings.cursorTheme)}`,
            `export XCURSOR_SIZE=${settings.cursorSize}`,
          ].join("\n");
          const existingText = existing.replace(/\r\n/g, "\n").trimEnd();
          if (existingText === content) return;
          await this.domicile.files.write(path, `${content}\n`);
        } catch {
          // The session still runs with the defaults from the wrapper.
        }
      })();
    }
    this.desktopIcons?.updateSettings();
    this.applyAppearance(settings);
    this.syncCompanionWindow(settings);
  }

  private legacyClient(): ShellApi {
    this.legacyApi ??= new ShellApi({ run: (argv) => this.runText(argv) });
    return this.legacyApi;
  }

  private appearanceClient(): ShellApi {
    this.appearanceApi ??= new ShellApi({ run: (argv) => this.runText(argv) });
    return this.appearanceApi;
  }

  /**
   * Cursor, icon and font choices are written to session.env and the
   * debounced API call applies the theme to GTK, Qt, XSETTINGS and the
   * Domicile config for new clients and the next login.  Cursor shapes are
   * left to the single XCursor theme: overriding only the default arrow with
   * a CSS image made every arrow <-> hand transition switch between the
   * browser image-cursor path and Domicile's theme-cursor path.
   */
  private applyAppearance(settings: Settings): void {
    const next = {
      cursorTheme: settings.cursorTheme,
      cursorSize: settings.cursorSize,
      iconTheme: settings.iconTheme,
      fontFamily: settings.fontFamily,
      theme: this.decentralizationTheme().theme,
      accent: this.shellAccent,
      reducedMotion: settings.reducedMotion,
    };
    const signature = JSON.stringify(next);
    if (signature === this.appearanceSignature) return;
    this.appearanceSignature = signature;
    if (this.appearanceTimer !== undefined) window.clearTimeout(this.appearanceTimer);
    this.appearanceTimer = window.setTimeout(() => {
      this.appearanceTimer = undefined;
      void this.pushAppearance();
    }, 220);
  }

  private async pushAppearance(): Promise<void> {
    if (this.destroyed) return;
    const settings = this.settings.get();
    const next = {
      cursorTheme: settings.cursorTheme,
      cursorSize: settings.cursorSize,
      iconTheme: settings.iconTheme,
      fontFamily: settings.fontFamily,
      theme: this.decentralizationTheme().theme,
      accent: this.shellAccent,
      reducedMotion: settings.reducedMotion,
    };
    const previous = this.appearanceApplied;
    if (
      next.cursorTheme === previous.cursorTheme &&
      next.cursorSize === previous.cursorSize &&
      next.iconTheme === previous.iconTheme &&
      next.fontFamily === previous.fontFamily &&
      next.theme === previous.theme &&
      next.accent === previous.accent &&
      next.reducedMotion === previous.reducedMotion
    ) {
      return;
    }
    const api = this.appearanceClient();
    const calls: Promise<unknown>[] = [];
    let reloadIconsAfter = false;
    if (
      next.cursorTheme !== previous.cursorTheme ||
      next.cursorSize !== previous.cursorSize
    ) {
      calls.push(
        api.post("/api/appearance/theme", {
          kind: "cursor",
          name: next.cursorTheme,
          size: next.cursorSize,
        }),
      );
    }
    if (next.iconTheme !== previous.iconTheme) {
      calls.push(api.post("/api/appearance/theme", { kind: "icon", name: next.iconTheme }));
      reloadIconsAfter = true;
    }
    if (next.fontFamily !== previous.fontFamily) {
      const primary = next.fontFamily.split(",")[0]?.trim().replace(/^["']|["']$/g, "") ?? next.fontFamily;
      calls.push(api.post("/api/appearance/font", { name: primary }));
    }
    // Domicile's portal and GTK/Qt must follow the shell's effective theme,
    // not just its cursor and icon names.  `theme-sync` also writes the
    // `theme` section the engine reads for browser windows.
    if (next.theme !== previous.theme || next.accent !== previous.accent) {
      calls.push(
        api.post("/api/ui/apply", {
          patch: {
            theme: next.theme,
            appearance: { accent: next.accent },
          },
        }),
      );
    }
    if (next.reducedMotion !== previous.reducedMotion) {
      calls.push(
        api.post("/api/config", {
          a11y: { reduce_motion: next.reducedMotion },
        }),
      );
    }
    const results = await Promise.allSettled(calls);
    if (this.destroyed) return;
    const failed = results.some((result) => {
      if (result.status === "rejected") return true;
      const value = result.value as { ok?: boolean } | undefined;
      return value !== undefined && value.ok === false;
    });
    const unavailable = results.some((result) => {
      if (result.status !== "fulfilled") return false;
      const value = result.value as
        | { ok?: boolean; status?: number; unauthorized?: boolean; offline?: boolean }
        | undefined;
      if (value === undefined) return false;
      return (
        value.unauthorized === true ||
        value.offline === true ||
        value.status === 0 ||
        value.status === 401 ||
        value.status === 403
      );
    });
    if (failed) {
      // Let the next explicit settings change (or at most one transient HTTP
      // retry) try again.  Never spin a retry loop when the backend/token is
      // absent: every attempt spawns several processes.run calls.
      this.appearanceSignature = "";
      if (!unavailable && this.appearanceRetries < 1 && this.appearanceTimer === undefined) {
        this.appearanceRetries += 1;
        this.appearanceTimer = window.setTimeout(() => {
          this.appearanceTimer = undefined;
          void this.pushAppearance();
        }, 3000);
      }
      return;
    }
    this.appearanceRetries = 0;
    this.appearanceApplied = next;
    // Run after the config/accent writes above; theme-sync reads the saved
    // config and publishes it to Domicile's portal.
    await api.post("/api/system/theme-sync", {});
    if (this.destroyed) return;
    if (reloadIconsAfter) this.catalog.reloadIcons();
  }

  private applyWallpaper(settings: Settings): void {
    const wallpaperKey = `${settings.wallpaperMode}|${settings.wallpaper}|${settings.wallpaperImage}|${settings.wallpaperFolder}|${settings.wallpaperHtml}|${settings.wallpaperUrl}|${settings.wallpaperHtmlScripts}|${settings.wallpaperPauseOnBattery}|${settings.wallpaperDim}|${settings.wallpaperFit}|${settings.wallpaperCustom}`;
    if (wallpaperKey !== this.companionWallpaperKey) {
      this.companionWallpaperKey = wallpaperKey;
      this.companionDesktop.emit("wallpaper", {
        mode: settings.wallpaperMode,
        name: settings.wallpaper,
      });
    }
    this.desktop.dataset.wallpaperMode = settings.wallpaperMode;
    if (settings.wallpaperMode === "html" || settings.wallpaperMode === "url") {
      this.setWallpaperBackground("");
      if (this.wallpaperPauseReason(settings) !== "") {
        this.suspendHtmlWallpaper();
        return;
      }
      this.wallpaperHtmlEl.hidden = false;
      if (settings.wallpaperMode === "html") {
        this.applyHtmlWallpaper(
          settings.wallpaperHtml,
          settings.wallpaperHtmlScripts && settings.developerMode,
          false,
        );
      } else {
        this.applyHtmlWallpaper(settings.wallpaperUrl, true, true);
      }
      return;
    }
    this.clearHtmlWallpaper();
    if (settings.wallpaperMode === "builtin") {
      this.setWallpaperBackground("");
      return;
    }
    if (settings.wallpaperMode === "image") {
      this.setWallpaperBackground(settings.wallpaperImage);
      return;
    }
    this.setWallpaperBackground(this.wallpaperFolderPath);
    if (this.wallpaperFolderKey !== settings.wallpaperFolder) {
      this.wallpaperFolderKey = settings.wallpaperFolder;
      void this.refreshFolderWallpaper(settings.wallpaperFolder, true);
    }
  }

  private wallpaperPauseReason(settings: Settings): string {
    if (settings.wallpaperMode !== "html" && settings.wallpaperMode !== "url") return "";
    const reasons: string[] = [];
    if (this.domicile.session.locked === true) reasons.push("locked");
    if (document.hidden) reasons.push("hidden");
    if (
      settings.wallpaperPauseOnBattery &&
      this.status.battery !== undefined &&
      !this.status.charging
    ) {
      reasons.push("battery");
    }
    for (const window of this.wm.windows.values()) {
      if (window.fullscreen === true) {
        reasons.push("fullscreen");
        break;
      }
    }
    return reasons.join(",");
  }

  private updateWallpaperPause(): void {
    const settings = this.settings.get();
    if (settings.wallpaperMode !== "html" && settings.wallpaperMode !== "url") return;
    const reason = this.wallpaperPauseReason(settings);
    if (reason === this.wallpaperPausedFor) return;
    this.wallpaperPausedFor = reason;
    if (reason === "") {
      this.applyWallpaper(settings);
    } else {
      this.suspendHtmlWallpaper();
    }
  }

  private suspendHtmlWallpaper(): void {
    this.wallpaperHtmlKey = "";
    this.wallpaperFrame.removeAttribute("src");
    this.wallpaperFrame.removeAttribute("srcdoc");
    this.wallpaperHtmlEl.hidden = true;
    const mode = this.desktop.dataset.wallpaperMode;
    this.desktop.classList.toggle(
      "wallpaper-paused",
      mode === "html" || mode === "url",
    );
  }

  private clearHtmlWallpaper(): void {
    this.suspendHtmlWallpaper();
  }

  private applyHtmlWallpaper(source: string, scripts: boolean, remote: boolean): void {
    const value = source.trim();
    if (value === "") {
      this.suspendHtmlWallpaper();
      return;
    }
    if (!remote && !/\.(html?|xhtml)$/i.test(value)) {
      this.showNotice("HTML wallpaper must be a .html or .htm file");
      this.suspendHtmlWallpaper();
      return;
    }
    const key = `${remote ? "url" : "html"}|${value}|${scripts ? "scripts" : "static"}`;
    if (key === this.wallpaperHtmlKey && !this.wallpaperHtmlEl.hidden) return;
    this.wallpaperHtmlKey = key;
    this.wallpaperHtmlEl.hidden = false;
    this.desktop.classList.remove("wallpaper-paused");
    this.wallpaperFrame.setAttribute("sandbox", scripts ? "allow-scripts" : "");
    if (remote) {
      this.wallpaperFrame.removeAttribute("srcdoc");
      this.wallpaperFrame.src = value;
      return;
    }
    void this.readText(value)
      .then((html) => {
        if (this.wallpaperHtmlKey !== key) return;
        if (html.trim() === "") {
          this.showNotice("The HTML wallpaper file is empty");
          this.suspendHtmlWallpaper();
          return;
        }
        this.wallpaperFrame.removeAttribute("src");
        // A sandboxed srcdoc document has an opaque origin and cannot reach
        // shell storage, cookies or the API.  Scripts stay off unless the
        // developer explicitly enabled them.
        this.wallpaperFrame.srcdoc = html;
      })
      .catch(() => {
        if (this.wallpaperHtmlKey !== key) return;
        this.showNotice("Could not read the HTML wallpaper");
        this.suspendHtmlWallpaper();
      });
  }

  private setWallpaperBackground(path: string): void {
    if (path.startsWith("~/")) {
      if (this.wallpaperHome === "") {
        void this.runText(["sh", "-c", 'printf %s "$HOME"']).then((home) => {
          this.wallpaperHome = home.trim();
          if (this.wallpaperHome !== "") {
            this.setWallpaperBackground(`${this.wallpaperHome}${path.slice(1)}`);
          }
        });
        return;
      }
      path = `${this.wallpaperHome}${path.slice(1)}`;
    }
    if (path.trim() === "") {
      this.wallpaperEl.style.removeProperty("background-image");
      this.wallpaperEl.style.removeProperty("background-size");
      this.wallpaperEl.style.removeProperty("background-position");
      this.wallpaperEl.style.removeProperty("background-repeat");
      this.wallpaperEl.style.removeProperty("background-color");
      this.syncOverviewWallpaper();
      this.desktop.classList.remove("has-image-wallpaper");
      return;
    }
    const url = urlForPath(path);
    this.wallpaperEl.style.setProperty(
      "background-image",
      `url("${url.replace(/"/g, "%22")}")`,
      "important",
    );
    this.applyWallpaperFit();
    this.syncOverviewWallpaper();
    this.desktop.classList.add("has-image-wallpaper");
    // The local backend starts asynchronously. If the first image request
    // raced the Python import, retry once before giving up.
    if (url.startsWith("http://127.0.0.1:8787/api/wallpaper/file?")) {
      const retryKey = `${path}\n${url}`;
      if (this.wallpaperRetryKey !== retryKey) {
        const probe = new Image();
        probe.onerror = () => {
          this.wallpaperRetryKey = retryKey;
          window.setTimeout(() => this.setWallpaperBackground(path), 1500);
        };
        probe.src = url;
      }
    }
  }

  private applyWallpaperFit(): void {
    const style = this.wallpaperEl.style;
    style.removeProperty("background-color");
    switch (this.settings.get().wallpaperFit) {
      case "contain":
        style.setProperty("background-size", "contain", "important");
        style.setProperty("background-position", "center", "important");
        style.setProperty("background-repeat", "no-repeat", "important");
        style.setProperty("background-color", "#05070d", "important");
        break;
      case "stretch":
        style.setProperty("background-size", "100% 100%", "important");
        style.setProperty("background-position", "center", "important");
        style.setProperty("background-repeat", "no-repeat", "important");
        break;
      case "center":
        style.setProperty("background-size", "auto", "important");
        style.setProperty("background-position", "center", "important");
        style.setProperty("background-repeat", "no-repeat", "important");
        break;
      case "tile":
        style.setProperty("background-size", "auto", "important");
        style.setProperty("background-position", "center top", "important");
        style.setProperty("background-repeat", "repeat", "important");
        break;
      default:
        style.setProperty("background-size", "cover", "important");
        style.setProperty("background-position", "center", "important");
        style.setProperty("background-repeat", "no-repeat", "important");
        break;
    }
  }

  /** Keep the overview clone in step with an image or folder wallpaper. */
  private syncOverviewWallpaper(): void {
    const properties = [
      "background-image",
      "background-size",
      "background-position",
      "background-repeat",
      "background-color",
    ] as const;
    for (const property of properties) {
      const value = this.wallpaperEl.style.getPropertyValue(property);
      if (value === "") this.overviewWallpaperEl.style.removeProperty(property);
      else {
        this.overviewWallpaperEl.style.setProperty(
          property,
          value,
          this.wallpaperEl.style.getPropertyPriority(property),
        );
      }
    }
  }

  private async refreshFolderWallpaper(folder: string, force: boolean): Promise<void> {
    if (!force && this.wallpaperFolderPath !== "") {
      this.setWallpaperBackground(this.wallpaperFolderPath);
      return;
    }
    // Two quick folder picks can finish out of order.  Only the newest scan
    // may write the wallpaper and the saved path.
    const generation = ++this.wallpaperFolderGeneration;
    let home = this.wallpaperHome;
    if (home === "") {
      try {
        home = (await this.runText(["sh", "-c", 'printf %s "$HOME"'])).trim();
        this.wallpaperHome = home;
      } catch {
        home = "";
      }
    }
    if (generation !== this.wallpaperFolderGeneration) return;
    const expanded =
      folder.startsWith("~/") && home !== "" ? `${home}${folder.slice(1)}` : folder;
    const marker = "__WALLPAPER_FOLDER_OK__";
    const script = `d=${shellQuote(expanded)}; find "$d" -mindepth 1 -maxdepth 1 -type f \\( -iname "*.jpg" -o -iname "*.jpeg" -o -iname "*.png" -o -iname "*.webp" -o -iname "*.avif" -o -iname "*.bmp" \\) -print 2>/dev/null && printf "${marker}\\n"`;
    let raw = "";
    try {
      raw = await this.runText(["sh", "-c", script]);
    } catch {
      raw = "";
    }
    if (generation !== this.wallpaperFolderGeneration) return;
    if (!raw.includes(marker)) {
      this.wallpaperFolderPath = "";
      this.setWallpaperBackground("");
      this.clearAutoWallpaperPalette();
      this.applySettings();
      return;
    }
    const files = raw
      .slice(0, raw.indexOf(marker))
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "");
    if (files.length === 0) {
      this.wallpaperFolderPath = "";
      this.setWallpaperBackground("");
      this.clearAutoWallpaperPalette();
      this.applySettings();
      return;
    }
    const picked = files[Math.floor(Math.random() * files.length)] as string;
    this.wallpaperFolderPath = picked;
    this.setWallpaperBackground(picked);
    this.clearAutoWallpaperPalette();
    this.applySettings();
  }

  private chooseWallpaper(mode: "image" | "folder"): void {
    const settings = this.settings.get();
    if (this.wallpaperFilePicker === null) {
      this.wallpaperFilePicker = new WallpaperFilePicker({
        host: this.dialogLayer,
        lang: settings.language,
        run: (argv) => this.runText(argv),
      });
    }
    this.wallpaperQuick.close();
    this.wallpaperFilePicker.open(
      mode,
      (path) => {
        if (mode === "image") {
          const recent = [path, ...settings.wallpaperRecent.filter((item) => item !== path)].slice(0, 8);
          this.settings.set({
            wallpaperMode: "image",
            wallpaperImage: path,
            wallpaperRecent: recent,
            wallpaperCustom: true,
          });
        } else {
          this.wallpaperFolderKey = "";
          this.wallpaperFolderPath = "";
          this.settings.set({
            wallpaperMode: "folder",
            wallpaperFolder: path,
            wallpaperCustom: true,
          });
        }
      },
      mode === "image" ? settings.wallpaperFolder : settings.wallpaperFolder,
    );
  }

  private async chooseHtmlWallpaper(): Promise<void> {
    const settings = this.settings.get();
    const ru = settings.language === "ru";
    let path = await this.modal.prompt({
      title: ru ? "HTML-обои" : "HTML wallpaper",
      message: ru
        ? "Путь к локальному HTML-файлу. Скрипты выключены, если не включён режим разработчика."
        : "Path to a local HTML file. Scripts are off unless developer mode is enabled.",
      placeholder: "~/Pictures/wallpaper.html",
      confirmText: ru ? "Применить" : "Apply",
      cancelText: ru ? "Отмена" : "Cancel",
    });
    if (path === null) return;
    if (!/\.(html?|xhtml)$/i.test(path)) {
      this.showNotice(
        ru ? "Нужен файл .html или .htm" : "Choose a .html or .htm file",
      );
      return;
    }
    if (path.startsWith("~/")) {
      const home = (await this.runText(["sh", "-c", 'printf %s "$HOME"'])).trim();
      if (home !== "") path = `${home}${path.slice(1)}`;
    }
    this.settings.set({
      wallpaperMode: "html",
      wallpaperHtml: path,
      wallpaperCustom: true,
    });
  }

  private async chooseWebsiteWallpaper(): Promise<void> {
    const settings = this.settings.get();
    const ru = settings.language === "ru";
    const url = await this.modal.prompt({
      title: ru ? "Сайт как обои" : "Website wallpaper",
      message: ru
        ? "Адрес HTTPS. Многие сайты запрещают встраивание и останутся пустыми."
        : "An HTTPS address. Many sites refuse to be embedded and will stay blank.",
      placeholder: "https://example.com",
      confirmText: ru ? "Далее" : "Continue",
      cancelText: ru ? "Отмена" : "Cancel",
    });
    if (url === null) return;
    if (!/^https:\/\/[^\s]+$/i.test(url)) {
      this.showNotice(ru ? "Нужен адрес https://" : "Enter an https:// address");
      return;
    }
    const accepted = await this.modal.confirm({
      title: ru ? "Сайт как обои" : "Website wallpaper",
      message: ru
        ? "Сайт откроется в песочнице без доступа к оболочке. Используйте только доверенные страницы. Многие сайты не разрешают встраивание."
        : "The site opens in a sandbox with no access to the shell. Use only pages you trust. Many sites block embedding.",
      confirmText: ru ? "Использовать сайт" : "Use website",
      cancelText: ru ? "Отмена" : "Cancel",
    });
    if (!accepted) return;
    this.settings.set({
      wallpaperMode: "url",
      wallpaperUrl: url,
      wallpaperCustom: true,
    });
  }

  private async randomizeWallpaper(): Promise<void> {
    const settings = this.settings.get();
    if (settings.wallpaperMode === "folder" || settings.wallpaperFolder.trim() !== "") {
      const folder = settings.wallpaperFolder || "~/Pictures";
      this.wallpaperFolderKey = folder;
      await this.refreshFolderWallpaper(folder, true);
      if (this.wallpaperFolderPath === "") {
        this.showNotice(
          settings.language === "ru"
            ? "В папке обоев не найдено изображений"
            : "No images found in the wallpaper folder",
        );
      } else if (settings.wallpaperMode !== "folder") {
        this.wallpaperFolderKey = folder;
        this.settings.set({
          wallpaperMode: "folder",
          wallpaperFolder: folder,
          wallpaperCustom: true,
        });
      }
      return;
    }
    const names = ["start", "aurora", "midnight", "graphite", "ocean"] as const;
    const next = names[Math.floor(Math.random() * names.length)] ?? "aurora";
    this.settings.set({ wallpaperMode: "builtin", wallpaper: next, wallpaperCustom: true });
  }

  private applyTheme(): void {
    const themeSettings = this.settings.get();
    const appearance = this.decentralizationTheme();
    const forcedTheme = this.forcedDesignAppearance(themeSettings);
    const effectiveTheme = forcedTheme ?? (themeSettings.themeMode === "custom" ? "custom" : this.theme);
    const themeKey = `${themeSettings.themeMode}|${this.theme}|${themeSettings.accent}|${effectiveTheme}`;
    if (themeKey !== this.companionThemeKey) {
      this.companionThemeKey = themeKey;
      this.companionDesktop.emit("theme", {
        mode: themeSettings.themeMode,
        accent: themeSettings.accent,
      });
    }
    this.desktop.dataset.theme = effectiveTheme;
    for (const element of [
      this.panelLayer,
      this.dockLayer,
      this.launcherLayer,
      this.wmLayer,
      this.popoverLayer,
      this.toastLayer,
      this.overlayLayer,
      this.osdLayer,
      this.desktopIconsLayer,
      this.widgetLayer,
      this.userHtmlLayer,
      this.extensionHtmlLayer,
      this.extensionSandboxLayer,
    ]) {
      if (element.dataset.shellDesign !== undefined) {
        element.dataset.theme = this.desktop.dataset.theme;
      }
    }
    for (const slot of [
      ...this.extraPanelLayer.children,
      ...this.extraDockLayer.children,
    ]) {
      if (slot instanceof HTMLElement) slot.dataset.theme = this.desktop.dataset.theme;
    }
    const themePayload = {
      type: "infinity-theme" as const,
      theme: appearance.theme,
      accent: appearance.accent,
      font: appearance.font,
      language: themeSettings.language,
    };
    document.documentElement.dataset.theme = effectiveTheme;
    document.documentElement.style.colorScheme = appearance.theme;
    window.dispatchEvent(new CustomEvent("infinity-theme", { detail: themePayload }));
    // Calculator, Pigment and Notes run in their own documents, so shell CSS
    // variables cannot reach them.  Send the effective theme to every shell
    // frame; the pages listen for the same message and repaint without losing
    // the user's work.
    for (const frame of this.wmLayer.querySelectorAll<HTMLIFrameElement>("iframe")) {
      try {
        frame.contentWindow?.postMessage(themePayload, "*");
      } catch {
        // A frame may have navigated or been removed while the theme changed.
      }
    }
    this.notesApp?.setTheme(appearance.theme);
    if (this.decentralizationFrame?.isConnected === true) {
      this.decentralizationFrame.contentWindow?.postMessage({
        type: "infinity-decentralization-theme",
        ...this.decentralizationTheme(),
      }, "*");
    }
  }

  /**
   * Whole-pack designs paint the desktop root. When the user applies only a
   * panel, dock or launcher from another pack, the root falls back to the
   * no-op Domicile pack and each layer receives its own design attribute.
   * The pack CSS is already scoped with `[data-shell-design=...]`, so this is
   * enough to isolate one component without copying styles.
   */
  private hasMixedDesign(settings: Settings): boolean {
    const differs = (choice: Settings["panelDesign"]): boolean =>
      choice !== "inherit" && choice !== settings.shellDesign;
    return (
      differs(settings.panelDesign) ||
      differs(settings.dockDesign) ||
      differs(settings.launcherDesign) ||
      differs(settings.windowDesign) ||
      settings.extraPanels.some((layer) => differs(layer.design)) ||
      settings.extraDocks.some((layer) => differs(layer.design))
    );
  }

  private applyComponentDesigns(settings: Settings): void {
    const targets: [HTMLElement, ShellDesignId][] = [
      [
        this.panelLayer,
        settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign,
      ],
      [
        this.dockLayer,
        settings.dockDesign === "inherit" ? settings.shellDesign : settings.dockDesign,
      ],
      [
        this.launcherLayer,
        settings.launcherDesign === "inherit" ? settings.shellDesign : settings.launcherDesign,
      ],
      [
        this.wmLayer,
        settings.windowDesign === "inherit" ? settings.shellDesign : settings.windowDesign,
      ],
      [this.popoverLayer, settings.shellDesign],
      [this.toastLayer, settings.shellDesign],
      [this.overlayLayer, settings.shellDesign],
      [this.osdLayer, settings.shellDesign],
      [this.desktopIconsLayer, settings.shellDesign],
      [this.widgetLayer, settings.shellDesign],
      [this.userHtmlLayer, settings.shellDesign],
      [this.extensionHtmlLayer, settings.shellDesign],
      [this.extensionSandboxLayer, settings.shellDesign],
    ];
    const hasComponentDesign = this.hasMixedDesign(settings);
    if (!hasComponentDesign) {
      for (const [element] of targets) {
        delete element.dataset.shellDesign;
        delete element.dataset.theme;
      }
      delete this.panelLayer.dataset.panel;
      delete this.dockLayer.dataset.dock;
      delete this.launcherLayer.dataset.launcher;
      return;
    }
    const theme = this.desktop.dataset.theme ?? this.theme;
    for (const [element, design] of targets) {
      element.dataset.shellDesign = design;
      element.dataset.theme = theme;
    }
    // Component packs are selected per layer, so mirror the shell's layout
    // attributes onto the layers too. Existing pack selectors such as
    // `[data-panel="left"]` can then style a single panel/dock correctly.
    this.panelLayer.dataset.panel = this.desktop.dataset.panel ?? "";
    this.dockLayer.dataset.dock = this.desktop.dataset.dock ?? "";
    this.launcherLayer.dataset.launcher = this.desktop.dataset.launcher ?? "";
  }

  private renderExtensionPython(settings: Settings): void {
    const active = settings.extensions.filter(
      (extension) => extension.enabled && extension.pythonEnabled && extension.python.trim() !== "",
    );
    const signature = active.map((extension) => `${extension.id}:${extension.python}`).join("|");
    if (signature === this.extensionPythonSignature) return;
    this.extensionPythonSignature = signature;
    for (const extension of active) {
      void this.domicile.processes
        .run(["python3", "-c", extension.python])
        .then((result) => {
          const ran = resultOr<{ stdout?: string; stderr?: string; error?: string }>(result, {});
          const output =
            (ran.stdout ?? "").trim() || (ran.stderr ?? "").trim() || (ran.error ?? "").trim();
          if (output !== "") this.showNotice(`Python · ${extension.name}: ${output.slice(0, 240)}`);
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          this.showNotice(`Python · ${extension.name}: ${message.slice(0, 240)}`);
        });
    }
  }

  private renderExtensionSandboxes(settings: Settings): void {
    const active = settings.extensions.filter(
      (extension) => extension.enabled && extension.js.trim() !== "",
    );
    const signature = active
      .map((extension) => `${extension.id}:${(extension.permissions ?? []).join(",")}:${extension.js}`)
      .join("|");
    if (signature === this.extensionSandboxSignature) return;
    this.extensionSandboxSignature = signature;
    this.extensionSandboxLayer.replaceChildren();
    this.extensionFrames.clear();
    for (const extension of active) {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("title", `extension ${extension.id}`);
      frame.className = "extension-frame";
      const code = extension.js.replace(/<\/script/gi, "<\\/script");
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent;color:#fff;font:12px system-ui;overflow:hidden}</style><script>
const extId = ${JSON.stringify(extension.id)};
const permissions = ${JSON.stringify(extension.permissions ?? [])};
let seq = 0;
const pending = new Map();
const send = (message) => parent.postMessage({ ...message, infinityExtension: extId }, "*");
const call = (action, payload = {}) => new Promise((resolve, reject) => {
  const requestId = extId + ":" + (++seq);
  pending.set(requestId, { resolve, reject });
  send({ action, requestId, ...payload });
  setTimeout(() => { if (pending.delete(requestId)) reject(new Error("timeout")); }, 20000);
});
addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.infinityExtensionResponse !== extId || !data.requestId) return;
  const item = pending.get(data.requestId);
  if (!item) return;
  pending.delete(data.requestId);
  if (data.ok) item.resolve(data.value);
  else item.reject(new Error(data.error || "extension API error"));
});
window.infinity = {
  permissions,
  notify: (text) => send({ action: "notify", text: String(text ?? "") }),
  openSettings: () => send({ action: "openSettings" }),
  openApp: (appId) => call("openApp", { appId: String(appId ?? "") }),
  set: (role, text) => call("domText", { role: String(role ?? ""), text: String(text ?? "") }),
  toggleClass: (role, className, enabled) => call("domClass", { role: String(role ?? ""), className: String(className ?? ""), enabled: enabled !== false }),
  run: (command) => call("run", { command: String(command ?? "") }),
  http: (url) => call("http", { url: String(url ?? "") }),
  clipboard: { write: (text) => call("clipboard", { text: String(text ?? "") }) },
  storage: {
    get: (key) => call("storageGet", { key: String(key ?? "") }).then((value) => { try { return JSON.parse(value); } catch { return value; } }),
    set: (key, value) => call("storageSet", { key: String(key ?? ""), value: JSON.stringify(value) }),
    remove: (key) => call("storageRemove", { key: String(key ?? "") }),
  },
};
try { ${code}\n } catch (error) { send({ action: "notify", text: "Extension error: " + error.message }); }
</script>`;
      this.extensionFrames.set(extension.id, frame);
      this.extensionSandboxLayer.append(frame);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Clock and status                                                    */
  /* ------------------------------------------------------------------ */

  /** Pollers must not touch the backend while the desk cannot show the result. */
  private shellInactive(): boolean {
    return (
      document.hidden ||
      this.domicile.session.locked === true ||
      this.domicile.session.idle === true
    );
  }

  /**
   * One visibility/focus hook wakes the pollers after the desk comes back and
   * re-reads the notification list so events missed while hidden are not lost.
   */
  private startBackgroundWatch(): void {
    const wake = (): void => {
      this.resumePolling();
      if (!document.hidden) this.handleNotifications();
    };
    const networkChanged = (): void => {
      void this.refreshStatus(true);
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    window.addEventListener("infinityos-network-changed", networkChanged);
    this.cleanups.push(() => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("infinityos-network-changed", networkChanged);
    });
  }

  private resumePolling(): void {
    if (this.destroyed) return;
    for (const resume of this.pollingResumers) resume();
    this.flushPendingNotifications();
  }

  private startClocks(): void {
    const tick = (): void => {
      const now = new Date();
      const settings = this.settings.get();
      for (const { time, date } of this.clockEls) {
        const timeText = formatTime(
          now,
          settings.clockSeconds,
          settings.language,
          settings.clockFormat === "12h",
        );
        const dateText = formatDate(now, settings.language);
        if (time.textContent !== timeText) time.textContent = timeText;
        if (date.textContent !== dateText) date.textContent = dateText;
      }
    };
    const schedule = (): void => {
      if (this.destroyed) return;
      if (this.clockTimer !== undefined) window.clearTimeout(this.clockTimer);
      this.clockTimer = undefined;
      if (document.hidden) return;
      const delay = this.settings.get().clockSeconds ? 1000 : 30000;
      this.clockTimer = window.setTimeout(() => {
        this.clockTimer = undefined;
        if (this.destroyed) return;
        tick();
        schedule();
      }, delay);
    };
    const resume = (): void => {
      if (this.destroyed) return;
      if (document.hidden) {
        if (this.clockTimer !== undefined) window.clearTimeout(this.clockTimer);
        this.clockTimer = undefined;
        return;
      }
      if (this.clockTimer === undefined) {
        tick();
        schedule();
      }
    };
    document.addEventListener("visibilitychange", resume);
    this.cleanups.push(() => {
      document.removeEventListener("visibilitychange", resume);
      if (this.clockTimer !== undefined) window.clearTimeout(this.clockTimer);
      this.clockTimer = undefined;
    });
    tick();
    schedule();
  }

  private async startKeymapWatch(attempt = 0): Promise<void> {
    if (this.destroyed) return;
    const keyboard = this.domicile.keyboard as
      | {
          keymaps?: () => Promise<unknown>;
          selectKeymap?: (choice: unknown) => Promise<unknown>;
        }
      | undefined;
    if (keyboard === undefined || typeof keyboard.keymaps !== "function") {
      this.retryKeymapWatch(attempt);
      return;
    }
    try {
      const result = await keyboard.keymaps();
      const listening = resultOr<
        { items: ReadableStream<KeymapsValue>; stop: () => void } | undefined
      >(result, undefined);
      if (listening === undefined) {
        this.retryKeymapWatch(attempt);
        return;
      }
      const reader = listening.items.getReader();
      this.cleanups.push(() => {
        try {
          listening.stop();
        } catch {
          // Already stopped with the page.
        }
        void reader.cancel().catch(() => undefined);
      });
      void (async () => {
        try {
          for (;;) {
            const next = await reader.read();
            if (next.done) break;
            // Current SDKs stream the keymaps directly; older ones wrapped
            // them in Listened<T>.  keymapsFromEvent accepts both.
            const value = keymapsFromEvent(next.value);
            if (value !== null) {
              const previous = this.keymaps?.active;
              this.keymaps = value;
              this.renderPanels();
              if (previous !== value.active) this.bindKeys();
            }
          }
        } catch {
          // The compositor may restart; the panel keeps the last known state.
        }
      })();
    } catch {
      this.retryKeymapWatch(attempt);
    }
  }

  private retryKeymapWatch(attempt: number): void {
    if (this.destroyed) return;
    if (attempt >= 20) {
      console.info("infinity-domicile: keyboard.keymaps unavailable");
      return;
    }
    const timer = window.setTimeout(() => void this.startKeymapWatch(attempt + 1), 500);
    this.cleanups.push(() => window.clearTimeout(timer));
  }

  /**
   * Domicile 1.3 removed the old idle-warning config and session API.
   * A shell that wants a warning now watches the idle clock itself, through
   * session.idleBeforeBlanking (or idleAfter on an engine without it).
   */
  private startIdleWatch(): void {
    const session = this.domicile.session as unknown as {
      idleBeforeBlanking?: (seconds: number) => Promise<unknown>;
      idleAfter?: (seconds: number) => Promise<unknown>;
    };
    const watch = session.idleBeforeBlanking ?? session.idleAfter;
    if (typeof watch !== "function") return;
    const seconds = 20;
    void watch
      .call(session, seconds)
      .then((result) => {
        const listening = resultOr<
          { items: ReadableStream<boolean>; stop?: () => void } | undefined
        >(result, undefined);
        if (listening === undefined) return;
        const reader = listening.items.getReader();
        this.cleanups.push(() => {
          try {
            listening.stop?.();
          } catch {
            // Already stopped with the page.
          }
          void reader.cancel().catch(() => undefined);
        });
        void (async () => {
          let warned = false;
          try {
            for (;;) {
              const next = await reader.read();
              if (next.done) break;
              if (next.value === true && !warned) {
                warned = true;
                this.showNotice(
                  this.settings.get().language === "ru"
                    ? "Скоро сработает блокировка экрана"
                    : "The screen will lock soon",
                );
              } else if (next.value === false) {
                warned = false;
              }
            }
          } catch {
            // The compositor may restart; the panel keeps working.
          }
        })();
      })
      .catch(() => {
        // Older engines have neither watch; nothing to do.
      });
  }

  private layoutLabel(name: string, description?: string): string {
    const key = (name.split(/[,+_-]/)[0] ?? name).trim().toLowerCase();
    const known: Record<string, string> = {
      us: "EN",
      en: "EN",
      gb: "EN",
      ru: "RU",
      uk: "UK",
      de: "DE",
      fr: "FR",
      es: "ES",
      it: "IT",
      pt: "PT",
      pl: "PL",
      cz: "CZ",
      sk: "SK",
      tr: "TR",
      jp: "JP",
      jp106: "JP",
      cn: "CN",
      kr: "KR",
    };
    if (known[key] !== undefined) return known[key];
    const parenthetical = description === undefined ? undefined : /\(([^)]+)\)/.exec(description)?.[1];
    const source = (parenthetical ?? key).trim();
    return source.slice(0, 3).toUpperCase() || "??";
  }

  private async cycleLayout(): Promise<void> {
    // The engine shortcut and the DOM fallback can both see Alt+Shift.
    const now = Date.now();
    if (this.layoutPending || now - this.layoutCycleAt < 250) return;
    this.layoutCycleAt = now;
    const keyboard = this.domicile.keyboard as unknown as {
      selectKeymap?: (choice: unknown) => Promise<unknown>;
    };
    if (typeof keyboard.selectKeymap !== "function") {
      this.showNotice(this.i18n.t("panel.layoutUnavailable"));
      return;
    }
    // Move the indicator at once.  Some engine builds switch the keyboard but
    // do not send another `keymaps` listing, which left the panel showing the
    // old language after a successful switch.
    const previous = this.keymaps;
    if (previous !== undefined && previous.keymaps.length > 0) {
      const index = previous.keymaps.findIndex((item) => item.name === previous.active);
      const next = previous.keymaps[(index + 1 + previous.keymaps.length) % previous.keymaps.length];
      if (next !== undefined) {
        this.keymaps = { ...previous, active: next.name };
        this.renderPanels();
      }
    }
    this.layoutPending = true;
    try {
      const result = (await keyboard.selectKeymap(KeymapChoice.Next())) as {
        isOk?: () => boolean;
      };
      if (result?.isOk?.() === false) {
        if (previous !== undefined) {
          this.keymaps = previous;
          this.renderPanels();
        }
        this.showNotice(this.i18n.t("panel.layoutUnavailable"));
      }
    } catch {
      if (previous !== undefined) {
        this.keymaps = previous;
        this.renderPanels();
      }
      this.showNotice(this.i18n.t("panel.layoutUnavailable"));
    } finally {
      this.layoutPending = false;
    }
  }

  private startMediaPolling(): void {
    let inFlight = false;
    const schedule = (): void => {
      if (this.destroyed) return;
      if (this.mediaTimer !== undefined) window.clearTimeout(this.mediaTimer);
      this.mediaTimer = undefined;
      if (this.shellInactive()) return;
      const delay = this.companionMediaState?.playing === true ? 2000 : 5000;
      this.mediaTimer = window.setTimeout(() => {
        this.mediaTimer = undefined;
        void tick();
      }, delay);
    };
    const tick = async (): Promise<void> => {
      // A slow monitor read must not stack behind the next timer tick.
      if (this.destroyed || this.shellInactive() || inFlight) return;
      inFlight = true;
      try {
        await this.refreshMedia();
      } finally {
        inFlight = false;
      }
      schedule();
    };
    const resume = (): void => {
      if (this.destroyed) return;
      if (this.shellInactive()) {
        if (this.mediaTimer !== undefined) window.clearTimeout(this.mediaTimer);
        this.mediaTimer = undefined;
        return;
      }
      if (this.mediaTimer === undefined && !inFlight) void tick();
    };
    this.pollingResumers.push(resume);
    this.cleanups.push(() => {
      const index = this.pollingResumers.indexOf(resume);
      if (index >= 0) this.pollingResumers.splice(index, 1);
      if (this.mediaTimer !== undefined) window.clearTimeout(this.mediaTimer);
      this.mediaTimer = undefined;
    });
    resume();
  }

  /**
   * Infinity's own mpv does not always publish MPRIS, so playerctl (and the
   * Rust monitor that samples it) can say "no player" while the Media app is
   * audibly playing.  Read the backend status as the primary source for our
   * player, then keep playerctl as the fallback for third-party players.
   */
  private async infinityMediaState(): Promise<MediaState | undefined> {
    const result = await this.legacyClient().get<Record<string, unknown>>("/api/media/status");
    if (!result.ok || result.value === null || typeof result.value !== "object") {
      return undefined;
    }
    const value = result.value as Record<string, unknown>;
    const path = typeof value.path === "string" ? value.path : "";
    const running = value.running === true || path !== "";
    if (!running) return undefined;
    const title =
      typeof value.title === "string" && value.title.trim() !== ""
        ? value.title
        : (path.split(/[\\/]/).pop() ?? "");
    const cover = typeof value.cover === "string" ? value.cover : "";
    const position = Number(value.position);
    const duration = Number(value.duration);
    return {
      active: true,
      playing: value.playing === true,
      title,
      artist: "",
      album: "",
      player: "mpv",
      ...(cover === ""
        ? {}
        : { artUrl: cover.startsWith("http") ? cover : `${SHELL_API_BASE_URL}${cover}` }),
      position: Number.isFinite(position) ? position : 0,
      duration: Number.isFinite(duration) ? duration : 0,
    };
  }

  private async refreshMedia(allowFallback = false): Promise<void> {
    const panel = await this.readMonitorPanel();
    let state: MediaState | undefined;
    if (panel !== undefined && panel.media !== undefined && panel.media.active === true) {
      const media = panel.media;
      state = {
        active: true,
        playing: media.playing === true,
        title: media.title ?? "",
        artist: media.artist ?? "",
        album: media.album ?? "",
        ...(media.player === undefined || media.player === "" ? {} : { player: media.player }),
        ...(media.art === undefined || media.art === "" ? {} : { artUrl: media.art }),
        position: media.position ?? 0,
        duration: media.duration ?? 0,
      };
    } else if (allowFallback) {
      // The 5 s idle poll must stay file-read only.  `processes.run` spawns an
      // engine process per call and accumulates threads/memory over time; use
      // the command fallbacks only after explicit media actions or redraws.
      state = await this.infinityMediaState();
      if (state === undefined) state = await this.mediaPlayer.poll();
    }
    const playing = state?.playing === true;
    const mediaTitle = state?.title ?? "";
    const mediaArtist = state?.artist ?? "";
    const mediaKind =
      state !== undefined &&
      /(mpv|vlc|celluloid|totem|mplayer|haruna|smplayer|kodi|parole|clapper)/i.test(
        state.player ?? "",
      )
        ? "video"
        : "media";
    const previous = this.companionMediaState;
    if (state !== undefined && playing) {
      const payload = {
        title: mediaTitle,
        artist: mediaArtist,
        album: state.album,
        player: state.player ?? "",
      };
      if (previous === null || !previous.playing || previous.kind !== mediaKind) {
        this.companionDesktop.emit(`${mediaKind}:play`, payload);
      } else if (previous.title !== mediaTitle || previous.artist !== mediaArtist) {
        this.companionDesktop.emit(`${mediaKind}:track`, payload);
      }
    } else if (previous?.playing === true) {
      this.companionDesktop.emit("media:pause", {});
    }
    this.companionMediaState =
      state === undefined
        ? null
        : { playing, title: mediaTitle, artist: mediaArtist, kind: mediaKind };
    if (state === undefined) {
      this.mediaTrack = {
        active: false,
        playing: false,
        title: "",
        artist: "",
        position: 0,
        duration: 0,
      };
      this.status.media = undefined;
    } else {
      this.mediaTrack = {
        active: true,
        playing: state.playing,
        title: state.title,
        artist: state.artist,
        album: state.album,
        ...(state.player === undefined ? {} : { player: state.player }),
        ...(state.artUrl === undefined ? {} : { artUrl: state.artUrl }),
        position: state.position,
        duration: state.duration,
      };
      this.status.media = {
        title: state.title,
        artist: state.artist,
        playing: state.playing,
      };
    }
    this.miniPlayer?.update(this.mediaTrack);
    this.dockEqualizer.update(
      this.mediaTrack,
      this.settings.get().dockEqualizer && this.settings.get().dock !== "off",
    );
  }

  /**
   * Infinity's mpv is controlled over its IPC socket.  Use that route first;
   * playerctl remains the fallback for other MPRIS players and older images.
   */
  private mediaControl(action: string, value?: number): void {
    // The backend player-command route owns Infinity's mpv IPC socket.  For a
    // third-party MPRIS player use playerctl directly; otherwise a backend
    // no-op would swallow the command.
    const player = this.mediaTrack?.player ?? "";
    if (player !== "" && !/(mpv|infinity)/i.test(player)) {
      this.mediaControlFallback(action, value);
      return;
    }
    const body: Record<string, unknown> = { action };
    if (value !== undefined) body.value = value;
    const fallback = (): void => this.mediaControlFallback(action, value);
    void this.legacyClient()
      .post("/api/media/player-command", body)
      .then((result) => {
        if (!result.ok) {
          fallback();
          return;
        }
        this.refreshMedia(true);
      })
      .catch(fallback);
  }

  private mediaControlFallback(action: string, value?: number): void {
    const done = (): void => { void this.refreshMedia(true); };
    if (action === "toggle") {
      void this.mediaPlayer.playPause().then(done);
    } else if (action === "prev") {
      void this.mediaPlayer.previous().then(done);
    } else if (action === "next") {
      void this.mediaPlayer.next().then(done);
    } else if (action === "seek" && value !== undefined) {
      void this.mediaPlayer.seek(value).then(done);
    } else if (action === "stop") {
      void this.runText(["playerctl", "stop"]).then(done);
    } else if (action === "speed" && value !== undefined) {
      void this.runText(["playerctl", "rate", String(value)]).then(done);
    }
  }

  private openMiniPlayer(): void {
    if (this.miniPlayer !== null && this.miniPlayer.isOpen) {
      this.miniPlayer.focus();
      return;
    }
    if (this.miniPlayer === null) {
      this.miniPlayer = new MiniPlayer({
        host: this.overlayLayer,
        lang: this.settings.get().language,
        track:
          this.mediaTrack ?? {
            active: false,
            playing: false,
            title: "",
            artist: "",
            position: 0,
            duration: 0,
          },
        actions: {
          playPause: () => {
            this.mediaControl("toggle");
          },
          previous: () => {
            this.mediaControl("prev");
          },
          next: () => {
            this.mediaControl("next");
          },
          seek: (seconds) => {
            this.mediaControl("seek", seconds);
          },
          volume: (value) => {
            void this.mediaPlayer.volume(value);
          },
          speed: (value) => {
            this.mediaControl("speed", value);
          },
          stop: () => {
            this.mediaControl("stop");
          },
          tracks: async () => {
            const empty = { audio: [], subtitle: [], audio_selected: "", subtitle_selected: "" };
            const result = await this.legacyClient().get<Record<string, unknown>>("/api/media/tracks");
            if (!result.ok || result.value === null || typeof result.value !== "object") return empty;
            const payload = result.value as Record<string, unknown>;
            const rows = (kind: "audio" | "subtitle"): MiniPlayerTrackInfo[] => {
              const list = payload[kind];
              if (!Array.isArray(list)) return [];
              return list.flatMap((entry) => {
                if (entry === null || typeof entry !== "object") return [];
                const row = entry as Record<string, unknown>;
                return [{
                  id: String(row.id ?? ""),
                  title: String(row.title ?? ""),
                  lang: String(row.lang ?? ""),
                  codec: String(row.codec ?? ""),
                  selected: row.selected === true,
                }];
              });
            };
            return {
              audio: rows("audio"),
              subtitle: rows("subtitle"),
              audio_selected: String(payload.audio_selected ?? ""),
              subtitle_selected: String(payload.subtitle_selected ?? ""),
            };
          },
          audioTrack: (id) => {
            void this.legacyClient()
              .post("/api/media/player-command", { action: "audio-track", value: id })
              .then(() => this.refreshMedia(true));
          },
          subtitleTrack: (id) => {
            void this.legacyClient()
              .post("/api/media/player-command", { action: "subtitle-track", value: id })
              .then(() => this.refreshMedia(true));
          },
          queue: async () => {
            const empty = { items: [], index: -1 };
            const result = await this.legacyClient().get<Record<string, unknown>>("/api/media/status");
            if (!result.ok || result.value === null || typeof result.value !== "object") {
              return empty;
            }
            const payload = result.value as Record<string, unknown>;
            const rows = Array.isArray(payload.playlist) ? payload.playlist : [];
            const items = rows.flatMap((entry) => {
              if (entry === null || typeof entry !== "object") return [];
              const row = entry as Record<string, unknown>;
              const path = typeof row.path === "string" ? row.path : "";
              const title = typeof row.title === "string" ? row.title : "";
              return path === "" && title === "" ? [] : [{ title, path }];
            });
            const rawIndex = Number(payload.playlist_index);
            return {
              items,
              index: Number.isFinite(rawIndex) ? Math.trunc(rawIndex) : -1,
            };
          },
          queueSelect: (index) => {
            void this.legacyClient()
              .post("/api/media/player-command", { action: "playlist-index", value: index })
              .then(() => {
                // /api/media/status caches for 0.7 s; refresh after it expires
                // so the new playlist position is visible immediately.
                window.setTimeout(() => void this.refreshMedia(true), 800);
              });
          },
          openPlayer: () => {
            this.openMediaApp();
            this.miniPlayer?.close();
          },
          collapse: () => this.miniPlayer?.close(),
          close: () => {
            this.miniPlayer?.destroy();
            this.miniPlayer = null;
          },
        },
      });
    }
    this.miniPlayer.open();
    this.miniPlayer.update(
      this.mediaTrack ?? {
        active: false,
        playing: false,
        title: "",
        artist: "",
        position: 0,
        duration: 0,
      },
    );
  }

  /** Open one local video in the floating mini player. */
  private openMiniVideo(path: string): void {
    this.withBackend(() => this.openMiniVideoNow(path));
  }

  private openMiniVideoNow(path: string): void {
    if (path.trim() === "") return;
    if (this.miniVideo === null) {
      this.miniVideo = new MiniVideoPlayer({
        host: this.overlayLayer,
        lang: this.settings.get().language,
        onOpenMedia: (target) => {
          this.openMediaPath(target);
          this.miniVideo?.close();
        },
        onClose: () => this.miniVideo?.close(),
      });
    }
    this.miniVideo.open(path);
  }

  /** Open the floating video player for the last Media-page video request. */
  private openMiniVideoFromSettings(): void {
    this.withBackend(() => this.openMiniVideoFromSettingsNow());
  }

  private openMiniVideoFromSettingsNow(): void {
    void this.legacyClient()
      .get<Record<string, unknown>>("/api/media/settings")
      .then((result) => {
        const value =
          result.ok && result.value !== null && typeof result.value === "object"
            ? result.value
            : {};
        const pick = (entry: unknown): string => {
          if (entry === null || typeof entry !== "object") return "";
          const candidate = (entry as Record<string, unknown>).path;
          return typeof candidate === "string" ? candidate : "";
        };
        const target = pick(value.now_video) || pick(value.mini_video_request);
        if (target !== "") this.openMiniVideo(target);
      })
      .catch(() => undefined);
  }

  /** Hand a concrete file to the full Media page (mpv backend). */
  private openMediaPath(path: string): void {
    const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "media");
    if (page === undefined || path.trim() === "") return;
    this.openLegacyPage(page, `?play=${encodeURIComponent(path)}`);
  }

  /**
   * Hand the current mpv track to the full Media application. The page accepts
   * `?play=<path>&t=<seconds>` and stops backend mpv before starting its own
   * <audio>, so there is one audible stream during the hand-off.
   */
  private openMediaApp(): void {
    this.withBackend(() => this.openMediaAppNow());
  }

  private openMediaAppNow(): void {
    const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "media");
    if (page === undefined) return;
    const open = (params = ""): void => this.openLegacyPage(page, params);
    if (this.mediaTrack === undefined || !this.mediaTrack.active) {
      open();
      return;
    }
    void this.legacyClient()
      .get<Record<string, unknown>>("/api/media/status")
      .then((result) => {
        const payload =
          result.ok && result.value !== null && typeof result.value === "object"
            ? (result.value as Record<string, unknown>)
            : undefined;
        const path = typeof payload?.path === "string" ? payload.path : "";
        if (path === "") {
          open();
          return;
        }
        const rawPosition = Number(payload?.position ?? 0);
        const position = Number.isFinite(rawPosition) && rawPosition > 0
          ? Math.max(0, Math.round(rawPosition))
          : 0;
        open(`?play=${encodeURIComponent(path)}${position > 0 ? `&t=${position}` : ""}`);
      })
      .catch(() => open());
  }

  /**
   * Open several audio files as one mpv queue. The mini player and Media page
   * then share the same playlist, so Next/Previous walk the selection instead
   * of stopping after the first file.
   */
  private openAudioSelection(paths: readonly string[]): boolean {
    const audio = paths.filter((path) => {
      const base = path.split(/[\\/]/).pop() ?? path;
      const ext = base.includes(".") ? `.${base.split(".").pop()?.toLowerCase() ?? ""}` : "";
      return AUDIO_EXTENSIONS.has(ext);
    });
    if (audio.length === 0) return false;
    if (audio.length === 1) {
      this.openLegacyFile(audio[0] ?? "");
      return true;
    }
    const api = this.legacyClient();
    this.openMiniPlayer();
    void api.post("/api/media/play", { path: audio[0], playlist: audio }).then((result) => {
      if (!result.ok) {
        this.showNotice(
          this.settings.get().language === "ru"
            ? "Не удалось запустить выбранные треки"
            : "Could not start the selected tracks",
        );
        return;
      }
      window.setTimeout(() => void this.refreshMedia(true), 250);
    });
    return true;
  }

  private insertDictatedText(text: string): void {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      if (active.disabled || active.readOnly || active.type === "password") {
        this.showNotice(text);
        void this.runText(["sh", "-c", `printf %s ${shellQuote(text)} | wl-copy 2>/dev/null || true`]);
        return;
      }
      const start = active.selectionStart ?? active.value.length;
      const end = active.selectionEnd ?? start;
      active.setRangeText(text, start, end, "end");
      active.dispatchEvent(new Event("input", { bubbles: true }));
      active.focus();
      return;
    }
    if (active instanceof HTMLElement && active.isContentEditable) {
      const selection = window.getSelection();
      if (selection !== null && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        active.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        return;
      }
    }
    // External app or no DOM caret: try the Wayland virtual keyboard, then
    // fall back to the clipboard so the text is never lost.
    void this.runText(["sh", "-c", `wtype -- ${shellQuote(text)} 2>/dev/null || printf %s ${shellQuote(text)} | wl-copy 2>/dev/null || true`]);
  }

  private startStatusPolling(): void {
    let inFlight = false;
    const schedule = (): void => {
      if (this.destroyed) return;
      if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
      if (this.shellInactive()) return;
      const delay = this.popover === "none" ? 15000 : 5000;
      this.refreshTimer = window.setTimeout(() => {
        this.refreshTimer = undefined;
        void tick();
      }, delay);
    };
    const tick = async (): Promise<void> => {
      if (this.destroyed || this.shellInactive() || inFlight) return;
      inFlight = true;
      try {
        await this.refreshStatus();
      } finally {
        inFlight = false;
        schedule();
      }
    };
    const resume = (): void => {
      if (this.destroyed) return;
      if (this.shellInactive()) {
        if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
        this.refreshTimer = undefined;
        return;
      }
      if (this.refreshTimer === undefined && !inFlight) void tick();
    };
    this.pollingResumers.push(resume);
    this.cleanups.push(() => {
      const index = this.pollingResumers.indexOf(resume);
      if (index >= 0) this.pollingResumers.splice(index, 1);
      if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
    });
    resume();
  }

  private async refreshStatus(forceNetwork = false): Promise<void> {
    const panel = await this.readMonitorPanel();
    if (
      panel !== undefined &&
      panel.audio !== undefined &&
      panel.battery !== undefined &&
      panel.brightness !== undefined &&
      panel.bluetooth !== undefined &&
      panel.network_name !== undefined
    ) {
      if (panel.audio.ok === true) {
        this.status.volume = clamp(Math.round(panel.audio.volume ?? 0), 0, 100);
        this.status.muted = panel.audio.muted === true;
      }
      let ssid = forceNetwork ? "" : (panel.network_ssid ?? "").trim();
      const connection = forceNetwork ? "" : (panel.network_name ?? "").trim();
      if (forceNetwork) {
        // Opening the Wi-Fi panel or receiving a NetworkManager event must not
        // trust the daemon's cached SSID; ask NetworkManager once directly.
        const direct = await this.readNetwork();
        this.status.wifi = direct.wifi;
        this.status.network = direct.name;
      } else {
        if (ssid === "" && connection !== "" && this.popover !== "none") {
          // The monitor can report a connection profile while its SSID probe
          // fails (nmcli marks the active row as "yes" or "*" depending on the
          // version).  Ask NetworkManager while a panel is open, never on the
          // 15 s background tick: each readNetwork() spawns nmcli processes.
          const direct = await this.readNetwork();
          if (direct.wifi && direct.name !== "") ssid = direct.name;
        }
        this.status.wifi = ssid !== "";
        this.status.network = ssid !== "" ? ssid : connection;
        if (this.status.network === "" && this.popover !== "none") {
          // An older monitor, or nmcli failing in its environment, leaves both
          // fields empty.  Ask NetworkManager directly before showing offline:
          // a Hyper-V VM has a wired connection with no SSID.
          const fallback = await this.readNetwork();
          if (fallback.name !== "") {
            this.status.wifi = fallback.wifi;
            this.status.network = fallback.name;
          }
        }
      }
      if (panel.battery?.present === true) {
        this.status.battery = clamp(Math.round(panel.battery.percent ?? 0), 0, 100);
        this.status.charging = panel.battery.charging === true;
      } else {
        this.status.battery = undefined;
      }
      this.updateWallpaperPause();
      if (panel.brightness?.present === true) {
        this.status.brightness = clamp(Math.round(panel.brightness.percent ?? 0), 0, 100);
      }
      this.status.bluetooth = panel.bluetooth?.powered === true;
      this.applyStatusUi();
      void this.refreshBatteryDetails();
      return;
    }

    // No live monitor JSON.  Idle background polling must not spawn
    // pactl/nmcli/bluetoothctl/brightnessctl every 15 s.  Refresh the full
    // status when a panel/popover is open or an action forces it; battery
    // files are plain file reads and stay current on the background tick.
    if (!forceNetwork && this.popover === "none") {
      await this.refreshBatteryDetails();
      this.applyStatusUi();
      return;
    }

    const [volume, mute, wifi, battery, bluetooth, brightness] = await Promise.all([
      this.runText(["pactl", "get-sink-volume", "@DEFAULT_SINK@"], 5),
      this.runText(["pactl", "get-sink-mute", "@DEFAULT_SINK@"], 5),
      this.readNetwork(),
      this.readBattery(),
      this.runText(["bluetoothctl", "show"], 6),
      this.runText(["brightnessctl", "-m"], 5),
    ]);

    const volumeMatch = /(\d+)%/.exec(volume);
    if (volumeMatch !== null) this.status.volume = clamp(Number(volumeMatch[1]), 0, 100);
    if (mute !== "") this.status.muted = /yes/i.test(mute);
    this.status.wifi = wifi.wifi;
    this.status.network = wifi.name;
    if (battery !== undefined) {
      this.status.battery = battery.percent;
      this.status.charging = battery.charging;
    }
    this.updateWallpaperPause();
    if (bluetooth !== "") this.status.bluetooth = /Powered:\s*yes/i.test(bluetooth);
    const brightnessMatch = /(\d+)%/.exec(brightness);
    if (brightnessMatch !== null) this.status.brightness = clamp(Number(brightnessMatch[1]), 0, 100);
    this.applyStatusUi();
    void this.refreshBatteryDetails();
  }

  private async refreshBatteryDetails(): Promise<void> {
    const details = await readBatteryDetails((path) => this.readText(path));
    if (details === undefined) return;
    this.batteryDetails = details;
    this.status.battery = details.percent;
    this.status.charging = details.charging;
    this.updateWallpaperPause();
    if (details.charging) {
      this.batterySessionStart = undefined;
    } else if (this.batterySessionStart === undefined) {
      this.batterySessionStart = Date.now();
    }
    this.batteryHistory.record({
      t: Date.now(),
      p: details.percent,
      w: details.powerW,
      c: details.charging,
    });
    if (this.popover === "battery") this.renderPopover();
    this.updateStatusUi();
  }

  private applyStatusUi(): void {
    this.status.trayCount = this.domicile.tray.items?.length ?? 0;
    const shape = `${this.status.battery !== undefined}|${this.status.trayCount}`;
    if (shape !== this.panelShape) {
      this.panelShape = shape;
      this.renderPanels();
    } else {
      this.updateStatusUi();
    }
    if (
      (this.popover === "control" || this.popover === "volume") &&
      !this.popoverHasFocus()
    ) {
      this.renderPopover();
    }
  }

  private async runText(argv: string[], timeoutSeconds?: number): Promise<string> {
    try {
      const command =
        timeoutSeconds === undefined
          ? argv
          : ["timeout", String(Math.max(1, Math.round(timeoutSeconds))), ...argv];
      const result = await this.domicile.processes.run(command);
      const ran = resultOr<{ stdout?: string }>(result, {});
      return typeof ran.stdout === "string" ? ran.stdout : "";
    } catch {
      return "";
    }
  }

  private async readText(path: string): Promise<string> {
    try {
      const result = await this.domicile.files.readText(path);
      return resultOr<string>(result, "");
    } catch {
      return "";
    }
  }

  /**
   * Read the Rust monitor's JSON through the files API. This keeps the panel
   * and media state off `processes.run`: the engine creates a process (and
   * associated IPC/threads) for every run, which added up badly during idle
   * polling. The daemon already samples these values once a second.
   */
  private monitorPathList(kind: "panel" | "full"): Promise<readonly string[]> {
    if (this.monitorPaths !== null) return Promise.resolve(this.monitorPaths[kind]);
    this.monitorPathsPromise ??= resolveMonitorUid((argv) => this.runText(argv)).then(
      (uid) => monitorPathsForUid(uid),
    );
    return this.monitorPathsPromise.then((paths) => {
      this.monitorPaths = paths;
      return paths[kind];
    });
  }

  private async readMonitorPanel(): Promise<MonitorPanel | undefined> {
    for (const path of await this.monitorPathList("panel")) {
      const raw = await this.readText(path);
      if (raw.trim() === "") continue;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        const panel = parsed as MonitorPanel;
        if (typeof panel.timestamp !== "number") continue;
        if (Date.now() / 1000 - panel.timestamp > 20) continue;
        return panel;
      } catch {
        // A torn read should not break the panel; try the next location.
      }
    }
    return undefined;
  }

  private async readBattery(): Promise<{ percent: number; charging: boolean } | undefined> {
    for (const name of ["BAT0", "BAT1", "BAT2"]) {
      const capacity = await this.readText(`/sys/class/power_supply/${name}/capacity`);
      if (capacity === "") continue;
      const percent = Number(capacity.trim());
      if (!Number.isFinite(percent)) continue;
      const status = await this.readText(`/sys/class/power_supply/${name}/status`);
      return {
        percent: clamp(Math.round(percent), 0, 100),
        charging: /charging|full/i.test(status),
      };
    }
    return undefined;
  }

  private async readNetwork(): Promise<{ wifi: boolean; name: string }> {
    // Wi-Fi first: the panel must show the SSID the user picked, not the
    // NetworkManager profile name (they differ when a profile was renamed).
    // nmcli versions mark the active row with either "yes" or "*".
    const wifi = await this.runText(
      ["nmcli", "-t", "-f", "ACTIVE,SSID", "dev", "wifi", "--rescan", "no"],
      6,
    );
    for (const line of wifi.split("\n")) {
      const fields = nmcliFields(line);
      const active = (fields[0] ?? "").trim();
      const ssid = (fields[1] ?? "").trim();
      if ((active === "yes" || active === "*") && ssid !== "") {
        return { wifi: true, name: ssid };
      }
    }
    const output = await this.runText(
      ["nmcli", "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device", "status"],
      6,
    );
    if (output !== "") {
      for (const line of output.split("\n")) {
        const fields = nmcliFields(line);
        const device = fields[0] ?? "";
        const type = fields[1] ?? "";
        const state = fields[2] ?? "";
        if (!state.startsWith("connected")) continue;
        const name = fields.slice(3).join(":") || device;
        return { wifi: type === "wifi", name };
      }
      return { wifi: false, name: "" };
    }
    return { wifi: false, name: "" };
  }

  private startUnlockRefusals(): void {
    if (this.unlockReaderStarted) return;
    const session = this.domicile.session as DomicileLike["session"] & {
      unlockRefusals?: () => Promise<unknown>;
    };
    if (session.unlockRefusals === undefined) return;
    this.unlockReaderStarted = true;
    void session.unlockRefusals().then(async (result) => {
      const listening = resultOr<{ items?: ReadableStream<{ refusal?: number }> }>(result, {});
      const stream = listening.items;
      if (stream === undefined) return;
      const reader = stream.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          this.showLockError(value?.refusal);
        }
      } catch {
        // A compositor restart ends the stream.
      }
    }).catch(() => {
      // No password service: the lock screen says so when it is shown.
    });
  }

  /**
   * Commands from `domicile send-shell`, which is the bridge an MCP server
   * or the built-in agent uses to rewrite the desktop live:
   *   domicile send-shell set '{"accent":"#ff7ab6","wallpaper":"midnight"}'
   *   domicile send-shell theme dark
   *   domicile send-shell tiling on
   *   domicile send-shell open settings
   */
  private startShellCommands(): void {
    // scripts/patch-domicile-sdk.mjs keeps `{sent, words}` and adds `answer`
    // to the installed SDK 2.2.0 build, so this follows Domicile 1.3's
    // numbered send-shell protocol without a full SDK upgrade.
    const shell = this.domicile.shell as unknown as {
      commands?: (
        help: readonly { usage: string; description: string }[],
        bindings: readonly { mode: string; chord: string; action: string }[],
      ) => Promise<unknown>;
      answer?: (sent: number, ran: unknown) => Promise<unknown>;
    };
    if (typeof shell.commands !== "function" || typeof shell.answer !== "function") {
      return;
    }
    const bindings = Object.entries(this.settings.get().shortcuts).map(([action, chord]) => ({
      mode: "default",
      chord,
      action: `send-shell ${action}`,
    }));
    void shell
      .commands(SHELL_COMMAND_HELP, bindings)
      .then(async (result) => {
        const listening = resultOr<
          { items?: ReadableStream<{ sent: number; words: readonly string[] }> } | undefined
        >(result, undefined);
        if (listening?.items === undefined) return;
        const reader = listening.items.getReader();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value === undefined || !Array.isArray(value.words)) continue;
            const outcome = this.handleShellCommand(value.words);
            const ran =
              typeof outcome === "string"
                ? Result.Err(outcome)
                : outcome.output !== undefined
                  ? Result.Ok({ output: outcome.output })
                  : Result.Ok("ran");
            await shell.answer?.(Number(value.sent), ran);
          }
        } catch {
          // A compositor restart ends the stream.
        }
      })
      .catch(() => {
        // A shell on a compositor without send-shell still works.
      });
  }

  private handleShellCommand(
    command: readonly string[],
  ): string | { output?: string } {
    const [verb = "", ...rest] = command;
    const text = rest.join(" ");
    switch (verb) {
      case "set": {
        try {
          const patch = JSON.parse(text) as Record<string, unknown>;
          this.settings.set(normaliseSettings({ ...this.settings.get(), ...patch }));
          this.showNotice("shell: settings updated");
          return {};
        } catch {
          this.showNotice("shell: invalid JSON");
          return "invalid JSON";
        }
      }
      case "theme": {
        if (this.designLocksTheme()) {
          this.showDesignThemeLockNotice();
          return {};
        }
        const theme = text.trim() === "light" ? "light" : "dark";
        this.settings.set({ themeMode: theme });
        try {
          this.domicile.theme.set(theme);
        } catch {
          // The shell's own colors still change.
        }
        return {};
      }
      case "accent": {
        if (this.designLocksPalette()) {
          this.showDesignThemeLockNotice();
          return {};
        }
        if (/^#[0-9a-f]{6}$/i.test(text.trim())) this.settings.set({ accent: text.trim() });
        return {};
      }
      case "wallpaper": {
        const wallpaper = text.trim();
        if (["start", "aurora", "midnight", "graphite", "ocean"].includes(wallpaper)) {
          this.settings.set({
            wallpaper: wallpaper as Settings["wallpaper"],
            wallpaperMode: "builtin",
            wallpaperCustom: true,
          });
        }
        return {};
      }
      case "tiling": {
        this.settings.set({ tilingMode: text.trim() !== "off" });
        return {};
      }
      case "layout":
        void this.cycleLayout();
        return {};
      case "companion":
        this.settings.set({ companionEnabled: text.trim() !== "off" });
        return {};
      case "open": {
        if (text.trim() === "system") this.openSystemSettings();
        else this.openCustomization();
        return {};
      }
      case "launcher":
        this.openLauncher();
        return {};
      case "overview":
        this.cycleOverview(1);
        return {};
      case "notify":
        if (text.trim() !== "") this.showNotice(text);
        return {};
      case "screenshot":
        void this.takeScreenshot(false);
        return {};
      case "screenshot-region":
        void this.captureForEditor(true);
        return {};
      case "screenshot-app": {
        const mode = text.trim().toLowerCase();
        void this.captureForEditor(mode !== "full");
        return {};
      }
      case "lock":
        this.domicile.session.lock();
        return {};
      default:
        return `unknown shell command: ${verb}`;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Panel and dock                                                      */
  /* ------------------------------------------------------------------ */

  private renderPanels(): void {
    this.clearHoverTimers();
    this.invalidateMeasuredWorkArea();
    const settings = this.settings.get();
    const panelDesign =
      settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
    if (panelDesign !== "notch") this.notchOpen = false;
    const displays = this.domicile.displays.list;
    const list =
      displays === undefined || displays.length === 0
        ? [{ name: "primary", x: 0, y: 0, width: globalThis.innerWidth, height: globalThis.innerHeight }]
        : displays;
    replace(this.panelLayer);
    this.panelTaskSignature = "";
    this.clockEls = [];
    this.statusEls = [];
    const position = effectivePanelPosition(settings);
    const side = position === "left" || position === "right";
    const focusedWindow =
      this.wm.focusedKey === undefined ? undefined : this.wm.windows.get(this.wm.focusedKey);
    const panelAutoHide =
      settings.panelAutoHide || (panelDesign === "windows11" && settings.dockAutoHide);
    const panelSmartHide =
      settings.panelSmartHide || (panelDesign === "windows11" && settings.dockSmartHide);
    const panelSmartHidden =
      panelSmartHide &&
      focusedWindow !== undefined &&
      focusedWindow.minimized !== true &&
      (focusedWindow.maximized === true || focusedWindow.fullscreen === true);
    for (const [index, display] of list.entries()) {
      const slot = h("div", {
        class: "panel-slot",
        dataset: { display: display.name },
        style: {
          left: `${display.x}px`,
          top: `${display.y}px`,
          width: `${display.width}px`,
          height: `${display.height}px`,
        },
      });
      const panel = h("div", {
        class:
          `panel panel-${side ? `side-${position}` : position}` +
          `${panelAutoHide ? " panel-auto-hide" : ""}` +
          `${panelSmartHidden ? " panel-smart-hide" : ""}`,
        dataset: { display: display.name },
      });
      const left = h("div", { class: "panel-left" });
      if (index === 0) {
        if (settings.panelShowBrand) {
          left.append(
            h(
              "button",
              {
                class: "panel-brand",
                attrs: { "aria-label": this.i18n.t("panel.launcher"), title: this.i18n.t("panel.launcher") },
                on: { click: () => this.openLauncher() },
              },
              icon("infinity", 22),
              h("span", { class: "panel-brand-text", text: this.i18n.t("app.name") }),
            ),
          );
        }
        if (settings.panelShowWorkspaces) left.append(this.renderWorkspaces());
        if (panelDesign === "windows11") {
          left.append(h("div", { class: "panel-tasks" }));
        }
        if (settings.panelShowActiveTitle) {
          // macOS names the active application in the menu bar, not the
          // document title. Keep the fuller title in every other pack.
          const macApp =
            panelDesign === "macos" && focusedWindow !== undefined
              ? this.catalog.findForWindow(focusedWindow.appId, focusedWindow.appId)?.name ??
                focusedWindow.title.split(" - ")[0]?.trim()
              : undefined;
          left.append(
            h("span", {
              class: "panel-active-title",
              text: macApp ?? focusedWindow?.title ?? "",
              attrs: { "aria-live": "polite" },
            }),
          );
        }
        if (panelDesign === "macos" && settings.panelShowMacMenus) {
          left.append(this.renderMacMenus());
        }
      } else {
        left.append(h("span", { class: "panel-display-name", text: display.name }));
      }

      const center = h("div", { class: "panel-center" });
      const now = new Date();
      const time = h("span", {
        class: "clock-time",
        text: formatTime(
          now,
          settings.clockSeconds,
          settings.language,
          settings.clockFormat === "12h",
        ),
      });
      const date = h("span", {
        class: "clock-date",
        text: formatDate(now, settings.language),
      });
      const clock = h(
        "button",
        {
          class: "panel-clock",
          attrs: { "aria-label": this.i18n.t("panel.clock"), title: this.i18n.t("panel.clock") },
          on: { click: () => this.togglePopover("calendar") },
        },
        time,
        date,
      );
      const clockInTray =
        panelDesign === "windows11" && !settings.panelClockCentered;
      if (settings.panelShowClock) {
        if (settings.panelClockCentered) center.append(clock);
        else if (!clockInTray) left.append(clock);
        this.clockEls.push({ time, date });
      }

      const right = h("div", { class: "panel-right" });
      const notchPanel = panelDesign === "notch" && index === 0;
      if (index === 0) right.append(...this.renderStatusButtons(notchPanel));
      if (clockInTray && settings.panelShowClock) right.append(clock);
      panel.append(left, center, right);
      if (notchPanel) {
        panel.classList.add("notch-island");
        panel.classList.toggle("notch-open", this.notchOpen);
        panel.append(this.notchBody());
        panel.addEventListener("click", (event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (target.closest("button, input, select, textarea, a, .notch-body") !== null) return;
          this.toggleNotch("control");
        });
        this.syncNotchPanelButtons(panel);
      }
      if (panelAutoHide || panelSmartHide) {
        const hotzone = h("div", { class: `panel-hotzone panel-hotzone-${position}` });
        const show = (): void => panel.classList.add("panel-visible");
        const hide = (): void => panel.classList.remove("panel-visible");
        hotzone.addEventListener("pointerenter", show);
        // The visible panel overlaps the hotzone. Do not hide when the
        // pointer crossed from the hotzone into the panel itself.
        hotzone.addEventListener("pointerleave", () => {
          if (!panel.matches(":hover")) hide();
        });
        panel.addEventListener("pointerenter", show);
        panel.addEventListener("pointerleave", hide);
        panel.addEventListener("focusin", show);
        panel.addEventListener("focusout", hide);
        slot.append(hotzone);
      }
      slot.append(panel);
      this.panelLayer.append(slot);
    }
    this.renderPanelTasks();
    this.renderExtraPanels(
      settings,
      list[0] ?? {
        name: "primary",
        x: 0,
        y: 0,
        width: globalThis.innerWidth,
        height: globalThis.innerHeight,
      },
    );
    this.bindPanelHoverPopovers();
    this.status.trayCount = this.domicile.tray.items?.length ?? 0;
    this.panelShape = `${this.status.battery !== undefined}|${this.status.trayCount}`;
    this.syncConstructorNativeChrome();
    // Maximized and tiled windows are positioned from the rendered panel
    // geometry, so re-fit them as soon as the new panel exists.
    this.wm.applyLayout();
  }

  /** Update smart-hide classes without rebuilding the panel on every focus. */
  private updatePanelSmartVisibility(): void {
    const settings = this.settings.get();
    const panelDesign =
      settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
    const focused =
      this.wm.focusedKey === undefined ? undefined : this.wm.windows.get(this.wm.focusedKey);
    const enabled =
      settings.panelSmartHide || (panelDesign === "windows11" && settings.dockSmartHide);
    const hidden =
      enabled &&
      focused !== undefined &&
      focused.minimized !== true &&
      (focused.maximized === true || focused.fullscreen === true);
    for (const panel of this.panelLayer.querySelectorAll<HTMLElement>(".panel")) {
      const was = panel.classList.contains("panel-smart-hide");
      if (was === hidden) continue;
      panel.classList.toggle("panel-smart-hide", hidden);
      if (hidden) panel.classList.remove("panel-visible");
    }
  }

  /**
   * Additional panel strips. Each lives in its own wrapper carrying the
   * selected pack's design attribute, so two bars can use two packs without
   * their selectors bleeding into each other.
   */
  private renderExtraPanels(
    settings: Settings,
    display: { name: string; x: number; y: number; width: number; height: number },
  ): void {
    replace(this.extraPanelLayer);
    for (const extra of settings.extraPanels) {
      const design: ShellDesignId =
        extra.design === "inherit" ? settings.shellDesign : extra.design;
      const position = extra.position;
      const side = position === "left" || position === "right";
      const width = side ? settings.panelSideWidth : display.width;
      const height = side ? display.height : settings.panelHeight;
      const left =
        position === "right" ? display.x + display.width - width : display.x;
      const top = side
        ? display.y
        : position === "top"
          ? display.y
          : display.y + display.height - height;
      const slot = h("div", {
        class: "panel-slot",
        dataset: {
          shellDesign: design,
          theme: this.desktop.dataset.theme ?? this.theme,
          panel: position,
        },
      });
      const panel = h("div", {
        class: `panel panel-${position} panel-extra`,
        style: {
          left: `${left}px`,
          top: `${top}px`,
          width: `${width}px`,
          height: `${height}px`,
        },
      });
      if (position === "top" || position === "bottom") {
        panel.style.setProperty(
          "top",
          position === "top" ? `${display.y}px` : "auto",
          "important",
        );
        panel.style.setProperty(
          "bottom",
          position === "bottom"
            ? `${globalThis.innerHeight - (display.y + display.height)}px`
            : "auto",
          "important",
        );
      } else {
        panel.style.setProperty(
          "left",
          position === "left" ? `${display.x}px` : "auto",
          "important",
        );
        panel.style.setProperty(
          "right",
          position === "right"
            ? `${globalThis.innerWidth - (display.x + display.width)}px`
            : "auto",
          "important",
        );
        panel.style.setProperty("top", `${display.y}px`, "important");
        panel.style.setProperty("bottom", "auto", "important");
      }
      const leftBox = h("div", { class: "panel-left" });
      if (settings.panelShowBrand) {
        leftBox.append(
          h(
            "button",
            {
              class: "panel-brand",
              attrs: { "aria-label": this.i18n.t("panel.launcher"), title: this.i18n.t("panel.launcher") },
              on: { click: () => this.openLauncher() },
            },
            icon("infinity", 22),
            h("span", { class: "panel-brand-text", text: this.i18n.t("app.name") }),
          ),
        );
      }
      if (settings.panelShowWorkspaces) leftBox.append(this.renderWorkspaces());
      if (settings.panelShowActiveTitle) {
        const focused =
          this.wm.focusedKey === undefined ? undefined : this.wm.windows.get(this.wm.focusedKey);
        const macApp =
          design === "macos" && focused !== undefined
            ? this.catalog.findForWindow(focused.appId, focused.appId)?.name ??
              focused.title.split(" - ")[0]?.trim()
            : undefined;
        leftBox.append(
          h("span", {
            class: "panel-active-title",
            text: macApp ?? focused?.title ?? "",
            attrs: { "aria-live": "polite" },
          }),
        );
      }
      if (design === "macos" && settings.panelShowMacMenus) leftBox.append(this.renderMacMenus());

      const centerBox = h("div", { class: "panel-center" });
      const now = new Date();
      const time = h("span", {
        class: "clock-time",
        text: formatTime(
          now,
          settings.clockSeconds,
          settings.language,
          settings.clockFormat === "12h",
        ),
      });
      const date = h("span", {
        class: "clock-date",
        text: formatDate(now, settings.language),
      });
      const clock = h(
        "button",
        {
          class: "panel-clock",
          attrs: { "aria-label": this.i18n.t("panel.clock"), title: this.i18n.t("panel.clock") },
          on: { click: () => this.togglePopover("calendar") },
        },
        time,
        date,
      );
      const clockInTray = design === "windows11" && !settings.panelClockCentered;
      if (settings.panelShowClock) {
        if (settings.panelClockCentered) centerBox.append(clock);
        else if (!clockInTray) leftBox.append(clock);
        this.clockEls.push({ time, date });
      }

      const rightBox = h("div", { class: "panel-right" });
      rightBox.append(...this.renderStatusButtons(false));
      if (clockInTray && settings.panelShowClock) rightBox.append(clock);
      panel.append(leftBox, centerBox, rightBox);
      slot.append(panel);
      this.extraPanelLayer.append(slot);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Dynamic notch                                                       */
  /* ------------------------------------------------------------------ */

  private notchBody(): HTMLElement {
    const body = h("div", { class: "notch-body" });
    body.dataset.tab = this.notchTab;
    body.dataset.signature = this.notchSignature();
    const count = this.domicile.notifications.list?.length ?? 0;
    const tabs = h("nav", { class: "notch-tabs" });
    const definitions: readonly [NotchTab, string][] = [
      ["control", this.i18n.t("control.title")],
      ["notifications", this.i18n.t("notif.title")],
      ["media", this.i18n.t("control.media")],
    ];
    for (const [id, label] of definitions) {
      const badge =
        id === "notifications" && count > 0
          ? h("span", {
              class: "notch-tab-badge",
              text: count > 99 ? "99+" : String(count),
            })
          : null;
      tabs.append(
        h(
          "button",
          {
            class: `notch-tab ${this.notchTab === id ? "active" : ""}`.trim(),
            dataset: { tab: id },
            attrs: { type: "button" },
            on: { click: () => this.setNotchTab(id) },
          },
          h("span", { text: label }),
          badge,
        ),
      );
    }
    const panes = h(
      "div",
      { class: "notch-panes" },
      h("section", { class: "notch-pane", dataset: { pane: "control" } }, this.notchControlPane()),
      h(
        "section",
        { class: "notch-pane", dataset: { pane: "notifications" } },
        this.notchNotificationsPane(),
      ),
      h("section", { class: "notch-pane", dataset: { pane: "media" } }, this.notchMediaPane()),
    );
    body.append(tabs, panes, this.notchFooter());
    body.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".notch-tab") !== null) return;
      // Re-rendering on a click inside an input would blur an inline reply or
      // interrupt a range drag before the first movement.
      if (target.closest("input, select, textarea") !== null) return;
      if (target.closest("button") === null) return;
      window.setTimeout(() => this.refreshNotchBody(true), 180);
    });
    return body;
  }

  private notchControlPane(): HTMLElement {
    const pane = h("div", { class: "notch-control-pane" });
    const quick = h("div", { class: "quick-grid notch-quick-grid" });
    const toggles: HTMLElement[] = [];
    if (this.controlVisible("wifi")) {
      toggles.push(
        this.quickToggle("wifi", this.i18n.t("control.wifi"), this.status.wifiRadio, () => {
          void this.toggleWifiRadio();
        }),
      );
    }
    if (this.controlVisible("bluetooth")) {
      toggles.push(
        this.quickToggle(
          "bluetooth",
          this.i18n.t("control.bluetooth"),
          this.status.bluetooth,
          () => {
            void this.runText([
              "bluetoothctl",
              "power",
              this.status.bluetooth ? "off" : "on",
            ]).then(() => this.refreshStatus());
          },
        ),
      );
    }
    if (this.controlVisible("dnd")) {
      toggles.push(
        this.quickToggle(
          "bell",
          this.i18n.t("control.dnd"),
          this.settings.get().notificationDoNotDisturb,
          () => {
            this.settings.set({
              notificationDoNotDisturb: !this.settings.get().notificationDoNotDisturb,
            });
          },
        ),
      );
    }
    if (this.controlVisible("nightLight")) {
      toggles.push(
        this.quickToggle("sun", this.i18n.t("control.nightLight"), this.nightLight, () => {
          this.nightLight = !this.nightLight;
          void this.domicile.displays.setColorTemperature?.(this.nightLight ? 4000 : 6500);
          this.refreshNotchBody(true);
        }),
      );
    }
    if (toggles.length > 0) {
      quick.append(...toggles);
      pane.append(quick);
    }
    if (this.controlVisible("volume")) {
      pane.append(
        this.slider(
          "volume",
          this.i18n.t("control.volume"),
          this.status.muted ? 0 : this.status.volume,
          (value) => this.setVolume(value),
          () => this.refreshNotchBody(true),
        ),
      );
    }
    if (this.controlVisible("brightness")) {
      pane.append(
        this.slider(
          "sun",
          this.i18n.t("control.brightness"),
          this.status.brightness,
          (value) => this.setBrightness(value),
          () => this.refreshNotchBody(true),
        ),
      );
    }
    return pane;
  }

  private notchNotificationsPane(): HTMLElement {
    const pane = h("div", { class: "notch-notifications-pane" });
    pane.append(this.notificationsContent());
    return pane;
  }

  private notchMediaPane(): HTMLElement {
    const pane = h("div", { class: "notch-media-pane" });
    const media = this.status.media;
    if (media === undefined) {
      pane.append(
        h(
          "div",
          { class: "notch-empty" },
          icon("volume", 22),
          h("b", { text: this.i18n.t("notch.noMedia") }),
        ),
      );
      return pane;
    }
    const action = (iconName: string, label: string, command: string): HTMLElement =>
      h(
        "button",
        {
          class: "notch-media-control",
          attrs: { type: "button", title: label, "aria-label": label },
          on: {
            click: () => {
              const action = command === "play-pause"
                ? "toggle"
                : command === "previous"
                  ? "prev"
                  : command;
              this.mediaControl(action);
            },
          },
        },
        icon(iconName, 14),
      );
    pane.append(
      h(
        "div",
        { class: "notch-now" },
        h("span", { class: "notch-now-art" }, icon("volume", 20)),
        h(
          "div",
          { class: "notch-now-copy" },
          h("b", { text: media.title }),
          h("span", { text: media.artist === "" ? this.i18n.t("control.media") : media.artist }),
        ),
        h(
          "div",
          { class: "notch-now-actions" },
          action("previous", this.i18n.t("control.previous"), "previous"),
          action(
            media.playing ? "pause" : "play",
            media.playing ? this.i18n.t("control.pause") : this.i18n.t("control.play"),
            "play-pause",
          ),
          action("next", this.i18n.t("control.next"), "next"),
        ),
      ),
      h(
        "button",
        {
          class: "notch-open-player",
          attrs: { type: "button" },
          on: { click: () => this.openMiniPlayer() },
        },
        icon("play", 14),
        h("span", { text: this.i18n.t("notch.openPlayer") }),
      ),
    );
    return pane;
  }

  private notchFooter(): HTMLElement {
    const status = h("div", { class: "notch-footer-status" });
    if (this.status.battery !== undefined) {
      status.append(
        icon(this.status.charging ? "batteryCharging" : "battery", 13),
        h("span", { text: `${this.status.battery}%` }),
      );
    }
    if (this.status.network !== "") {
      status.append(
        icon(this.status.wifi ? "wifi" : "ethernet", 13),
        h("span", { text: this.status.network }),
      );
    }
    return h(
      "div",
      { class: "notch-footer" },
      status,
      h(
        "button",
        {
          class: "notch-launcher-button",
          attrs: { type: "button" },
          on: { click: () => this.openLauncher() },
        },
        icon("grid", 14),
        h("span", { text: this.i18n.t("launcher.all") }),
      ),
    );
  }

  private notchSignature(): string {
    const notifications = this.domicile.notifications.list ?? [];
    const media = this.status.media;
    return [
      this.status.wifi,
      this.status.bluetooth,
      this.status.network,
      this.status.volume,
      this.status.muted,
      this.status.brightness,
      this.status.battery,
      this.status.charging,
      this.nightLight,
      this.theme,
      this.settings.get().notificationDoNotDisturb,
      media?.title ?? "",
      media?.artist ?? "",
      media?.playing === true,
      notifications.length,
      ...notifications.slice(0, 3).map((item) => `${item.id}:${item.summary}`),
    ].join("\u0001");
  }

  private refreshNotchBody(force = false): void {
    const body = this.panelLayer.querySelector<HTMLElement>(".notch-body");
    if (body === null) return;
    const signature = this.notchSignature();
    if (!force && body.dataset.signature === signature) return;
    body.replaceWith(this.notchBody());
  }

  private setNotchTab(tab: NotchTab): void {
    this.notchTab = tab;
    const body = this.panelLayer.querySelector<HTMLElement>(".notch-body");
    if (body !== null) {
      body.dataset.tab = tab;
      for (const button of body.querySelectorAll<HTMLElement>(".notch-tab")) {
        button.classList.toggle("active", button.dataset.tab === tab);
      }
    }
    this.syncNotchPanelButtons();
  }

  private toggleNotch(tab: NotchTab = "control"): void {
    if (this.notchOpen && this.notchTab === tab) {
      this.notchOpen = false;
      this.syncNotchPanelButtons();
      this.refreshNotchBody(true);
      return;
    }
    if (this.popover !== "none") this.closePopover();
    this.notchTab = tab;
    this.notchOpen = true;
    this.syncNotchPanelButtons();
    this.refreshNotchBody(true);
  }

  private closeNotch(): void {
    if (!this.notchOpen) return;
    this.notchOpen = false;
    this.syncNotchPanelButtons();
    this.refreshNotchBody(true);
  }

  private syncNotchPanelButtons(panel?: HTMLElement): void {
    const target =
      panel ?? this.panelLayer.querySelector<HTMLElement>(".notch-island");
    if (target === null) return;
    target.classList.toggle("notch-open", this.notchOpen);
    for (const button of target.querySelectorAll<HTMLElement>(".panel-button.control")) {
      button.classList.toggle(
        "active",
        this.notchOpen && this.notchTab === "control",
      );
    }
    for (const button of target.querySelectorAll<HTMLElement>(".panel-button.bell")) {
      button.classList.toggle(
        "active",
        this.notchOpen && this.notchTab === "notifications",
      );
    }
  }

  private renderWorkspaces(): HTMLElement {
    const settings = this.settings.get();
    if (settings.workspaceButtonMode === "overview") {
      return h(
        "button",
        {
          class: `workspace-overview ${this.workspaceOverviewOpen ? "active" : ""}`,
          dataset: { workspaceOverview: "true" },
          attrs: {
            title: this.i18n.t("panel.workspacesOverview"),
            "aria-label": this.i18n.t("panel.workspacesOverview"),
          },
          on: {
            click: () => this.toggleWorkspaceOverview(),
            contextmenu: (event) => {
              event.preventDefault();
              this.settings.set({ workspaceButtonMode: "numbers" });
              this.renderPanels();
            },
          },
        },
        icon("layers", 17),
        h("span", { class: "workspace-overview-num", text: String(this.wm.activeWorkspace) }),
      );
    }
    const strip = h("div", {
      class: "workspaces",
      attrs: { role: "tablist", "aria-label": this.i18n.t("panel.workspaces") },
    });
    strip.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.settings.set({ workspaceButtonMode: "overview" });
      this.renderPanels();
    });
    for (let number = 1; number <= settings.workspaces; number += 1) {
      const count = [...this.wm.windows.values()].filter(
        (window) => window.kind !== "popup" && !window.pinned && window.workspace === number,
      ).length;
      const button = h(
        "button",
        {
          class: `workspace ${number === this.wm.activeWorkspace ? "active" : ""}`,
          dataset: { workspace: String(number) },
          attrs: {
            role: "tab",
            "aria-selected": number === this.wm.activeWorkspace,
            title: this.i18n.t("ws.workspace", { n: number }),
          },
          on: {
            click: () => {
              this.wm.switchWorkspace(number);
              this.showOsd("workspace", number * 10, this.i18n.t("osd.workspace", { n: number }));
              this.renderPanels();
            },
          },
        },
        h("span", { class: "workspace-number", text: String(number) }),
        count > 0 ? h("span", { class: "workspace-dot" }) : null,
      );
      strip.append(button);
    }
    return strip;
  }

  private workspaceWindows(number: number): ManagedWindow[] {
    return [...this.wm.windows.values()]
      .filter(
        (window) =>
          window.kind !== "popup" &&
          (window.pinned || window.workspace === number),
      )
      .sort((first, second) => second.z - first.z);
  }

  private toggleWorkspaceOverview(): void {
    if (this.workspaceOverviewOpen) {
      this.closeWorkspaceOverview();
      return;
    }
    this.openWorkspaceOverview();
  }

  private openWorkspaceOverview(): void {
    this.closeLauncher();
    this.closePopover();
    this.shortcutSheet.close();
    if (this.wm.overview) this.wm.setOverview(false);
    this.workspaceOverviewOpen = true;
    this.desktop.classList.add("panel-force-visible");
    this.workspaceOverviewSelected = this.wm.activeWorkspace;
    this.workspaceOverviewReturnKey = this.wm.focusedKey;
    this.renderWorkspaceOverview();
    try {
      this.domicile.windows.focusShell();
    } catch {
      // No seat yet.
    }
    this.updateWorkspaceUi();
  }

  private closeWorkspaceOverview(restoreFocus = true): void {
    if (!this.workspaceOverviewOpen) return;
    this.workspaceOverviewOpen = false;
    if (!this.wm.overview) this.desktop.classList.remove("panel-force-visible");
    this.workspaceOverviewEl?.remove();
    this.workspaceOverviewEl = null;
    const returnKey = this.workspaceOverviewReturnKey;
    this.workspaceOverviewReturnKey = undefined;
    // Focusing the window that opened the overview would drag the active
    // workspace back to that window's workspace.  A card/Enter action already
    // selected its target, so only Escape/outside-click should restore focus.
    if (restoreFocus && returnKey !== undefined && this.wm.windows.has(returnKey)) {
      this.wm.focus(returnKey);
    }
    this.updateWorkspaceUi();
  }

  private renderWorkspaceOverview(): void {
    this.workspaceOverviewEl?.remove();
    const settings = this.settings.get();
    const grid = h("div", { class: "ws-grid", attrs: { role: "listbox" } });
    for (let number = 1; number <= settings.workspaces; number += 1) {
      const windows = this.workspaceWindows(number);
      const active = number === this.wm.activeWorkspace;
      const selected = number === this.workspaceOverviewSelected;
      const card = h(
        "button",
        {
          class: `ws-card${active ? " active" : ""}${selected ? " selected" : ""}`,
          dataset: { wsCard: String(number) },
          attrs: {
            role: "option",
            "aria-selected": selected,
            title: this.i18n.t("ws.workspace", { n: number }),
          },
          on: {
            click: () => this.activateWorkspace(number),
            pointerenter: () => this.selectWorkspaceCard(number),
          },
        },
        h(
          "div",
          { class: "ws-card-head" },
          h("span", { class: "ws-card-num", text: String(number) }),
          active
            ? h("span", { class: "ws-card-active", text: this.i18n.t("ws.overview") })
            : null,
        ),
        h("span", {
          class: "ws-card-count",
          text: this.i18n.t("ws.windowCount", { n: windows.length }),
        }),
        h(
          "div",
          { class: "ws-card-list" },
          ...(windows.length === 0
            ? [h("span", { class: "ws-card-empty", text: this.i18n.t("ws.empty") })]
            : windows
                .slice(0, 3)
                .map((window) =>
                  h("span", { class: "ws-card-window", text: window.title }),
                )),
        ),
        windows.length > 3
          ? h("span", {
              class: "ws-card-more",
              text: `+${windows.length - 3}`,
            })
          : null,
      );
      grid.append(card);
    }
    const overlay = h(
      "div",
      {
        class: "ws-overview",
        attrs: {
          role: "dialog",
          "aria-modal": "true",
          "aria-label": this.i18n.t("panel.workspacesOverview"),
        },
      },
      h(
        "div",
        { class: "ws-overview-panel" },
        h(
          "header",
          { class: "ws-overview-header" },
          h(
            "div",
            { class: "ws-overview-title" },
            icon("layers", 20),
            h("b", { text: this.i18n.t("panel.workspacesOverview") }),
          ),
          h("span", {
            class: "ws-overview-hint",
            text: this.i18n.t("ws.overviewHint"),
          }),
        ),
        grid,
      ),
    );
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) this.closeWorkspaceOverview();
    });
    this.workspaceOverviewEl = overlay;
    this.overlayLayer.append(overlay);
  }

  private selectWorkspaceCard(number: number): void {
    this.workspaceOverviewSelected = number;
    for (const card of this.overlayLayer.querySelectorAll<HTMLElement>("[data-ws-card]")) {
      const selected = Number(card.dataset.wsCard) === number;
      card.classList.toggle("selected", selected);
      card.setAttribute("aria-selected", String(selected));
    }
  }

  private activateWorkspace(number: number): void {
    const target = Math.max(1, Math.min(this.settings.get().workspaces, number));
    this.wm.switchWorkspace(target);
    this.showOsd("workspace", target * 10, this.i18n.t("osd.workspace", { n: target }));
    this.closeWorkspaceOverview(false);
    this.updateWorkspaceUi();
  }

  private renderStatusButtons(notch = false): HTMLElement[] {
    const settings = this.settings.get();
    const buttons: HTMLElement[] = [];
    const tray = this.domicile.tray.items ?? [];
    if (settings.panelShowTray) {
      const trayButton = h(
        "button",
        {
          class: `panel-button tray-button ${this.popover === "tray" ? "active" : ""} ${tray.length === 0 ? "tray-empty" : ""}`.trim(),
          dataset: { status: "tray" },
          attrs: { title: this.i18n.t("panel.tray"), "aria-label": this.i18n.t("panel.tray") },
          on: { click: () => this.togglePopover("tray") },
        },
        ...(tray.length === 0
          ? [icon("tray", 17)]
          : tray.slice(0, 4).map((item) =>
              item.icon === undefined
                ? icon("dot", 16)
                : this.iconImage(item.icon, 16, "dot", "tray-icon"),
            )),
        tray.length > 4 ? h("span", { class: "tray-more", text: `+${tray.length - 4}` }) : null,
      );
      buttons.push(trayButton);
    }

    if (this.status.clipboardCount > 0) {
      buttons.push(
        h(
          "button",
          {
            class: `panel-button clipboard-button ${this.popover === "clipboard" ? "active" : ""}`,
            dataset: { status: "clipboard" },
            attrs: { title: this.i18n.t("panel.clipboard"), "aria-label": this.i18n.t("panel.clipboard") },
            on: { click: () => this.togglePopover("clipboard") },
          },
          icon("clipboard", 17),
          h("span", { class: "panel-badge", text: String(this.status.clipboardCount) }),
        ),
      );
    }

    if (this.recordingPid !== null) {
      buttons.push(
        h(
          "button",
          {
            class: "panel-recording",
            attrs: { title: this.i18n.t("record.active") },
            on: { click: () => void this.toggleRecording() },
          },
          h("span", { class: "panel-recording-dot" }),
          h("span", { text: "REC" }),
        ),
      );
    }

    const network = h(
      "button",
      {
        class: `panel-button ${this.status.network !== "" ? "on" : "off"} ${this.popover === "network" ? "active" : ""}`,
        dataset: { status: "network" },
        attrs: { title: this.i18n.t("panel.network"), "aria-label": this.i18n.t("panel.network") },
        on: { click: () => this.togglePopover("network") },
      },
      icon(this.status.network === "" ? "wifiOff" : this.status.wifi ? "wifi" : "ethernet", 17),
    );
    const networkLabel = h("span", {
      class: "panel-status-text",
      text: this.status.network === "" ? this.i18n.t("status.offline") : this.status.network,
    });
    network.append(networkLabel);
    if (settings.panelShowNetwork) buttons.push(network);
    this.statusEls.push({ label: networkLabel, button: network });

    if (
      settings.showLayoutIndicator &&
      this.keymaps !== undefined &&
      this.keymaps.keymaps.length > 0
    ) {
      const active = this.keymaps.keymaps.find((item) => item.name === this.keymaps?.active);
      const label = this.layoutLabel(this.keymaps.active, active?.description);
      const title = `${this.i18n.t("panel.layout")}: ${active?.description ?? active?.name ?? this.keymaps.active}`;
      buttons.push(
        h(
          "button",
          {
            class: "panel-button layout",
            dataset: { status: "layout" },
            attrs: { title, "aria-label": title },
            on: { click: () => void this.cycleLayout() },
          },
          h("span", {
            class: "panel-status-text",
            text: label,
            style: { fontWeight: "700", letterSpacing: "0.04em" },
          }),
        ),
      );
    }

    const volume = h(
      "button",
      {
        class: `panel-button ${this.status.muted ? "off" : "on"} ${this.popover === "volume" ? "active" : ""}`,
        dataset: { status: "volume" },
        attrs: { title: this.i18n.t("panel.volume"), "aria-label": this.i18n.t("panel.volume") },
        on: { click: () => this.togglePopover("volume") },
      },
      icon(this.status.muted ? "volumeMuted" : "volume", 17),
      h("span", {
        class: "panel-status-text",
        text: this.status.muted ? this.i18n.t("status.muted") : `${this.status.volume}%`,
      }),
    );
    if (settings.panelShowVolume) buttons.push(volume);

    if (settings.panelShowBattery && this.status.battery !== undefined) {
      const label = h("span", {
        class: "panel-status-text",
        text: `${this.status.battery}%`,
      });
      const battery = h(
        "button",
        {
          class: `panel-button battery ${this.status.charging ? "charging" : ""}`,
          dataset: { status: "battery" },
          attrs: { title: this.i18n.t("panel.battery"), "aria-label": this.i18n.t("panel.battery") },
          on: { click: () => this.togglePopover("battery") },
        },
        batteryGauge(this.status.battery, this.status.charging, true),
        label,
      );
      buttons.push(battery);
      this.statusEls.push({ label, button: battery });
    }

    const notifications = this.domicile.notifications.list ?? [];
    const bell = h(
      "button",
      {
        class: `panel-button bell ${
          notch
            ? this.notchOpen && this.notchTab === "notifications"
              ? "active"
              : ""
            : this.popover === "notifications"
              ? "active"
              : ""
        }`.trim(),
        dataset: { status: "notifications" },
        attrs: {
          title: this.i18n.t("panel.notifications"),
          "aria-label": this.i18n.t("panel.notifications"),
        },
        on: {
          click: () =>
            notch ? this.toggleNotch("notifications") : this.togglePopover("notifications"),
        },
      },
      icon("bell", 18),
      notifications.length > 0
        ? h("span", { class: "badge", text: notifications.length > 99 ? "99+" : String(notifications.length) })
        : null,
    );
    if (settings.panelShowNotifications) buttons.push(bell);

    const overview = h(
      "button",
      {
        class: `panel-button overview-button ${this.wm.overview ? "active" : ""}`,
        dataset: { status: "overview" },
        attrs: {
          title: this.i18n.t("panel.overview"),
          "aria-label": this.i18n.t("panel.overview"),
        },
        on: {
          click: () => {
            this.wm.setOverview(!this.wm.overview);
            this.renderPanels();
          },
        },
      },
      icon("layers", 18),
    );
    if (settings.panelShowOverview && settings.workspaceButtonMode !== "overview") buttons.push(overview);

    const control = h(
      "button",
      {
        class: `panel-button control ${
          notch
            ? this.notchOpen && this.notchTab === "control"
              ? "active"
              : ""
            : this.popover === "control"
              ? "active"
              : ""
        }`.trim(),
        attrs: { title: this.i18n.t("panel.control"), "aria-label": this.i18n.t("panel.control") },
        on: {
          click: () => (notch ? this.toggleNotch("control") : this.togglePopover("control")),
        },
      },
      icon("grid", 18),
    );
    if (settings.panelShowControl) buttons.push(control);

    const power = h(
      "button",
      {
        class: `panel-button power ${this.popover === "power" ? "active" : ""}`,
        attrs: { title: this.i18n.t("panel.power"), "aria-label": this.i18n.t("panel.power") },
        on: { click: () => this.togglePopover("power") },
      },
      icon("power", 18),
    );
    if (settings.panelShowPower) buttons.push(power);
    return buttons;
  }

  /** macOS menu-bar menus are real buttons, not decorative text. */
  private renderMacMenus(): HTMLElement {
    const nav = h("nav", {
      class: "mac-menus",
      attrs: { "aria-label": this.lt("Меню приложения", "Application menus") },
    });
    const menus: readonly [string, string, "file" | "edit" | "view" | "go" | "window" | "help"][] = [
      [this.lt("Файл", "File"), "file", "file"],
      [this.lt("Правка", "Edit"), "edit", "edit"],
      [this.lt("Вид", "View"), "view", "view"],
      [this.lt("Переход", "Go"), "go", "go"],
      [this.lt("Окно", "Window"), "window", "window"],
      [this.lt("Справка", "Help"), "help", "help"],
    ];
    for (const [label, , kind] of menus) {
      nav.append(
        h("button", {
          class: "mac-menu",
          text: label,
          attrs: { type: "button" },
          on: {
            click: (event) => {
              event.preventDefault();
              event.stopPropagation();
              this.showContextMenu(event as MouseEvent, this.macMenuItems(kind));
            },
          },
        }),
      );
    }
    return nav;
  }

  private macMenuItems(kind: "file" | "edit" | "view" | "go" | "window" | "help"): DesktopMenuItem[] {
    const focused =
      this.wm.focusedKey === undefined ? undefined : this.wm.windows.get(this.wm.focusedKey);
    const hasWindow = focused !== undefined;
    const exec = (command: string): void => {
      try {
        document.execCommand(command);
      } catch {
        // The focused webview may disallow the command; the menu still closes.
      }
    };
    if (kind === "file") {
      return [
        {
          label: this.lt("Открыть лаунчер", "Open Launcher"),
          shortcut: "⌘Space",
          action: () => this.openLauncher(),
        },
        {
          label: this.lt("Настройки оболочки", "Shell Settings"),
          shortcut: "⌘,",
          action: () => this.openCustomization(),
        },
        { label: "", separator: true },
        {
          label: this.lt("Закрыть окно", "Close Window"),
          shortcut: "⌘W",
          disabled: !hasWindow,
          action: () => {
            if (focused !== undefined) this.wm.close(focused.key);
          },
        },
      ];
    }
    if (kind === "edit") {
      return [
        { label: this.lt("Копировать", "Copy"), shortcut: "⌘C", action: () => exec("copy") },
        { label: this.lt("Вставить", "Paste"), shortcut: "⌘V", action: () => exec("paste") },
        { label: "", separator: true },
        {
          label: this.lt("Выделить всё", "Select All"),
          shortcut: "⌘A",
          action: () => exec("selectAll"),
        },
      ];
    }
    if (kind === "view") {
      return [
        {
          label: this.lt("Обзор окон", "Mission Control"),
          shortcut: "⌃↑",
          action: () => this.wm.setOverview(true),
        },
        {
          label: this.lt("Полный экран", "Enter Full Screen"),
          shortcut: "⌃⌘F",
          disabled: !hasWindow,
          action: () => {
            if (focused !== undefined) this.wm.toggleFullscreen(focused.key);
          },
        },
        { label: "", separator: true },
        {
          label: this.lt("Свернуть все окна", "Minimize All"),
          action: () => {
            for (const key of this.wm.windows.keys()) this.wm.minimize(key);
          },
        },
      ];
    }
    if (kind === "go") {
      return [
        { label: this.lt("Лаунчер", "Launcher"), shortcut: "⌘Space", action: () => this.openLauncher() },
        { label: this.lt("Файлы", "Files"), action: () => this.openFilesApp() },
        { label: this.lt("Блокнот", "Notepad"), action: () => this.openNotepadApp() },
        { label: "Infinity Browser", action: () => this.openBrowserApp() },
        { label: "", separator: true },
        { label: this.lt("Настройки", "Settings"), action: () => this.openCustomization() },
      ];
    }
    if (kind === "window") {
      return [
        {
          label: this.lt("Свернуть", "Minimize"),
          shortcut: "⌘M",
          disabled: !hasWindow,
          action: () => {
            if (focused !== undefined) this.wm.minimize(focused.key);
          },
        },
        {
          label: this.lt("Развернуть", "Zoom"),
          disabled: !hasWindow,
          action: () => {
            if (focused !== undefined) this.wm.toggleMaximize(focused.key);
          },
        },
        { label: "", separator: true },
        {
          label: this.lt("Закрыть", "Close"),
          shortcut: "⌘W",
          danger: true,
          disabled: !hasWindow,
          action: () => {
            if (focused !== undefined) this.wm.close(focused.key);
          },
        },
      ];
    }
    return [
      {
        label: this.lt("О системе", "About This Mac"),
        action: () => this.openCustomization("about"),
      },
      {
        label: this.lt("Клавиши", "Keyboard Shortcuts"),
        action: () => this.openCustomization("shortcuts"),
      },
      { label: "", separator: true },
      {
        label: this.lt("Конструктор оболочки", "Shell constructor"),
        action: () => this.inspector.openConstructor(),
      },
      {
        label: this.lt("Инспектор", "Inspector"),
        action: () => this.openCustomization("inspector"),
      },
    ];
  }

  private renderDock(): void {
    this.invalidateMeasuredWorkArea();
    const settings = this.settings.get();
    if (settings.dock === "off") {
      this.dockLayer.style.display = "none";
      this.dockSignature = "";
      this.extraDockLayer.replaceChildren();
      return;
    }
    const focusedWindow =
      this.wm.focusedKey === undefined ? undefined : this.wm.windows.get(this.wm.focusedKey);
    const smartHidden =
      settings.dockSmartHide === true &&
      focusedWindow !== undefined &&
      focusedWindow.minimized !== true &&
      (focusedWindow.maximized === true || focusedWindow.fullscreen === true);
    this.dockLayer.style.display = "";
    const all = [...this.wm.windows.values()].filter((window) => window.kind !== "popup");
    const pinned = this.pinnedAppsWithRules();
    const appRuleSignature = this.catalog
      .list()
      .map((app) => {
        const rule = this.ruleForApp(app);
        return rule === undefined
          ? ""
          : `${app.key}:${rule.pinned === true ? 1 : 0}:${rule.hidden === true ? 1 : 0}:${rule.skipTaskbar === true ? 1 : 0}`;
      })
      .join(",");
    const displays = this.wm.displayList();
    const primary = this.wm.primaryDisplay();
    const active = this.wm.activeDisplay() ?? primary;
    const targets: (DisplayLike | undefined)[] =
      settings.dockScope === "all"
        ? displays.length > 0
          ? [...displays]
          : primary !== undefined
            ? [primary]
            : [undefined]
        : [settings.dockScope === "active" ? active : primary];
    // The equalizer is one live element. In "all" mode it stays on the primary
    // dock; with one dock it moves with that dock.
    const equalizerDisplay =
      settings.dockScope === "all" ? primary ?? targets[0] : targets[0];
    const displaySignature = targets
      .map((display) =>
        display === undefined
          ? "default"
          : `${display.name}:${display.x}:${display.y}:${display.width}:${display.height}`,
      )
      .join(";");
    const signature = [
      settings.dock,
      settings.dockSize,
      settings.dockOffset,
      settings.dockOpacity,
      settings.dockRadius,
      settings.manualUi.includes("dockOffset") ? "manual-offset" : "auto-offset",
      settings.dockShowRunning,
      settings.dockShowLauncher,
      settings.dockSeparator,
      settings.dockAutoHide,
      settings.dockSmartHide,
      smartHidden ? "smart-hidden" : "smart-shown",
      settings.dockMagnify,
      settings.dockScope,
      displaySignature,
      equalizerDisplay?.name ?? "",
      settings.shellDesign,
      settings.dockDesign,
      settings.extraDocks
        .map((part) => `${part.id}:${part.design}:${part.position}`)
        .join(","),
      pinned.map((app) => app.key).join(","),
      appRuleSignature,
      this.wm.activeWorkspace,
      all
        .map((window) => `${window.key}:${window.workspace}:${window.pinned}:${window.title}:${window.desktopId}`)
        .join(","),
    ].join("|");
    if (signature === this.dockSignature) {
      this.updateDockUi();
      return;
    }
    this.dockSignature = signature;
    replace(this.dockLayer);
    const pinnedKeys = new Set(pinned.map((app) => app.key.toLowerCase()));
    let eqIndex = targets.findIndex(
      (display) => display === equalizerDisplay || display?.name === equalizerDisplay?.name,
    );
    if (eqIndex < 0) eqIndex = 0;
    targets.forEach((display, index) => {
      const withEqualizer = index === eqIndex;
      const dock = this.dockElement(
        display,
        settings,
        all,
        pinned,
        pinnedKeys,
      );
      this.dockLayer.append(dock);
      const autoHidden = settings.dockAutoHide || smartHidden;
      // Measure the dock while it is at its shown position: auto-hide only
      // translates it later, so the equalizer keeps the same anchor.
      const eqWrapper = withEqualizer
        ? this.mountDockEqualizer(dock, settings, autoHidden)
        : null;
      if (autoHidden) {
        dock.classList.add("dock-auto-hide");
        if (smartHidden) dock.classList.add("dock-smart-hide");
        const hidden =
          settings.dock === "left" ? "translate(-88%, -50%)" : "translate(-50%, 82%)";
        const shown = dock.style.transform;
        let hideTimer: number | null = null;
        let reveal: HTMLElement | null = null;
        const cancelHide = (): void => {
          if (hideTimer === null) return;
          window.clearTimeout(hideTimer);
          hideTimer = null;
        };
        const show = (): void => {
          cancelHide();
          dock.style.transform = shown;
          dock.classList.add("dock-visible");
          eqWrapper?.setAttribute("data-hidden", "false");
        };
        const hideNow = (): void => {
          cancelHide();
          dock.style.transform = hidden;
          dock.classList.remove("dock-visible");
          eqWrapper?.setAttribute("data-hidden", "true");
        };
        // The hidden dock sits below the 8 px edge strip, so leaving the strip
        // toward the revealed dock used to hide it before the pointer arrived.
        // Keep it open for a short grace period and cancel the hide whenever
        // the pointer reaches any of the three hit areas.
        const scheduleHide = (): void => {
          cancelHide();
          hideTimer = window.setTimeout(() => {
            hideTimer = null;
            if (
              dock.matches(":hover") ||
              eqWrapper?.matches(":hover") === true ||
              reveal?.matches(":hover") === true
            ) {
              show();
              return;
            }
            hideNow();
          }, DOCK_HIDE_DELAY_MS);
        };
        dock.style.transform = hidden;
        dock.addEventListener("pointerenter", show);
        dock.addEventListener("pointerleave", scheduleHide);
        // Moving from the dock up to the equalizer crosses a gap; keep the
        // dock revealed while the pointer is over the meter itself.
        eqWrapper?.addEventListener("pointerenter", show);
        eqWrapper?.addEventListener("pointerleave", scheduleHide);
        reveal = this.dockHotzone(display, settings);
        reveal.addEventListener("pointerenter", show);
        reveal.addEventListener("pointerleave", scheduleHide);
        this.dockLayer.append(reveal);
      }
    });
    this.renderExtraDocks(settings, all, pinned, pinnedKeys);
    this.applyShaderSurfaces();
    this.syncConstructorNativeChrome();
    this.updateDockUi();
    // Smart-hide moves the dock off-screen rather than just hiding it, so a
    // focus change can briefly leave the measured rectangle stale. Re-run the
    // layout on the next frame, after the rebuilt dock has its home box.
    this.scheduleMeasuredWorkAreaRetry();
  }

  private renderExtraDocks(
    settings: Settings,
    all: readonly ManagedWindow[],
    pinned: readonly AppRecord[],
    pinnedKeys: ReadonlySet<string>,
  ): void {
    replace(this.extraDockLayer);
    const display = this.wm.primaryDisplay();
    for (const extra of settings.extraDocks) {
      const design: ShellDesignId =
        extra.design === "inherit" ? settings.shellDesign : extra.design;
      const slot = h("div", {
        class: "dock-slot",
        dataset: {
          shellDesign: design,
          theme: this.desktop.dataset.theme ?? this.theme,
          dock: extra.position,
        },
      });
      slot.append(
        this.dockElement(
          display,
          settings,
          all,
          pinned,
          pinnedKeys,
          extra.position,
          true,
        ),
      );
      this.extraDockLayer.append(slot);
    }
  }

  private dockElement(
    display: DisplayLike | undefined,
    settings: Settings,
    all: readonly ManagedWindow[],
    pinned: readonly AppRecord[],
    pinnedKeys: ReadonlySet<string>,
    position: "bottom" | "left" | "top" | "right" = settings.dock === "left" ? "left" : "bottom",
    force = false,
  ): HTMLElement {
    const width = display?.width ?? globalThis.innerWidth;
    const height = display?.height ?? globalThis.innerHeight;
    const x = display?.x ?? 0;
    const y = display?.y ?? 0;
    const metrics =
      position === "left"
        ? {
            left: `${x + 12}px`,
            top: `${y + Math.round(height / 2)}px`,
            transform: "translateY(-50%)",
          }
        : position === "right"
          ? {
              left: `${x + width - 12}px`,
              top: `${y + Math.round(height / 2)}px`,
              transform: "translate(-100%, -50%)",
            }
          : position === "top"
            ? {
                left: `${x + Math.round(width / 2)}px`,
                top: `${y + 12}px`,
                transform: "translateX(-50%)",
              }
            : {
                left: `${x + Math.round(width / 2)}px`,
                top: `${y + height - settings.dockOffset}px`,
                transform: "translate(-50%, -100%)",
              };
    const dock = h("div", {
      class: `dock dock-${position}`,
      dataset: { display: display?.name ?? "" },
      style: metrics,
    });
    if (force) {
      for (const [property, value] of [
        ["left", metrics.left],
        ["top", metrics.top],
        ["transform", metrics.transform],
        ["right", "auto"],
        ["bottom", "auto"],
      ] as const) {
        dock.style.setProperty(property, value, "important");
      }
    }
    if (position !== "left" && position !== "right" && settings.manualUi.includes("dockOffset")) {
      dock.style.setProperty("top", `${y + height - settings.dockOffset}px`, "important");
      dock.style.setProperty("bottom", "auto", "important");
    }
    for (const app of pinned) {
      const running = all.some((window) => this.windowMatchesApp(window, app));
      dock.append(this.dockApp(app, running));
    }

    if (settings.dockShowRunning) {
      const extras = new Map<string, { app: AppRecord | undefined; window: ManagedWindow }>();
      for (const window of all) {
        const app = this.catalog.findForManagedWindow(window);
        if (app !== undefined && pinnedKeys.has(app.key.toLowerCase())) continue;
        const rule = app === undefined ? undefined : this.ruleForApp(app);
        if (rule?.hidden === true || rule?.skipTaskbar === true) continue;
        const key = app === undefined ? `window:${window.key}` : `app:${app.key}`;
        const known = extras.get(key);
        if (known === undefined || known.window.z < window.z) {
          extras.set(key, { app, window });
        }
      }
      const extra = [...extras.values()].sort((first, second) => second.window.z - first.window.z);
      if (extra.length > 0 && settings.dockSeparator) dock.append(h("span", { class: "dock-separator" }));
      for (const { app, window } of extra.slice(0, 10)) {
        dock.append(this.dockWindow(window, app));
      }
    }

    if (settings.dockShowLauncher) {
      if (settings.dockSeparator) dock.append(h("span", { class: "dock-separator" }));
      dock.append(
        h(
          "button",
          {
            class: "dock-button dock-launcher",
            attrs: { title: this.i18n.t("dock.launcher"), "aria-label": this.i18n.t("dock.launcher") },
            on: { click: () => this.openLauncher(display) },
          },
          icon("apps", 22),
        ),
      );
    }
    return dock;
  }

  /**
   * The dock clips its own content horizontally, so the equalizer cannot live
   * inside it (a `bottom: 100%` child was cut off and never appeared). Mount it
   * in the dock layer on an anchor measured against the dock box. The wrapper
   * keeps design-specific `.dock-eq-slot` styling intact while the anchor
   * follows the dock's real position on every display.
   */
  private mountDockEqualizer(dock: HTMLElement, settings: Settings, hidden: boolean): HTMLElement {
    // The main dock only supports bottom and left; top/right exist for extra
    // docks, which never host the single live equalizer element.
    const side = settings.dock === "left" ? "left" : "bottom";
    const wrapper = h("div", {
      class: "dock-eq-float",
      dataset: { side, hidden: hidden ? "true" : "false" },
    });
    const slot = h("div", { class: "dock-eq-slot" });
    slot.append(this.dockEqualizer.element());
    wrapper.append(slot);
    this.dockLayer.append(wrapper);
    const place = (): void => {
      const rect = dock.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (side === "bottom") {
        // Keep the wrapper as wide as the dock so designs that draw a
        // full-width strip still do; capsule designs centre their own pill.
        wrapper.style.left = `${rect.left}px`;
        wrapper.style.width = `${rect.width}px`;
        wrapper.style.top = `${rect.top}px`;
      } else {
        wrapper.style.left = `${rect.right}px`;
        wrapper.style.width = "0px";
        wrapper.style.top = `${rect.top + rect.height / 2}px`;
        slot.style.setProperty("left", "0");
        slot.style.setProperty("top", "0");
        slot.style.setProperty("right", "auto");
        slot.style.setProperty("bottom", "auto");
        slot.style.setProperty("width", "min(220px, 52vw)");
        slot.style.setProperty("transform", "translateY(-50%)");
      }
    };
    place();
    window.requestAnimationFrame(place);
    return wrapper;
  }

  /** The strip that reveals an auto-hidden dock at this display's edge. */
  private dockHotzone(
    display: DisplayLike | undefined,
    settings: Settings,
  ): HTMLElement {
    const width = display?.width ?? globalThis.innerWidth;
    const height = display?.height ?? globalThis.innerHeight;
    const x = display?.x ?? 0;
    const y = display?.y ?? 0;
    const reveal = h("div", { class: `dock-hotzone dock-hotzone-${settings.dock}` });
    if (settings.dock === "left") {
      reveal.style.left = `${x}px`;
      reveal.style.right = "auto";
      reveal.style.top = `${y + Math.round(height * 0.1)}px`;
      reveal.style.bottom = "auto";
      reveal.style.width = "8px";
      reveal.style.height = `${Math.round(height * 0.8)}px`;
    } else {
      reveal.style.left = `${x}px`;
      reveal.style.right = "auto";
      reveal.style.top = `${y + height - 8}px`;
      reveal.style.bottom = "auto";
      reveal.style.width = `${width}px`;
      reveal.style.height = "8px";
    }
    return reveal;
  }

  private windowMatchesApp(window: ManagedWindow, app: AppRecord): boolean {
    if (sameApp(window.desktopId, app.id) || sameApp(window.desktopId, app.key)) return true;
    const found = this.catalog.findForManagedWindow(window);
    return found !== undefined && sameApp(found.key, app.key);
  }

  private updateDockUi(): void {
    const all = [...this.wm.windows.values()].filter((window) => window.kind !== "popup");
    const buttons = [
      ...this.dockLayer.querySelectorAll<HTMLElement>("[data-dock-key]"),
      ...this.extraDockLayer.querySelectorAll<HTMLElement>("[data-dock-key]"),
    ];
    for (const button of buttons) {
      const key = button.dataset.dockKey ?? "";
      let related: ManagedWindow[] = [];
      if (key.startsWith("app:")) {
        const app = this.catalog.get(key.slice(4));
        if (app !== undefined) related = all.filter((window) => this.windowMatchesApp(window, app));
      } else if (key.startsWith("window:")) {
        const window = this.wm.windows.get(key.slice(7));
        if (window !== undefined) related = [window];
      }
      const active = related.some((window) => window.key === this.wm.focusedKey);
      button.classList.toggle("running", related.length > 0);
      button.classList.toggle("active", active);
      const badge = button.querySelector<HTMLElement>(".dock-workspace");
      if (badge !== null) {
        const window = related[0];
        if (window !== undefined && !window.pinned && window.workspace !== this.wm.activeWorkspace) {
          badge.textContent = String(window.workspace);
          badge.style.display = "";
        } else {
          badge.style.display = "none";
        }
      }
    }
  }

  /** Running windows grouped by application for the Windows 11 taskbar. */
  private panelTaskGroups(): {
    key: string;
    app: AppRecord | undefined;
    windows: ManagedWindow[];
  }[] {
    const groups = new Map<
      string,
      { key: string; app: AppRecord | undefined; windows: ManagedWindow[] }
    >();
    for (const window of this.wm.windows.values()) {
      if (window.kind === "popup") continue;
      const app = this.catalog.findForManagedWindow(window);
      const rule = app === undefined ? undefined : this.ruleForApp(app);
      if (rule?.hidden === true || rule?.skipTaskbar === true) continue;
      const key = app === undefined ? `window:${window.key}` : `app:${app.key}`;
      const known = groups.get(key);
      if (known === undefined) groups.set(key, { key, app, windows: [window] });
      else known.windows.push(window);
    }
    const list = [...groups.values()];
    for (const group of list) group.windows.sort((first, second) => second.z - first.z);
    return list.sort(
      (first, second) => (second.windows[0]?.z ?? 0) - (first.windows[0]?.z ?? 0),
    );
  }

  private renderPanelTasks(): void {
    const containers = [
      ...this.panelLayer.querySelectorAll<HTMLElement>(".panel-tasks"),
    ];
    if (containers.length === 0) {
      this.panelTaskSignature = "";
      return;
    }
    const groups = this.panelTaskGroups();
    const signature = groups
      .map(
        (group) =>
          `${group.key}:${group.windows
            .map((window) => `${window.key}:${window.title}:${window.workspace}:${window.minimized ? 1 : 0}`)
            .join(",")}`,
      )
      .join("|");
    if (signature !== this.panelTaskSignature) {
      this.panelTaskSignature = signature;
      for (const container of containers) {
        replace(container);
        for (const group of groups) container.append(this.panelTaskButton(group));
      }
    }
    this.updatePanelTaskUi(groups);
  }

  private updatePanelTaskUi(
    groups = this.panelTaskGroups(),
  ): void {
    const byKey = new Map(groups.map((group) => [group.key, group]));
    for (const button of this.panelLayer.querySelectorAll<HTMLElement>("[data-panel-task-key]")) {
      const group = byKey.get(button.dataset.panelTaskKey ?? "");
      if (group === undefined) continue;
      const active = group.windows.some(
        (window) => window.key === this.wm.focusedKey && !window.minimized,
      );
      const minimized = group.windows.every((window) => window.minimized);
      button.classList.toggle("active", active);
      button.classList.toggle("minimized", minimized);
      button.classList.toggle("running", true);
    }
  }

  private panelTaskButton(group: {
    key: string;
    app: AppRecord | undefined;
    windows: ManagedWindow[];
  }): HTMLElement {
    const latest = group.windows[0];
    if (latest === undefined) return h("span");
    const label = group.app?.name ?? latest.title;
    const count = group.windows.length;
    const button = h("button", {
      class: "panel-task running",
      dataset: { panelTaskKey: group.key },
      attrs: {
        title: count > 1 ? `${label} (${count})` : label,
        "aria-label": label,
      },
      on: {
        click: () => this.focusOrMinimize(latest),
        contextmenu: (event) => {
          event.preventDefault();
          this.openDockMenu(group.app, latest, event);
        },
      },
    });
    if (group.app !== undefined) {
      button.append(this.appIcon(group.app, 22));
    } else {
      button.append(
        h("span", {
          class: "letter-icon",
          text: (latest.title || "?").slice(0, 1).toUpperCase(),
          style: { background: `hsl(${hashHue(latest.title)} 55% 45%)` },
        }),
      );
    }
    if (count > 1) {
      button.append(h("span", { class: "panel-task-count", text: String(count) }));
    }
    return button;
  }

  private dockApp(app: AppRecord, running: boolean): HTMLElement {
    const button = h("button", {
      class: `dock-button dock-app ${running ? "running" : ""}`,
      dataset: { dockKey: `app:${app.key}`, appKey: app.key },
      attrs: { title: app.name, "aria-label": app.name },
      on: {
        click: () => this.launchOrFocus(app),
        contextmenu: (event) => {
          event.preventDefault();
          this.openDockMenu(app, undefined, event);
        },
        pointerenter: () => this.scheduleDockPreview(button, this.findWindowForApp(app)),
        pointerleave: () => this.hideDockPreview(),
      },
    });
    button.append(this.appIcon(app, 34));
    button.append(h("span", { class: "dock-indicator" }));
    return button;
  }

  private iconImage(
    src: string,
    size: number,
    fallback: string,
    className?: string,
  ): HTMLImageElement {
    const image = h("img", {
      ...(className === undefined ? {} : { class: className }),
      attrs: { src, alt: "" },
    }) as HTMLImageElement;
    image.addEventListener("error", () => image.replaceWith(icon(fallback, size)));
    return image;
  }

  private findWindowForApp(app: AppRecord): ManagedWindow | undefined {
    const matches = [...this.wm.windows.values()].filter(
      (window) => window.kind !== "popup" && this.windowMatchesApp(window, app),
    );
    // Prefer a live window on the current workspace; otherwise the most
    // recently raised window, not the first one in Map order.
    const current = matches.filter(
      (window) => window.workspace === this.wm.activeWorkspace && !window.minimized,
    );
    const pool = current.length > 0
      ? current
      : matches.filter((window) => window.workspace === this.wm.activeWorkspace);
    return (pool.length > 0 ? pool : matches).sort((first, second) => second.z - first.z)[0];
  }

  /**
   * A pointer sweeping across the dock crosses several icons in a few frames.
   * Asking the compositor to capture a window on each `pointerenter` serialises
   * those captures behind the shell's main thread and is a major source of the
   * 5-10 s freezes on the live NVIDIA session.  Wait for the pointer to settle
   * on one icon; `pointerleave` cancels the pending request.
   */
  private scheduleDockPreview(
    button: HTMLElement,
    managedWindow: ManagedWindow | undefined,
  ): void {
    if (managedWindow === undefined) return;
    if (this.desktop.classList.contains("performance-mode")) return;
    if (this.dockPreviewAnchor === button && this.dockPreview !== null) return;
    if (this.dockPreviewTimer !== null) window.clearTimeout(this.dockPreviewTimer);
    const scheduledAt = performance.now();
    this.dockPreviewTimer = window.setTimeout(() => {
      this.dockPreviewTimer = null;
      // A timer that arrives hundreds of milliseconds late means the main
      // thread was blocked; starting a compositor capture now would only
      // extend the freeze.
      if (performance.now() - scheduledAt > 420) return;
      if (document.hidden) return;
      if (this.desktop.classList.contains("performance-mode")) return;
      this.showDockPreview(button, managedWindow);
    }, 220);
  }

  private showDockPreview(button: HTMLElement, window: ManagedWindow | undefined): void {
    if (window === undefined) return;
    if (document.hidden || this.desktop.classList.contains("performance-mode")) return;
    if (this.dockPreview !== null && this.dockPreviewAnchor === button) return;
    this.hideDockPreview();
    this.dockPreviewAnchor = button;
    const token = this.dockPreviewToken;
    const rect = button.getBoundingClientRect();
    const badge = window.workspace !== this.wm.activeWorkspace ? ` · ${window.workspace}` : "";
    const preview = h(
      "div",
      { class: "dock-preview" },
      h("div", { class: "dock-preview-title" }, h("b", { text: window.title }), h("span", { text: `${window.desktopId}${badge}` })),
      h("div", { class: "dock-preview-image" }),
    );
    const left = clamp(rect.left + rect.width / 2, 140, globalThis.innerWidth - 140);
    preview.style.left = `${left}px`;
    preview.style.bottom = `${globalThis.innerHeight - rect.top + 12}px`;
    this.dockPreview = preview;
    this.dockLayer.append(preview);
    const holder = preview.querySelector<HTMLElement>(".dock-preview-image");
    if (holder === null) return;

    let settled = false;
    const current = (): boolean =>
      token === this.dockPreviewToken && this.dockPreview === preview;
    const showFallback = (): void => {
      if (settled || !current()) return;
      settled = true;
      holder.replaceChildren(
        h(
          "div",
          { class: "dock-preview-fallback" },
          h("span", { class: "dock-preview-fallback-icon" }, icon("monitor", 26)),
          h("b", { text: window.title }),
          h("span", {
            text: this.i18n.language === "ru"
              ? "Предпросмотр недоступен"
              : "Preview unavailable",
          }),
        ),
      );
    };
    const showUrl = (url: string): void => {
      if (settled || !current()) return;
      const src = /^\//.test(url) ? urlForPath(url) : url;
      if (!/^(data:|blob:|https?:|file:)/i.test(src)) {
        showFallback();
        return;
      }
      settled = true;
      const image = h("img", { attrs: { src, alt: "" } }) as HTMLImageElement;
      image.addEventListener("error", () => {
        settled = false;
        showFallback();
      });
      holder.replaceChildren(image);
    };
    const previewUrl = (value: unknown): string => {
      if (typeof value === "string") return value.trim();
      const source = value !== null && typeof value === "object"
        ? (value as Record<string, unknown>)
        : {};
      for (const key of ["url", "data", "dataUrl", "preview", "src", "value"]) {
        const candidate = source[key];
        if (typeof candidate === "string" && candidate.trim() !== "") return candidate.trim();
      }
      return resultOr<string>(value, "").trim();
    };
    const cacheKey = `${window.key}:${window.title}`;
    const cached = this.dockPreviewCache.get(cacheKey);
    if (cached !== undefined && Date.now() - cached.at < 2500) {
      showUrl(cached.url);
      if (settled) return;
    }
    const remember = (url: string): void => {
      if (url === "") return;
      this.dockPreviewCache.set(cacheKey, { at: Date.now(), url });
      // Browser titles change per page; without a bound every hovered page
      // leaves a screenshot data URL behind until the shell reloads.
      while (this.dockPreviewCache.size > 32) {
        const oldest = this.dockPreviewCache.keys().next().value;
        if (oldest === undefined) break;
        this.dockPreviewCache.delete(oldest);
      }
    };
    const geometry = (): string => {
      const box = window.el.getBoundingClientRect();
      const x = Math.round(box.left);
      const y = Math.round(box.top);
      const width = Math.max(2, Math.round(box.width));
      const height = Math.max(2, Math.round(box.height));
      return `${x},${y} ${width}x${height}`;
    };
    const fallbackCapture = (): void => {
      if (!current() || document.hidden) return;
      if (window.minimized) {
        showFallback();
        return;
      }
      void this.captureRegionDataUrl(geometry())
        .then((url) => {
          if (url === undefined) {
            showFallback();
            return;
          }
          remember(url);
          showUrl(url);
        })
        .catch(showFallback);
    };
    const capture = this.domicile.capture;
    if (capture === undefined || (window.appId === undefined && window.browserId === undefined)) {
      fallbackCapture();
      return;
    }
    const request =
      window.kind === "browser" && window.browserId !== undefined
        ? capture.preview({ id: window.browserId, kind: 1 })
        : capture.preview({ id: window.appId ?? "", kind: 0 });
    const timeout = globalThis.setTimeout(() => {
      if (!settled && current()) fallbackCapture();
    }, 1100);
    void request.then((result) => {
      if (settled || !current()) return;
      globalThis.clearTimeout(timeout);
      const url = previewUrl(result);
      if (url === "") {
        fallbackCapture();
        return;
      }
      remember(url);
      showUrl(url);
    }).catch(() => {
      globalThis.clearTimeout(timeout);
      if (current()) fallbackCapture();
    });
  }

  private hideDockPreview(): void {
    if (this.dockPreviewTimer !== null) {
      window.clearTimeout(this.dockPreviewTimer);
      this.dockPreviewTimer = null;
    }
    this.dockPreviewAnchor = null;
    // Invalidate the capture/timer callbacks before removing the node.
    this.dockPreviewToken += 1;
    this.dockPreview?.remove();
    this.dockPreview = null;
  }

  private dockWindow(window: ManagedWindow, app?: AppRecord): HTMLElement {
    const dockKey = app === undefined ? `window:${window.key}` : `app:${app.key}`;
    const button = h("button", {
      class: "dock-button dock-app running active",
      dataset: { dockKey, windowKey: window.key },
      attrs: { title: window.title, "aria-label": window.title },
      on: {
        click: () => this.focusOrMinimize(window),
        contextmenu: (event) => {
          event.preventDefault();
          this.openDockMenu(app, window, event);
        },
        pointerenter: () => this.scheduleDockPreview(button, window),
        pointerleave: () => this.hideDockPreview(),
      },
    });
    if (app !== undefined) button.append(this.appIcon(app, 34));
    else {
      button.append(
        h("span", {
          class: "letter-icon",
          text: (window.title || "?").slice(0, 1).toUpperCase(),
          style: { background: `hsl(${hashHue(window.title)} 55% 45%)` },
        }),
      );
    }
    button.append(
      h("span", { class: "dock-indicator" }),
      h("span", {
        class: "dock-workspace",
        text: String(window.workspace),
        style: { display: "none" },
      }),
      h("span", { class: "dock-tooltip", text: window.title }),
    );
    return button;
  }

  private appIcon(app: AppRecord, size: number): HTMLElement {
    if (app.iconUrl !== undefined && app.iconUrl !== "") {
      return this.appIconImage(app.iconUrl, app, size);
    }
    // Never leave an empty tile while the API or the icon theme is starting.
    // The built-in SVG is immediately visible and is replaced by the real
    // data-URL icon as soon as the catalog resolves it.
    const tile = this.appIconFallback(app, size);
    void this.catalog.iconFor(app).then((url) => {
      if (url !== undefined && url !== "") {
        tile.replaceWith(this.appIconImage(url, app, size));
      }
    });
    return tile;
  }

  private appIconImage(url: string, app: AppRecord, size: number): HTMLElement {
    const image = h("img", {
      class: "app-icon",
      attrs: { src: url, alt: "", width: size, height: size, draggable: "false" },
    });
    image.addEventListener("error", () => {
      image.replaceWith(this.appIconFallback(app, size));
    });
    return image;
  }

  private appIconFallback(app: AppRecord, size: number): HTMLElement {
    const iconKey = (): string => {
      // Prefer the app's icon name / localized title before generic key
      // fragments: shell app keys all start with "infinity-", which used to
      // collapse every fallback tile to the same infinity glyph in the dock
      // and launcher.
      const raw = app.icon ?? "";
      const name = `${raw} ${app.key} ${app.name}`.toLowerCase();
      if (/vault|password|secret|keepass|хранилищ|парол/.test(name)) return "lock";
      if (/security|firewall|antivirus|безопасн/.test(name)) return "shield";
      if (/zen|browser|firefox|chrom|web|браузер/.test(name)) return "globe";
      if (/file|folder|nautilus|dolphin|файл|проводник/.test(name)) return "folder";
      if (/monitor|task|process|cpu|монитор|процесс|ресурс/.test(name)) return "layers";
      if (/terminal|foot|console|shell|терминал/.test(name)) return "terminal";
      if (/setting|control|preference|настрой/.test(name)) return "settings";
      if (/notepad|notes|заметк|блокнот/.test(name)) return "doc";
      if (/media|music|player|audio|музык|плеер/.test(name)) return "play";
      if (/photo|image|gallery|paint|фото|изображ/.test(name)) return "camera";
      if (/mail|thunderbird|почт/.test(name)) return "mail";
      if (/calendar|календар/.test(name)) return "calendar";
      if (/calculator|калькулятор/.test(name)) return "calculator";
      if (/clock|timer|stopwatch|час|таймер|секунд/.test(name)) return "clock";
      if (/extension|widget|plugin|расширен|виджет/.test(name)) return "layers";
      if (/wallpaper|обои|theme|тема/.test(name)) return "spark";
      if (/torrent|download|загрузк/.test(name)) return "download";
      if (/store|магазин/.test(name)) return "apps";
      if (/infinity-ai|\bai\b|assistant|ассистент/.test(name)) return "infinity";
      if (raw === "infinity") return "infinity";
      return "apps";
    };
    return h(
      "span",
      { class: "app-icon app-icon-fallback", attrs: { title: app.name } },
      icon(iconKey(), size),
    );
  }

  private openExtensionApp(appId: string): boolean {
    if (appId === "settings") {
      this.openCustomization("extensions");
      return true;
    }
    if (appId === "system-settings") {
      this.openSystemSettings();
      return true;
    }
    if (appId === "store") {
      this.openStoreApp();
      return true;
    }
    if (appId === "files") {
      this.openFilesApp();
      return true;
    }
    if (appId === "notes") {
      this.openNotesApp();
      return true;
    }
    const app = this.catalog.get(appId);
    if (app !== undefined) {
      this.launchApp(app);
      return true;
    }
    this.showNotice(
      this.settings.get().language === "ru"
        ? `Приложение «${appId}» не найдено`
        : `Application “${appId}” was not found`,
    );
    return false;
  }

  private launchOrFocus(app: AppRecord): void {
    const running = this.findWindowForApp(app);
    if (running !== undefined) {
      this.focusOrMinimize(running);
      return;
    }
    this.launchApp(app);
  }

  private focusOrMinimize(window: ManagedWindow): void {
    if (this.wm.focusedKey === window.key && !window.minimized) {
      this.wm.minimize(window.key);
    } else {
      this.wm.focus(window.key);
    }
    this.renderDock();
    this.renderPanelTasks();
  }

  /** The specific app rule, ignoring the global "*" window rule. */
  private ruleForApp(app: AppRecord | string): AppRule | undefined {
    const rules = this.settings.get().appRules;
    const candidates = typeof app === "string" ? [app] : [app.key, app.id];
    for (const [key, rule] of Object.entries(rules)) {
      if (key === "*") continue;
      const normalized = key.replace(/\.desktop$/i, "").toLowerCase();
      if (
        candidates.some(
          (candidate) => candidate.replace(/\.desktop$/i, "").toLowerCase() === normalized,
        )
      ) {
        return rule;
      }
    }
    return undefined;
  }

  private appForRuleKey(key: string): AppRecord | undefined {
    const clean = key.replace(/\.desktop$/i, "");
    return this.catalog.get(clean) ?? this.catalog.get(key) ?? this.catalog.findForWindow(key, key);
  }

  /** Pinned apps from both the classic pin list and per-app rules. */
  private pinnedAppsWithRules(limit?: number): AppRecord[] {
    const pinned = [...pinnedApps(this.catalog, this.settings.get().pinned)];
    for (const app of this.catalog.list()) {
      if (this.ruleForApp(app)?.pinned !== true) continue;
      if (!pinned.some((candidate) => sameApp(candidate.key, app.key))) pinned.push(app);
    }
    const visible = pinned.filter((app) => this.ruleForApp(app)?.hidden !== true);
    return limit === undefined ? visible : visible.slice(0, limit);
  }

  /** Launch a rule-bound app, honouring the new launch and window options. */
  private launchRuleApp(key: string, rule: AppRule): void {
    const app = this.appForRuleKey(key);
    if (app !== undefined) {
      const running = [...this.wm.windows.values()]
        .filter((window) => window.kind !== "popup" && this.windowMatchesApp(window, app))
        .sort((first, second) => second.z - first.z)[0];
      if (rule.singleInstance === true && running !== undefined) {
        this.focusOrMinimize(running);
        return;
      }
    }
    const custom = [rule.command, rule.args, rule.cwd, rule.env].some(
      (value) => (value ?? "").trim() !== "",
    );
    if (!custom) {
      if (app === undefined) {
        this.showNotice(
          this.settings.get().language === "ru"
            ? `Приложение не найдено: ${key}`
            : `Application not found: ${key}`,
        );
        return;
      }
      this.launchApp(app);
      return;
    }
    const label = app?.name ?? key;
    const base =
      (rule.command ?? "").trim() !== ""
        ? (rule.command as string).trim()
        : app !== undefined
          ? app.command.map((part) => shellQuote(part)).join(" ")
          : "";
    if (base === "") {
      this.showNotice(
        this.settings.get().language === "ru"
          ? `Для правила ${key} не задана команда`
          : `Rule ${key} has no launch command`,
      );
      return;
    }
    let script = base;
    const args = (rule.args ?? "").trim();
    if (args !== "") script = `${script} ${args}`;
    const cwd = (rule.cwd ?? "").trim();
    if (cwd !== "") script = `cd -- ${shellQuote(cwd)} && ${script}`;
    const env = (rule.env ?? "").trim();
    if (env !== "") {
      const assignments = env
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
        .map((line) => {
          const index = line.indexOf("=");
          return `${line.slice(0, index)}=${shellQuote(line.slice(index + 1))}`;
        });
      if (assignments.length > 0) script = `env ${assignments.join(" ")} ${script}`;
    }
    try {
      this.domicile.processes.launch(["sh", "-lc", script]);
      this.companionDesktop.emit("app:launch", { name: label, id: app?.id ?? key });
      if (app !== undefined && rule.singleInstance === true) this.renderDock();
    } catch (error) {
      this.showNotice(error instanceof Error ? error.message : String(error));
    }
  }

  private applyAutostartRules(): void {
    if (this.autostartApplied) return;
    this.autostartApplied = true;
    for (const [key, rule] of Object.entries(this.settings.get().appRules)) {
      if (rule.autostart === true) this.launchRuleApp(key, rule);
    }
  }

  private readRecentApps(): string[] {
    try {
      const raw = localStorage.getItem(RECENT_APPS_KEY);
      if (raw === null) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item): item is string => typeof item === "string" && item !== "")
        .slice(0, MAX_RECENT_APPS);
    } catch {
      return [];
    }
  }

  private recordRecentApp(app: AppRecord): void {
    try {
      const key = app.key;
      if (key === "") return;
      const next = [key, ...this.readRecentApps().filter((item) => item !== key)]
        .slice(0, MAX_RECENT_APPS);
      localStorage.setItem(RECENT_APPS_KEY, JSON.stringify(next));
    } catch {
      // A read-only profile simply has no recent section.
    }
  }

  private recentApps(all: readonly AppRecord[]): AppRecord[] {
    const result: AppRecord[] = [];
    for (const key of this.readRecentApps()) {
      const app = all.find(
        (candidate) => candidate.key === key || sameApp(candidate.key, key),
      );
      if (app !== undefined && this.ruleForApp(app)?.hidden !== true) result.push(app);
      if (result.length >= MAX_RECENT_APPS) break;
    }
    return result;
  }

  private launchApp(app: AppRecord): void {
    this.recordRecentApp(app);
    this.companionDesktop.emit("app:launch", { name: app.name, id: app.id });
    const id = app.id.toLowerCase();
    const command = app.command.join(" ");
    if (id.includes("infinity-files") || command.includes("--app files")) {
      this.openFilesApp();
      return;
    }
    if (id.includes("infinity-miniplayer") || command.includes("--app miniplayer")) {
      this.openMiniPlayer();
      return;
    }
    if (id.includes("infinity-mini-video") || command.includes("--app mini-video")) {
      this.openMiniVideoFromSettings();
      return;
    }
    if (id.includes("infinity-monitor") || command.includes("--app monitor")) {
      this.openTaskManager();
      return;
    }
    if (id.includes("infinity-notes") || command.includes("--app notes")) {
      this.openNotesApp();
      return;
    }
    if (id.includes("infinity-notepad") || command.includes("--app notepad")) {
      const candidate = [...app.command].reverse().find(
        (part) => part.startsWith("/") && !part.startsWith("--"),
      ) ?? "";
      const path = candidate.startsWith("file://")
        ? decodeURIComponent(candidate.slice("file://".length))
        : candidate;
      this.openNotepadApp(path);
      return;
    }
    if (id.includes("infinity-torrent") || command.includes("--app torrent")) {
      const source = [...app.command].reverse().find(
        (part) =>
          part.startsWith("/") ||
          /^magnet:/i.test(part) ||
          /^(https?|ftp):\/\//i.test(part),
      ) ?? "";
      this.openTorrentApp(source);
      return;
    }
    if (id.includes("infinity-store") || command.includes("--app store")) {
      this.openStoreApp();
      return;
    }
    if (id.includes("infinity-snapshots") || command.includes("--app snapshots")) {
      this.openSnapshotsApp();
      return;
    }
    if (id.includes("infinity-security") || command.includes("--app security")) {
      this.openSecurityApp();
      return;
    }
    if (id.includes("infinity-optimizer") || command.includes("--app optimizer")) {
      this.openOptimizerApp();
      return;
    }
    if (id.includes("infinity-service") || command.includes("--app service")) {
      this.openServiceApp();
      return;
    }
    if (id.includes("infinity-vault") || command.includes("--app vault")) {
      this.openVaultApp();
      return;
    }
    if (id.includes("infinity-browser") || command.includes("--browser") || command.includes("--app browser")) {
      this.openBrowserApp();
      return;
    }
    if (id.includes("infinity-webapps") || command.includes("--app webapps")) {
      this.openWebAppsApp();
      return;
    }
    if (id.includes("infinity-tools") || command.includes("--app tools")) {
      this.openToolsApp();
      return;
    }
    if (id.includes("infinity-translator") || command.includes("--app translator")) {
      this.openTranslatorApp();
      return;
    }
    if (id.includes("infinity-calculator") || command.includes("--app calculator")) {
      void this.openCalculatorApp();
      return;
    }
    if (id.includes("infinity-pigment") || command.includes("--app pigment")) {
      void this.openPigmentApp();
      return;
    }
    if (id.includes("infinity-stopwatch") || command.includes("--app stopwatch")) {
      this.openStopwatchApp();
      return;
    }
    if (id.includes("infinity-timer") || command.includes("--app timer")) {
      this.openTimerApp();
      return;
    }
    // Package-generated webapps use `infinity-open --webapp <id>`.
    const catalogWebapp = app.command.indexOf("--webapp");
    if (catalogWebapp >= 0) {
      void this.openWebApp(app.command[catalogWebapp + 1] ?? "");
      return;
    }
    // Installed web apps are .desktop files whose command is
    // `domicile open --app --id webapp:<id> --reuse focus <url>`.
    const idFlag = app.command.indexOf("--id");
    const rawWebappId = idFlag >= 0 ? app.command[idFlag + 1] ?? "" : "";
    const webappId = rawWebappId === ""
      ? ""
      : rawWebappId.startsWith("webapp:")
        ? rawWebappId
        : `webapp:${rawWebappId}`;
    if (id.includes("infinity-webapp-") || webappId.startsWith("webapp:")) {
      const url = [...app.command].reverse().find(
        (part) => /^[a-z][a-z0-9+.-]*:/i.test(part) && !part.startsWith("webapp:"),
      ) ?? "";
      if (url !== "") {
        try {
          if (this.domicile.browser.openApp !== undefined) {
            const windows = this.domicile.browser.windows;
            const reuse = windows === undefined
              ? 1
              : windows.some((item) => item.isApp === true && item.appId === webappId)
                ? 1
                : 0;
            this.domicile.browser.openApp(url, { id: webappId, reuse });
          } else {
            this.domicile.browser.open(url);
          }
        } catch (error) {
          this.showNotice(error instanceof Error ? error.message : String(error));
        }
        return;
      }
    }
    // InfinityHub: open the shell window directly.  The menu entry points at
    // `infinityhub-launch`, which used to start the server and then ask the
    // shell through D-Bus; if that hand-off failed it fell back to xdg-open,
    // so a browser (or the chat page) appeared instead of Hub.  openHubApp
    // now starts/warms the bridge itself and only then loads the page.
    if (id.includes("infinityhub") || command.includes("infinityhub-launch")
        || command.includes("--app infinityhub")) {
      this.openHubApp();
      return;
    }
    // The 2.0 key is checked first: its id also contains "infinity-iplay", but
    // the classic entry and .exe associations must keep the old handler.
    if (id.includes("infinity-iplay2") || command.includes("--app iplay2")) {
      void this.iplay2Enabled().then((enabled) => {
        if (enabled) this.openIplay2App();
        else this.openPortProtonApp();
      });
      return;
    }
    if (id.includes("infinity-iplay") || id.includes("infinity-portproton") || id.includes("infinity-istart") || command.includes("--app iplay") || command.includes("--app portproton")) {
      this.openPortProtonApp();
      return;
    }
    if (id.includes("infinity-decentralization") || command.includes("--app decentralization")) {
      this.openDecentralizationApp();
      return;
    }
    const legacyPage = LEGACY_PAGE_APPS.find(
      (entry) => id.includes(entry.match) || command.includes(`--app ${entry.name}`),
    );
    if (legacyPage !== undefined) {
      this.openLegacyPage(legacyPage);
      return;
    }
    if (id.includes("infinity-photos") || command.includes("infinity-photos")) {
      try {
        // Use the absolute path: the Domicile process launcher does not always
        // inherit /usr/bin from the live session's PATH, and its fallback error
        // ("not on the desktop's path") left Photos unlaunchable.
        this.domicile.processes.launch(["/usr/bin/infinity-photos"]);
      } catch (error) {
        console.error("infinity-domicile: photo viewer failed", error);
      }
      return;
    }
    if (id.includes("ai-assistant") || command.includes("--app ai")) {
      this.openAiApp();
      return;
    }
    if (id.includes("infinity-settings") || command.includes("--app settings")) {
      this.openSystemSettings();
      return;
    }
    if (id.includes("infinity-extensions")) {
      this.openCustomization("extensions");
      return;
    }
    try {
      this.domicile.processes.launch(app.command);
    } catch (error) {
      console.error("infinity-domicile: could not launch", app.command, error);
      this.showNotice(this.i18n.t("app.launchFailed", { name: app.name }));
    }
  }

  private openFilesApp(path?: string): void {
    this.withBackend(() => this.openFilesAppNow(path));
  }

  private openFilesAppNow(path?: string): void {
    const key = "shell:files";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      if (path !== undefined) void this.filesApp?.open(path);
      return;
    }
    const lang = this.settings.get().language;
    const filesApi = new ShellApi({ run: (argv) => this.runText(argv) });
    const app = new FilesApp({
      domicile: this.domicile,
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      archive: {
        list: async (archivePath, limit = 5000) => {
          const response = await filesApi.get<Record<string, unknown>>(
            `/api/files/archive?path=${encodeURIComponent(archivePath)}&limit=${limit}`,
          );
          if (!response.ok || response.value === null || typeof response.value !== "object") {
            return { ok: false, error: response.error || "archive listing failed" };
          }
          return response.value;
        },
        extract: async (archivePath, dest, options = {}) => {
          const response = await filesApi.post<Record<string, unknown>>("/api/files/extract", {
            path: archivePath,
            dest,
            ...(options.members === undefined ? {} : { members: options.members }),
            ...(options.password === undefined ? {} : { password: options.password }),
          });
          if (!response.ok || response.value === null || typeof response.value !== "object") {
            return { ok: false, error: response.error || "extraction failed" };
          }
          return response.value;
        },
      },
      confirm: (options) => this.modal.confirm(options),
      launch: (argv) => {
        if (argv.includes("--app") && argv.includes("notepad")) {
          const candidate = [...argv].reverse().find(
            (part) => part.startsWith("/") && !part.startsWith("--"),
          ) ?? "";
          this.openNotepadApp(candidate);
          return;
        }
        if (argv.includes("--open-file")) {
          const candidate = [...argv].reverse().find(
            (part) => part.startsWith("/") && !part.startsWith("--"),
          );
          if (candidate !== undefined) {
            this.openLegacyFile(candidate);
            return;
          }
        }
        this.domicile.processes.launch(argv);
      },
      openWindows: (path) => void this.openWindowsFile(path),
      openFile: (path) => this.openLegacyFile(path),
      openFiles: (paths) => {
        if (this.openAudioSelection(paths)) return;
        const first = paths[0];
        if (first !== undefined) this.openLegacyFile(first);
      },
      openWith: (app, path) => this.openAppWith(app, path),
      apps: () =>
        this.catalog.list().map((app) => ({
          key: app.key,
          name: app.name,
          command: app.command,
          iconUrl: app.iconUrl,
          mimeTypes: app.mimeTypes,
          desktopId: app.id,
        })),
      close: () => this.wm.close(key),
      onChanged: () => this.desktopIcons?.refreshSoon(),
    });
    this.filesApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Файлы" : "Files",
      width: 1080,
      height: 720,
      content: app.element(),
      onClose: () => {
        app.close();
        this.filesApp = null;
      },
    });
    void app.open(path);
  }

  private openTaskManager(): void {
    const key = "shell:tasks";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new TaskManagerApp({
      lang,
      run: (argv) => this.runText(argv),
      read: (path) => this.readText(path),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
    });
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Монитор ресурсов" : "Resource monitor",
      width: 1080,
      height: 720,
      content: app.element(),
      onClose: () => app.stop(),
    });
    void app.open();
  }

  private openBrowserApp(): void {
    this.withBackend(() => this.openBrowserAppNow());
  }

  private openBrowserAppNow(): void {
    if (this.browserApp === null) {
      this.browserApp = new BrowserApp({
        domicile: this.domicile,
        wm: this.wm,
        settings: this.settings,
        api: new ShellApi({ run: (argv) => this.runText(argv) }),
        agent: this.hermes(),
        run: (argv) => this.runText(argv),
        lang: () => this.settings.get().language,
        notify: (message) => this.showNotice(message),
        confirm: (options) => this.modal.confirm(options),
        prompt: (options) => this.modal.prompt(options),
        openVault: () => this.openVaultApp(),
        openAi: () => this.openAiApp(),
        installWebApp: (url, title) => this.openWebAppsApp({ url, title }),
        openFiles: (path) => this.openFilesApp(path),
        openFile: (path) => { this.openLegacyFile(path); },
      });
    }
    this.browserApp.open();
  }

  private openWebAppsApp(initial?: { url: string; title?: string }): void {
    const key = "shell:webapps";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      if (initial !== undefined) {
        if (initial.url.startsWith("webapp:")) {
          void this.webAppsApp?.openById(initial.url.slice("webapp:".length));
        } else {
          this.webAppsApp?.offer(initial);
        }
      }
      return;
    }
    this.webAppsApp = new WebAppsApp({
      domicile: this.domicile,
      lang: this.settings.get().language,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      refreshApps: () => void this.catalog.load(),
      ...(initial === undefined ? {} : { initial }),
    });
    this.wm.openShellWindow({
      key,
      title: this.settings.get().language === "ru" ? "Веб-приложения" : "Web Apps",
      width: 900,
      height: 700,
      content: this.webAppsApp.element(),
      onClose: () => {
        this.webAppsApp = null;
      },
    });
    this.webAppsApp.open();
  }

  private openToolsApp(initialTab?: ToolsTab): void {
    this.withBackend(() => this.openToolsAppNow(initialTab));
  }

  private openToolsAppNow(initialTab?: ToolsTab): void {
    const key = "shell:tools";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      if (initialTab !== undefined) this.toolsApp?.setTab(initialTab);
      return;
    }
    this.toolsApp = new ToolsApp({
      api: new ShellApi({ run: (argv) => this.runText(argv) }),
      lang: this.settings.get().language,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      openTranslator: () => this.openTranslatorApp(),
      ...(initialTab === undefined ? {} : { initialTab }),
    });
    this.wm.openShellWindow({
      key,
      title: this.settings.get().language === "ru" ? "Инструменты" : "Tools",
      width: 1020,
      height: 760,
      content: this.toolsApp.element(),
      onClose: () => {
        this.toolsApp = null;
      },
    });
    this.toolsApp.open();
  }

  private openTranslatorApp(initialPath?: string): void {
    this.withBackend(() => this.openTranslatorAppNow(initialPath));
  }

  private openTranslatorAppNow(initialPath?: string): void {
    const key = "shell:translator";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    this.translatorApp = new TranslatorApp({
      api: new ShellApi({ run: (argv) => this.runText(argv) }),
      lang: this.settings.get().language,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      ...(initialPath === undefined ? {} : { initialPath }),
    });
    this.wm.openShellWindow({
      key,
      title: this.settings.get().language === "ru" ? "Переводчик" : "Translator",
      width: 1120,
      height: 780,
      content: this.translatorApp.element(),
      onClose: () => {
        this.translatorApp = null;
      },
    });
    this.translatorApp.open();
  }

  /**
   * Shell-owned file picker for Notepad.  It is mounted in .dialog-layer, the
   * always-on-top layer, so Open/Save can never appear below another window.
   */
  private pickNotepadFile(request: PickFileRequest): Promise<PickFileResult> {
    if (this.notepadFilePicker === null) {
      this.notepadFilePicker = new FilePickerDialog({
        host: this.dialogLayer,
        lang: this.settings.get().language,
        run: (argv) => this.runText(argv),
      });
    }
    return this.notepadFilePicker.open(request);
  }

  private openNotepadApp(initialPath = ""): void {
    const key = "shell:notepad";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      if (initialPath !== "") void this.notepadApp?.openPath(initialPath);
      return;
    }
    const lang = this.settings.get().language;
    const app = new NotepadApp({
      api: new ShellApi({ run: (argv) => this.runText(argv) }),
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      prompt: (options) => this.modal.prompt(options),
      pickFile: (request) => this.pickNotepadFile(request),
      close: () => this.wm.close(key),
      ...(initialPath === "" ? {} : { initialPath }),
    });
    this.notepadApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Блокнот" : "Notepad",
      width: 1040,
      height: 720,
      content: app.element(),
      onBeforeClose: () => app.confirmClose(),
      onClose: () => {
        this.notepadFilePicker?.close();
        this.notepadFilePicker = null;
        app.destroy();
        this.notepadApp = null;
      },
    });
    void app.open();
  }

  private async openPigmentApp(): Promise<void> {
    const key = "shell:pigment";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    await this.warmLocalBackend();
    // A second launch can race the async warmup.
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const settings = this.settings.get();
    const override = (window as unknown as { __INFINITY_PIGMENT_URL__?: string })
      .__INFINITY_PIGMENT_URL__;
    const base = typeof override === "string" && override.trim() !== ""
      ? override
      : `${SHELL_API_BASE_URL}/pigment/`;
    const url = new URL(base, location.href);
    const appearance = this.decentralizationTheme();
    url.searchParams.set("theme", appearance.theme);
    url.searchParams.set("accent", appearance.accent);
    url.searchParams.set("font", appearance.font);
    url.searchParams.set("lang", settings.language);
    const frame = document.createElement("iframe");
    frame.className = "pigment-frame";
    frame.title = settings.language === "ru"
      ? "Пигмент — графический редактор"
      : "Pigment image editor";
    frame.setAttribute("allow", "clipboard-write");
    this.pigmentFrame = frame;
    this.wm.openShellWindow({
      key,
      title: settings.language === "ru"
        ? "Пигмент — графический редактор"
        : "Pigment image editor",
      width: 1280,
      height: 820,
      content: this.checkedIframe(frame, url.toString(), {
        retry: () => this.warmLocalBackend(),
      }),
      onClose: () => {
        if (this.pigmentFrame === frame) this.pigmentFrame = null;
      },
    });
  }

  /**
   * Wrap a same-origin shell iframe with a visible failure state.  A 404,
   * blocked frame or a renderer that never paints must not leave a plain dark
   * window with no way to recover.
   *
   * A heavy app may legitimately take longer than a network round trip before
   * its `load` event fires, so the timer is backed by a direct HTTP probe: a
   * served document is never reported as "offline", and a cached 404 document
   * is not mistaken for a running app.  Retry keeps the panel visible while it
   * reconnects, avoiding the old "UI flashes, then the error returns" loop.
   */
  private checkedIframe(
    frame: HTMLIFrameElement,
    src: string,
    options: {
      retry?: () => void | Promise<void>;
      timeoutMs?: number;
      /** Called once per failed attempt, e.g. to fall back to another app. */
      onFailure?: (kind: "offline" | "http" | "timeout" | "load", status: number) => void;
    } = {},
  ): HTMLElement {
    const ru = this.settings.get().language === "ru";
    const timeoutMs = Math.max(20_000, options.timeoutMs ?? 30_000);
    const host = h("div", {
      attrs: {
        style: "position:relative;width:100%;height:100%;min-height:0;background:#0b0f18",
      },
    });
    const panelTitle = h("b", {
      text: ru ? "Приложение не загрузилось" : "The app did not load",
    });
    const panelMessage = h("p", {
      attrs: { style: "max-width:420px;margin:8px auto 14px;color:#8d97ae;font-size:12px;line-height:1.5" },
      text: "",
    });
    const retryLabel = ru ? "Повторить" : "Retry";
    const retryButton = h("button", {
      attrs: { type: "button", style: "padding:8px 14px;border:1px solid rgba(255,255,255,.16);border-radius:9px;background:rgba(255,255,255,.06);color:#eef4ff;cursor:pointer" },
    }, h("span", { text: retryLabel })) as HTMLButtonElement;
    const panel = h("div", {
      attrs: {
        style: [
          "position:absolute", "inset:0", "z-index:4", "display:none",
          "place-items:center", "padding:24px", "text-align:center",
          "color:#dbe4f5", "background:#0b0f18",
        ].join(";"),
      },
    },
      h("div", {}, panelTitle, panelMessage, retryButton),
    );

    let settled = false;
    let frameLoaded = false;
    let retrying = false;
    let retryCount = 0;
    let slowWindows = 0;
    let timer = 0;
    let probeGeneration = 0;

    const cancelTimer = (): void => {
      if (timer === 0) return;
      window.clearTimeout(timer);
      timer = 0;
    };
    const setCopy = (title: string, message: string): void => {
      panelTitle.textContent = title;
      panelMessage.textContent = message;
    };
    const idleButton = (): void => {
      retryButton.disabled = false;
      retryButton.textContent = retryLabel;
    };
    const showFailure = (kind: "offline" | "http" | "timeout" | "load", status = 0): void => {
      if (settled) return;
      cancelTimer();
      panelTitle.textContent = ru ? "Приложение не загрузилось" : "The app did not load";
      if (kind === "offline") {
        panelMessage.textContent = ru
          ? "Служба InfinityOS ещё запускается или не отвечает. Повторите попытку через несколько секунд."
          : "The InfinityOS service is starting or not responding. Try again in a few seconds.";
      } else if (kind === "http") {
        panelMessage.textContent = ru
          ? `Страница приложения вернула ошибку HTTP ${status}. Проверьте, что файлы приложения установлены.`
          : `The app page returned HTTP ${status}. Check that the app files are installed.`;
      } else if (kind === "timeout") {
        panelMessage.textContent = ru
          ? "Страница не отрисовалась за отведённое время. Повторите попытку."
          : "The page did not render in time. Try again.";
      } else {
        panelMessage.textContent = ru
          ? "Не удалось открыть страницу приложения. Повторите попытку."
          : "The app page could not be opened. Try again.";
      }
      panel.style.display = "grid";
      retrying = false;
      idleButton();
      if (options.onFailure !== undefined) {
        try {
          options.onFailure(kind, status);
        } catch (error) {
          console.warn("infinity-domicile: app failure handler failed", error);
        }
      }
    };
    const settle = (): void => {
      if (settled) return;
      settled = true;
      retrying = false;
      cancelTimer();
      panel.style.display = "none";
      idleButton();
    };
    const frameDocument = (): Document | null => {
      try {
        return frame.contentDocument;
      } catch {
        // Cross-origin override: the frame itself is the only signal we have.
        return null;
      }
    };
    const armTimer = (delay: number): void => {
      cancelTimer();
      timer = window.setTimeout(() => {
        timer = 0;
        void verify();
      }, delay);
    };
    const verify = async (): Promise<void> => {
      if (settled) return;
      const doc = frameDocument();
      if (doc !== null && !looksLikeErrorDocument(doc) && frameHasContent(doc)) {
        settle();
        return;
      }
      const probe = await probeFrameSource(src, { timeoutMs: 6_000 });
      if (settled) return;
      if (probe.state === "http") {
        showFailure("http", probe.status);
        return;
      }
      if (probe.state === "offline") {
        showFailure("offline");
        return;
      }
      if (probe.state === "ok") {
        const current = frameDocument();
        if (current !== null && frameHasContent(current)) {
          settle();
          return;
        }
        // The HTML was served but no document painted.  A heavy app gets a
        // couple of extra windows; a permanently blank frame becomes a real
        // failure instead of waiting forever.
        if (frameLoaded || slowWindows >= 2) {
          showFailure("timeout");
        } else {
          slowWindows += 1;
          armTimer(15_000);
        }
        return;
      }
      // Cross-origin or non-HTTP override: trust a loaded document, otherwise
      // report a generic load failure only after the long timeout.
      if (doc !== null && !looksLikeErrorDocument(doc)) settle();
      else showFailure("load");
    };
    const startProbe = (generation: number): void => {
      void (async () => {
        const first = await probeFrameSource(src, { timeoutMs: 5_000 });
        if (settled || generation !== probeGeneration) return;
        if (first.state === "http") {
          showFailure("http", first.status);
          return;
        }
        if (first.state !== "offline") return;
        // warmLocalBackend() runs before the frame opens, but the Python
        // service can still need a moment to bind.  Retry once before calling
        // it offline so a normal cold start does not flash an error.
        await new Promise((resolve) => window.setTimeout(resolve, 2_500));
        if (settled || generation !== probeGeneration) return;
        const second = await probeFrameSource(src, { timeoutMs: 4_000 });
        if (settled || generation !== probeGeneration) return;
        if (second.state === "offline") showFailure("offline");
        else if (second.state === "http") showFailure("http", second.status);
      })();
    };
    const ready = (): void => {
      if (settled) return;
      frameLoaded = true;
      const doc = frameDocument();
      // A browser network error page often fires `load`.  Confirm HTTP state
      // before calling the app healthy; a real 200 app is trusted even if its
      // own copy happens to contain the word "error".
      if (doc !== null && looksLikeErrorDocument(doc)) {
        void verify();
        return;
      }
      settle();
    };
    const retry = (): void => {
      if (retrying) return;
      retrying = true;
      settled = false;
      frameLoaded = false;
      slowWindows = 0;
      cancelTimer();
      probeGeneration += 1;
      const generation = probeGeneration;
      retryButton.disabled = true;
      retryButton.textContent = ru ? "Подключение…" : "Connecting…";
      setCopy(
        ru ? "Подключение к приложению…" : "Connecting to the app…",
        ru
          ? "Служба InfinityOS перезапускается. Окно обновится автоматически."
          : "The InfinityOS service is being started. This window will refresh automatically.",
      );
      panel.style.display = "grid";
      try {
        const task = options.retry?.();
        if (task !== undefined && typeof (task as Promise<void>).then === "function") {
          void (task as Promise<void>).catch(() => undefined);
        }
      } catch {
        // The probe below is the source of truth.
      }
      startProbe(generation);
      armTimer(timeoutMs);
      try {
        const next = new URL(src, location.href);
        next.searchParams.set("_retry", `${Date.now()}-${++retryCount}`);
        frame.src = next.toString();
      } catch {
        frame.src = src;
      }
      // A user may retry again after the warmup window; never leave the button
      // dead if this attempt never produces a load/probe result.
      window.setTimeout(() => {
        if (settled || !retrying) return;
        retrying = false;
        idleButton();
      }, 15_000);
    };
    retryButton.addEventListener("click", retry);
    frame.addEventListener("load", ready);
    frame.addEventListener("error", () => {
      if (settled) return;
      void verify();
    });
    frame.src = src;
    host.append(frame, panel);
    startProbe(probeGeneration);
    armTimer(timeoutMs);
    return host;
  }

  private async savePigmentFile(
    name: string,
    mime: string,
    dataUrl: string,
  ): Promise<void> {
    const frame = this.pigmentFrame;
    const ru = this.settings.get().language === "ru";
    const reply = (ok: boolean, path = "", error = ""): void => {
      try {
        frame?.contentWindow?.postMessage(
          { type: "infinity-pigment-saved", ok, path, error },
          "*",
        );
      } catch {
        // The editor window closed while the file was being written.
      }
    };
    try {
      const plan = planPigmentSave(name, mime);
      const bytes = dataUrlBytes(dataUrl);
      const home = (await this.runText(["sh", "-c", 'printf %s "$HOME"'])).trim()
        || "/home/infinity";
      const directory = `${home}/${plan.folder}`;
      // createDir() refuses an existing folder, so use mkdir -p and verify the
      // result.  runText() swallows stderr/exit codes, which is why the stat
      // check below is the source of truth.
      await this.runText(["sh", "-c", `mkdir -p -- ${shellQuote(directory)}`]);
      const directoryStat = unwrapFileResult(await this.domicile.files.stat(directory));
      if (!directoryStat.ok) {
        throw new Error(directoryStat.error || (ru ? "папка недоступна" : "folder is unavailable"));
      }
      const path = `${directory}/${plan.name}`;
      const written = unwrapFileResult(await this.domicile.files.write(path, bytes));
      if (!written.ok) {
        throw new Error(written.error || (ru ? "запись не удалась" : "write failed"));
      }
      reply(true, path);
      this.showNotice(
        ru ? `Пигмент: сохранено ${path}` : `Pigment: saved ${path}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      reply(false, "", message);
      this.showNotice(
        ru
          ? `Пигмент: не удалось сохранить — ${message}`
          : `Pigment: save failed — ${message}`,
      );
    }
  }

  private async openCalculatorApp(): Promise<void> {
    const key = "shell:calculator";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    await this.warmLocalBackend();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const override = (window as unknown as { __INFINITY_CALCULATOR_URL__?: string })
      .__INFINITY_CALCULATOR_URL__;
    const appearance = this.decentralizationTheme();
    // The launcher opens the full calculator page: engineering modes,
    // converter, graphs, programmer, statistics, dates, percentages and
    // equations all live there.  The native CalculatorApp is only a fallback
    // for an environment where a DOM iframe cannot be created at all.
    let frame: HTMLIFrameElement | null = null;
    try {
      frame = document.createElement("iframe");
    } catch {
      frame = null;
    }
    if (frame !== null) {
      const base = typeof override === "string" && override.trim() !== ""
        ? override
        : `${SHELL_API_BASE_URL}/calculator/`;
      const url = new URL(base, location.href);
      url.searchParams.set("lang", lang);
      url.searchParams.set("theme", appearance.theme);
      url.searchParams.set("accent", appearance.accent);
      url.searchParams.set("font", appearance.font);
      frame.className = "calculator-frame";
      frame.title = lang === "ru" ? "Калькулятор" : "Calculator";
      frame.setAttribute("allow", "clipboard-write");
      this.wm.openShellWindow({
        key,
        title: lang === "ru" ? "Калькулятор" : "Calculator",
        width: 600,
        height: 740,
        content: this.checkedIframe(frame, url.toString(), {
          retry: () => this.warmLocalBackend(),
        }),
      });
      return;
    }
    const app = new CalculatorApp({
      lang,
      notify: (message) => this.showNotice(message),
      close: () => this.wm.close(key),
    });
    this.calculatorApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Калькулятор" : "Calculator",
      width: 600,
      height: 740,
      content: app.element(),
      onClose: () => {
        this.calculatorApp = null;
      },
    });
    app.open();
  }

  private openStopwatchApp(): void {
    const key = "shell:stopwatch";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new StopwatchApp({
      lang,
      close: () => this.wm.close(key),
    });
    this.stopwatchApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Секундомер" : "Stopwatch",
      width: 560,
      height: 700,
      content: app.element(),
      onClose: () => {
        app.destroy();
        this.stopwatchApp = null;
      },
    });
    app.open();
  }

  private openTimerApp(): void {
    const key = "shell:timer";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new TimerApp({
      lang,
      notify: (message) => this.showNotice(message),
      close: () => this.wm.close(key),
    });
    this.timerApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Таймер" : "Timer",
      width: 560,
      height: 680,
      content: app.element(),
      onClose: () => {
        app.destroy();
        this.timerApp = null;
      },
    });
    app.open();
  }

  /**
   * Host one of the old GTK/WebKit app pages in a Domicile webview.  The page
   * URL, backend APIs and Qdrant/llama.cpp integration are unchanged; only the
   * window host moves from WebKit to the Domicile engine.
   */
  /**
   * Legacy pages are served from 127.0.0.1:8787, a different origin from the
   * shell.  Pass the current theme in the URL so their own theme bootstrap is
   * correct on the first paint; the backend also injects a polling bootstrap
   * for pages opened without this query.
   */
  private legacyPageQuery(params: string): string {
    const pair = `theme=${encodeURIComponent(this.decentralizationTheme().theme)}`;
    const query = params === "" ? "" : params.startsWith("?") ? params : `?${params}`;
    if (query === "") return `?${pair}`;
    if (/(?:^|[?&])theme=/.test(query)) return query;
    return `${query}${query.endsWith("?") || query.endsWith("&") ? "" : "&"}${pair}`;
  }

  private openLegacyPage(page: (typeof LEGACY_PAGE_APPS)[number], params = ""): void {
    this.withBackend(() => this.openLegacyPageNow(page, params));
  }

  private openLegacyPageNow(page: (typeof LEGACY_PAGE_APPS)[number], params = ""): void {
    const key = `shell:native:${page.name}`;
    const base = SHELL_API_BASE_URL.replace(/\/$/, "");
    const query = this.legacyPageQuery(params);
    const existingView = this.legacyViews.get(key);
    if (existingView !== undefined && this.wm.windows.has(key)) {
      if (params !== "") {
        existingView.setAttribute("src", `${base}${page.path}${query}`);
      }
      this.wm.focus(key);
      return;
    }
    if (page.name === "agent") {
      // The old shell started the ASIO/llama.cpp agent before opening the page.
      // Use the authenticated client: raw curl lacks X-Infinity-Token/Origin
      // and is rejected by the write guard.
      void this.legacyClient().post("/api/agent/server/start");
    }
    if (page.name === "zim") {
      void this.legacyClient().post("/api/zim/start");
    }
    const view = document.createElement("webview") as HTMLElement;
    view.className = "native-page-webview";
    view.style.cssText = "width:100%;height:100%;border:0;background:#111";
    view.setAttribute("partition", "persist:infinityos-native");
    view.setAttribute("allowpopups", "");
    view.setAttribute("src", `${base}${page.path}${query}`);
    // The page's own close button calls window.close(); Domicile reports it as
    // domicile-close on the webview and waits for the shell to remove the view.
    view.addEventListener("domicile-close", () => this.wm.close(key));
    // Legacy pages still carry links to "/" and "/settings", which are the old
    // WebKit shell.  Keep those links from replacing the app with home.html:
    // "/" returns to the Domicile desktop and "/settings" opens Domicile
    // settings.  Page-level history fixes handle Back; this catches links.
    const pageOrigin = new URL(base).origin;
    view.addEventListener("domicile-will-navigate", (event) => {
      const target = (event as Event & { url?: string }).url ?? "";
      let next: URL;
      try {
        next = new URL(target, `${base}/`);
      } catch {
        return;
      }
      if (next.origin !== pageOrigin) return;
      if (next.pathname === "/") {
        event.preventDefault();
        this.wm.close(key);
      } else if (next.pathname === "/settings") {
        event.preventDefault();
        this.openSystemSettings();
      }
    });
    this.legacyViews.set(key, view);
    this.wm.openShellWindow({
      key,
      title: page.title,
      width: page.width,
      height: page.height,
      content: view,
      onClose: () => {
        const stopRoute =
          page.name === "zim"
            ? "/api/zim/stop"
            : page.name === "agent"
              ? "/api/agent/server/stop"
              : page.name === "fractalis"
                ? "/api/fractique/stop"
                : "";
        // Agent also owns Hermes, which an open AI window and Infinity Social
        // still use.  Social is a top-level browser app, not a shell window.
        const sharedWithSocial =
          page.name === "agent" &&
          (this.domicile.browser.windows ?? []).some((item) =>
            /\/decentralization\//.test(item.url),
          );
        const sharedWithAi =
          page.name === "agent" &&
          (this.wm.windows.has("shell:ai") || sharedWithSocial);
        // A ZIM article can be open in a browser window after the library
        // window is closed; keep kiwix-serve alive for it.
        const sharedWithZim =
          page.name === "zim" &&
          (this.domicile.browser.windows ?? []).some((item) =>
            /\/zim(\/|$)|kiwix/i.test(item.url),
          );
        this.legacyViews.delete(key);
        view.remove();
        releaseFor(view);
        if (stopRoute !== "" && !sharedWithAi && !sharedWithZim) {
          void this.legacyClient().post(stopRoute, {}, { timeoutSeconds: 8 });
        }
      },
    });
  }

  /** Route a file opened by `infinity-open` to the same native page the old shell used. */
  private openLegacyFile(path: string): boolean {
    const target = path.replace(/^file:\/\//, "").trim();
    if (target === "") return false;
    const base = target.split(/[\\/]/).pop() ?? target;
    const ext = base.includes(".") ? `.${base.split(".").pop()?.toLowerCase() ?? ""}` : "";
    if (/^magnet:/i.test(target)) {
      this.openTorrentApp(target);
      return true;
    }
    if (ext === ".torrent") {
      this.openTorrentApp(target);
      return true;
    }
    if (ext === ".zim") {
      const id = base.slice(0, -4);
      const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "zim");
      if (page !== undefined) {
        this.openLegacyPage(page, `?file=${encodeURIComponent(id)}`);
        return true;
      }
      return false;
    }
    if (BOOK_EXTENSIONS.has(ext) || base.toLowerCase().endsWith(".fb2.zip")) {
      const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "books");
      if (page !== undefined) {
        this.openLegacyPage(page, `?open=${encodeURIComponent(target)}`);
        return true;
      }
      return false;
    }
    if (TEXT_EXTENSIONS.has(ext)) {
      this.openNotepadApp(target);
      return true;
    }
    if (IMAGE_EXTENSIONS.has(ext)) {
      try {
        this.domicile.processes.launch(["/usr/bin/infinity-photos", target]);
      } catch (error) {
        console.error("infinity-domicile: photo viewer failed", error);
        this.openBrowserFile(target);
      }
      return true;
    }
    if (AUDIO_EXTENSIONS.has(ext)) {
      // The old shell started audio in the mini player instead of the big window.
      const api = this.legacyClient();
      this.openMiniPlayer();
      void api.post("/api/media/play", { path: target }).then((result) => {
        if (!result.ok) {
          this.showNotice(
            this.settings.get().language === "ru"
              ? `Не удалось воспроизвести: ${base}`
              : `Could not play: ${base}`,
          );
          return;
        }
        window.setTimeout(() => void this.refreshMedia(true), 250);
      });
      return true;
    }
    if (VIDEO_EXTENSIONS.has(ext)) {
      // A video double-click gets the floating player, not a browser tab:
      // it starts immediately, keeps the desktop visible and has a one-click
      // hand-off to the full Media application for formats the engine cannot
      // decode (MKV/HEVC and similar).
      this.openMiniVideo(target);
      return true;
    }
    if (ext === ".html" || ext === ".htm" || ext === ".xhtml") {
      this.openBrowserFile(target);
      return true;
    }
    if (ARCHIVE_EXTENSIONS.has(ext)) {
      this.openFilesApp(target);
      return true;
    }
    // Unknown files: let the Domicile browser try instead of spawning a
    // desktop opener that may not exist in the session.
    this.openBrowserFile(target);
    return true;
  }

  /** Open a local file in the Domicile browser's file viewer. */
  private openBrowserFile(path: string): void {
    this.openBrowserApp();
    this.browserApp?.openFile(path);
  }

  /** Route an explicit Open With choice to the native page that owns it. */
  private openAppWith(
    app: { key: string; command: readonly string[]; desktopId?: string },
    path: string,
  ): boolean {
    const identity = `${app.key} ${app.desktopId ?? ""} ${app.command.join(" ")}`.toLowerCase();
    const base = path.split(/[\\/]/).pop() ?? path;
    const ext = base.includes(".") ? `.${base.split(".").pop()?.toLowerCase()}` : "";
    const browser =
      identity.includes("infinity-browser") ||
      identity.includes("--app browser") ||
      identity.includes("--browser");
    if (browser) {
      this.openBrowserFile(path);
      return true;
    }
    const torrent = identity.includes("infinity-torrent") || identity.includes("--app torrent");
    if (torrent && (ext === ".torrent" || /^magnet:/i.test(path))) {
      this.openTorrentApp(path);
      return true;
    }
    const media = identity.includes("infinity-media") || identity.includes("--app media");
    if (media && (AUDIO_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext))) {
      if (VIDEO_EXTENSIONS.has(ext)) this.openMediaPath(path);
      else this.openLegacyFile(path);
      return true;
    }
    const books = identity.includes("infinity-books") || identity.includes("--app books");
    if (books) {
      const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "books");
      if (page !== undefined) {
        this.openLegacyPage(page, `?open=${encodeURIComponent(path)}`);
        return true;
      }
    }
    const zim = identity.includes("infinity-zim") || identity.includes("--app zim");
    if (zim && ext === ".zim") {
      this.openLegacyFile(path);
      return true;
    }
    const html =
      identity.includes("infinity-htmlviewer") || identity.includes("--app htmlviewer");
    if (html && (ext === ".html" || ext === ".htm" || ext === ".xhtml")) {
      const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "htmlviewer");
      if (page !== undefined) {
        this.openLegacyPage(page, `?path=${encodeURIComponent(path)}`);
        return true;
      }
    }
    return false;
  }

  /** Answer an engine alert/confirm/prompt/beforeunload from a webview. */
  private async answerWebviewDialog(event: Event): Promise<void> {
    const dialog = event as Event & {
      dialogType?: string;
      origin?: string | null;
      message?: string;
      defaultValue?: string;
      accept?: (value?: string) => void;
      dismiss?: () => void;
    };
    if (typeof dialog.accept !== "function" || typeof dialog.dismiss !== "function") {
      return;
    }
    event.preventDefault();
    const ru = this.settings.get().language === "ru";
    const title = dialog.origin ?? (ru ? "Страница" : "Page");
    const message = dialog.message ?? "";
    try {
      if (dialog.dialogType === "alert") {
        await this.modal.confirm({
          title,
          message,
          confirmText: "OK",
          cancelText: "OK",
        });
        dialog.accept();
        return;
      }
      if (dialog.dialogType === "prompt") {
        const value = await this.modal.prompt({
          title,
          message,
          value: dialog.defaultValue ?? "",
          confirmText: ru ? "ОК" : "OK",
          cancelText: ru ? "Отмена" : "Cancel",
        });
        if (value === null) dialog.dismiss();
        else dialog.accept(value);
        return;
      }
      if (dialog.dialogType === "beforeunload") {
        const leave = await this.modal.confirm({
          title: ru ? "Покинуть страницу?" : "Leave this page?",
          message: ru
            ? "Страница просит подтвердить уход. Несохранённые изменения могут быть потеряны."
            : "The page asks you to confirm leaving. Unsaved changes may be lost.",
          detail: dialog.origin ?? undefined,
          confirmText: ru ? "Выйти" : "Leave",
          cancelText: ru ? "Остаться" : "Stay",
          danger: true,
        });
        if (leave) dialog.accept();
        else dialog.dismiss();
        return;
      }
      const ok = await this.modal.confirm({
        title,
        message,
        confirmText: ru ? "ОК" : "OK",
        cancelText: ru ? "Отмена" : "Cancel",
      });
      if (ok) dialog.accept();
      else dialog.dismiss();
    } catch {
      dialog.dismiss();
    }
  }

  private async warmLocalBackend(): Promise<void> {
    await new ShellApi({ run: (argv) => this.runText(argv) }).warmBackend();
    if (this.destroyed) return;
    // The boot-time appearance push fails cleanly while the backend is
    // stopped; send it once the first app brings the backend up.
    if (this.appearanceSignature === "") this.applyAppearance(this.settings.get());
  }

  /** Open an app only after its lazy backend is reachable. */
  private withBackend(action: () => void): void {
    void this.warmLocalBackend()
      .catch(() => undefined)
      .then(() => {
        if (!this.destroyed) action();
      });
  }

  /** Open the Fractalis wallpaper generator in a native Domicile window. */
  private async openFractalisApp(): Promise<void> {
    await this.warmLocalBackend();
    const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "fractalis");
    if (page !== undefined) this.openLegacyPage(page);
  }

  private openAiApp(): void {
    const key = "shell:ai";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new AiApp({
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      client: this.hermes(),
      close: () => this.wm.close(key),
    });
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "AI-ассистент" : "AI assistant",
      width: 960,
      height: 700,
      content: app.element(),
      onClose: () => app.destroy(),
    });
    void app.open();
  }

  /**
   * Minimal builds enable iPlay 2.0 by default.  INFINITY_IPLAY2 is an explicit
   * override: `1/true/yes/on` forces it on, `0/false/no/off` forces it off;
   * when the variable is unset the stored setting/default decides.  The
   * environment is read once through the same process bridge as the rest of
   * the shell, then cached.
   */
  private async iplay2Enabled(): Promise<boolean> {
    if (!this.iplay2EnvChecked) await this.probeIplay2Env();
    if (this.iplay2EnvFlag !== null) return this.iplay2EnvFlag;
    return this.settings.get().iplay2Enabled === true;
  }

  private async probeIplay2Env(): Promise<void> {
    if (this.iplay2EnvChecked) return;
    if (this.iplay2EnvProbe !== null) return this.iplay2EnvProbe;
    const probe = (async (): Promise<void> => {
      const raw = await this.runText(
        ["sh", "-c", 'printf %s "${INFINITY_IPLAY2:-}"'],
        3,
      );
      this.iplay2EnvFlag = iplay2FlagOverride(raw) ?? null;
      this.iplay2EnvChecked = true;
    })();
    this.iplay2EnvProbe = probe.finally(() => {
      this.iplay2EnvProbe = null;
    });
    return this.iplay2EnvProbe;
  }

  private iplay2PageUrl(path = "", launch = false): string {
    const override = (window as unknown as { __INFINITY_IPLAY2_URL__?: string })
      .__INFINITY_IPLAY2_URL__;
    const base = typeof override === "string" && override.trim() !== ""
      ? override
      : `${SHELL_API_BASE_URL}/apps/iplay2.html`;
    return iplay2Url(base, {
      path: path.trim(),
      lang: this.settings.get().language,
      launch,
    });
  }

  /**
   * Host InfinityHub in a Domicile iframe.  The launcher script owns the
   * Python bridge on 127.0.0.1:8099; an iframe keeps the same-origin close
   * bridge and avoids the webview load failures seen on software renderers.
   */
  private openHubApp(): void {
    const key = "shell:hub";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    let view: HTMLIFrameElement;
    try {
      view = document.createElement("iframe");
    } catch {
      this.showNotice(
        this.settings.get().language === "ru"
          ? "InfinityHub: iframe недоступен"
          : "InfinityHub: iframe is unavailable",
      );
      return;
    }
    const url = "http://127.0.0.1:8099/";
    view.className = "native-page-webview";
    view.style.cssText = "width:100%;height:100%;border:0;background:#0b0f18";
    view.setAttribute("allow", "clipboard-write; fullscreen");
    const onMessage = (event: MessageEvent): void => {
      if (event.source === view.contentWindow
          && event.data?.type === "infinityos:close") {
        this.wm.close(key);
      }
    };
    window.addEventListener("message", onMessage);
    this.wm.openShellWindow({
      key,
      title: "InfinityHub",
      width: 1360,
      height: 900,
      content: view,
      onClose: () => window.removeEventListener("message", onMessage),
    });
    // Start the local bridge before the frame navigates, then poll /health.
    // The old route depended on launcher -> D-Bus -> infinity-open; when that
    // chain failed the launcher fell back to xdg-open and the user saw a
    // browser/chat page instead of InfinityHub.  The shell can own the whole
    // path: spawn the same serve.py, wait until it answers and only then load
    // the page.  When the launcher already started it, /health is immediate.
    const script = [
      "set -u",
      "url=http://127.0.0.1:8099/",
      "if ! curl -fsS --max-time 1 \"${url}health\" >/dev/null 2>&1; then",
      "  rt=\"${XDG_RUNTIME_DIR:-/tmp}\"",
      "  nohup python3 /usr/share/infinityos/infinityhub/serve.py --bind 127.0.0.1 --port 8099 >\"${rt}/infinityhub.log\" 2>&1 &",
      "fi",
      "i=0",
      "while [ \"$i\" -lt 60 ]; do",
      "  if curl -fsS --max-time 1 \"${url}health\" >/dev/null 2>&1; then exit 0; fi",
      "  sleep 0.15",
      "  i=$((i + 1))",
      "done",
      "exit 1",
    ].join("\n");
    void this.runText(["sh", "-lc", script])
      .then(() => { view.src = url; })
      .catch(() => { view.src = url; });
  }

  /**
   * Open the new Infinity Play web app.  It has its own key/title/icon so the
   * classic `shell:portproton` window and .exe associations keep working.  If
   * the page is missing (404/offline/render failure), fall back to the classic
   * IPlay window and tell the user instead of leaving a dead frame.
   */
  private openIplay2App(
    initialPath = "",
    onUnavailable?: () => void,
    launch = false,
  ): void {
    const key = "shell:iplay2";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      if (initialPath !== "" && this.iplay2Frame !== null) {
        this.iplay2Frame.src = this.iplay2PageUrl(initialPath, launch);
      }
      return;
    }
    if (this.iplay2Opening) return;
    this.iplay2Opening = true;
    const ru = this.settings.get().language === "ru";
    let fellBack = false;
    const fallback = (kind: string, status: number): void => {
      if (fellBack) return;
      fellBack = true;
      console.warn("infinity-domicile: iPlay 2.0 unavailable", kind, status);
      if (this.destroyed) return;
      if (this.wm.windows.has(key)) this.wm.close(key);
      // A double-click keeps its old silent-launch fallback; a menu launch
      // opens the classic IPlay window with the same file preselected.
      if (onUnavailable !== undefined) onUnavailable();
      else this.openPortProtonApp(initialPath);
      this.showNotice(
        ru
          ? "iPlay 2.0 не загрузился — использую классический IPlay."
          : "iPlay 2.0 did not load — using classic IPlay.",
      );
    };
    void (async () => {
      try {
        // A failed warmup must not block the frame probe/fallback path.
        try {
          await this.warmLocalBackend();
        } catch (error) {
          console.warn("infinity-domicile: iPlay 2.0 backend warmup failed", error);
        }
        if (this.destroyed) return;
        if (this.wm.windows.has(key)) {
          this.wm.focus(key);
          return;
        }
        if (!(await this.iplay2Enabled())) {
          fallback("disabled", 0);
          return;
        }
        let frame: HTMLIFrameElement | null = null;
        try {
          frame = document.createElement("iframe");
        } catch {
          frame = null;
        }
        if (frame === null) {
          fallback("iframe", 0);
          return;
        }
        frame.className = "iplay2-frame";
        frame.title = "Infinity Play";
        frame.style.cssText = "width:100%;height:100%;border:0;background:#0b0f18";
        frame.setAttribute("allow", "clipboard-write");
        this.iplay2Frame = frame;
        const onFrameMessage = (event: MessageEvent): void => {
          if (event.source === frame?.contentWindow
              && event.data?.type === "infinityos:close") {
            this.wm.close(key);
          }
        };
        window.addEventListener("message", onFrameMessage);
        const content = this.checkedIframe(frame, this.iplay2PageUrl(initialPath, launch), {
          retry: () => this.warmLocalBackend(),
          onFailure: (kind, status) => fallback(kind, status),
        });
        this.wm.openShellWindow({
          key,
          title: "Infinity Play",
          width: 1360,
          height: 900,
          content,
          onClose: () => {
            window.removeEventListener("message", onFrameMessage);
            if (this.iplay2Frame === frame) this.iplay2Frame = null;
          },
        });
      } finally {
        this.iplay2Opening = false;
      }
    })();
  }

  private createIplayApp(silent: boolean): PortProtonApp {
    const lang = this.settings.get().language;
    return new PortProtonApp({
      lang,
      run: (argv) => this.runText(argv),
      notify: silent ? () => {} : (message) => this.showNotice(message),
      confirm: silent ? async () => false : (options) => this.modal.confirm(options),
      close: silent ? () => {} : () => this.wm.close("shell:portproton"),
      launch: (argv) => this.domicile.processes.launch(argv),
    });
  }

  private openPortProtonApp(initialPath = ""): void {
    const key = "shell:portproton";
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      if (initialPath !== "") void this.portProtonApp?.openExternal(initialPath);
      return;
    }
    const app = this.createIplayApp(false);
    this.portProtonApp = app;
    this.wm.openShellWindow({
      key,
      title: "IPlay",
      width: 1240,
      height: 800,
      content: app.element(),
      onClose: () => {
        app.destroy();
        this.portProtonApp = null;
      },
    });
    void (async () => {
      await app.open();
      if (initialPath !== "") await app.openExternal(initialPath);
    })();
  }

  /**
   * Double-clicking a Windows executable opens Infinity Play with the file
   * preselected when iPlay 2.0 is enabled.  With the feature off (or for a
   * non-Windows path) the classic silent launch keeps its old behaviour.
   */
  private openWindowsFile(path: string, acknowledge = false): void {
    if (!isWindowsLaunchFile(path)) {
      this.openWindowsFileLegacy(path, acknowledge);
      return;
    }
    void this.iplay2Enabled()
      .then((enabled) => {
        if (!enabled) {
          this.openWindowsFileLegacy(path, acknowledge);
          return;
        }
        // Tell the D-Bus wrapper the file is handled even though the user
        // confirms the launch inside Infinity Play.
        if (acknowledge) this.ackWindowsLaunch();
        // A Files double-click starts the file: the page imports it, prepares
        // the prefix and launches with progress.  A menu launch still only
        // opens the item.
        this.openIplay2App(path, () => this.openWindowsFileLegacy(path, false, false), true);
      })
      .catch((error) => {
        console.warn("infinity-domicile: iPlay 2.0 routing failed", error);
        this.openWindowsFileLegacy(path, acknowledge);
      });
  }

  /**
   * The pre-iPlay-2.0 path: start the file with saved/default settings and no
   * launcher window.  Kept intact for the feature-off case and as fallback.
   */
  private openWindowsFileLegacy(
    path: string,
    acknowledge = false,
    announce = true,
  ): void {
    const app = this.portProtonApp ?? this.silentIplayApp ?? (this.silentIplayApp = this.createIplayApp(true));
    const ru = this.settings.get().language === "ru";
    if (announce && !acknowledge) {
      this.showNotice(ru ? "Подготовка к запуску…" : "Preparing to launch…");
    }
    void app.launchExternalSilent(path).then((ok) => {
      if (ok) {
        if (acknowledge) this.ackWindowsLaunch();
        return;
      }
      // The D-Bus wrapper has its own direct fallback. A double-click from
      // Files has no wrapper, so bring up IPlay with the file instead of
      // leaving the user with a message and no window.
      if (acknowledge) return;
      this.openPortProtonApp(path);
      this.showNotice(
        ru
          ? "Не удалось запустить автоматически. Открываю IPlay…"
          : "Could not start automatically. Opening IPlay…",
      );
    });
  }

  /** Tell the Python backend about Domicile's lock screen so vault/security APIs lock too. */
  private syncBackendLock(): void {
    this.lockApi ??= new ShellApi({ run: (argv) => this.runText(argv) });
    void this.lockApi.post("/api/session/lock-state", {
      locked: this.domicile.session.locked === true,
    });
  }

  /** Acknowledge a wrapper signal so `infinityos-open-windows` does not fall back. */
  private ackWindowsLaunch(): void {
    void this.runText([
      "sh",
      "-c",
      'd="${XDG_STATE_HOME:-$HOME/.local/state}/infinityos"; mkdir -p "$d" 2>/dev/null; date +%s%N > "$d/iplay-open.ack" 2>/dev/null || true',
    ]);
  }

  /** Listen for `org.infinityos.IPlay.Open` (and the legacy iStart name). */
  private setupIPlayBridge(): void {
    const dbus = this.domicile.dbus;
    if (dbus === undefined) return;
    for (const iface of ["org.infinityos.IPlay", "org.infinityos.iStart"]) {
      try {
        const listening = dbus.match({ bus: 0, interface: iface, member: "Open" });
        const reader = listening.items.getReader();
        const pump = async (): Promise<void> => {
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done === true) break;
              if (value.kind !== 0) continue;
              const body = value.item?.body;
              const path = Array.isArray(body) && typeof body[0] === "string" ? body[0] : "";
              if (path.startsWith("/")) this.openWindowsFile(path, true);
            }
          } catch {
            // The compositor restarted; the match is gone.
          }
        };
        void pump();
        this.cleanups.push(() => listening.stop());
      } catch (error) {
        console.warn(`infinity-domicile: ${iface} D-Bus bridge unavailable`, error);
      }
    }
  }

  /**
   * Dispatch an `infinity-open --app NAME [PATH]` request without spawning the
   * shim again.  The fake record reuses launchApp(), which already has a
   * handler for every name in OPEN_APP_NAMES.
   */
  private openNamedApp(name: string, path = ""): boolean {
    const clean = name.trim().toLowerCase();
    if (!OPEN_APP_NAMES.has(clean)) {
      this.showNotice(
        this.settings.get().language === "ru"
          ? `Неизвестное приложение: ${name}`
          : `Unknown application: ${name}`,
      );
      return false;
    }
    if (clean === "miniplayer") {
      this.openMiniPlayer();
      return true;
    }
    if (clean === "mini-video" || clean === "mini_video") {
      if (path !== "") {
        this.openMiniVideo(path);
      } else {
        this.openMiniVideoFromSettings();
      }
      return true;
    }
    if (path !== "") {
      if (clean === "notepad") {
        this.openNotepadApp(path);
        return true;
      }
      if (clean === "files") {
        this.openFilesApp(path);
        return true;
      }
      if (clean === "iplay") {
        // "Open with IPlay" must actually hand the file to the launcher,
        // not just open an empty IPlay window.
        this.openPortProtonApp(path);
        return true;
      }
      if (clean === "iplay2") {
        // The new page receives ?path=…; a disabled flag still falls back to
        // the classic launcher instead of losing the file argument.
        void this.iplay2Enabled().then((enabled) => {
          if (enabled) this.openIplay2App(path);
          else this.openPortProtonApp(path);
        });
        return true;
      }
      if (clean === "torrent") {
        this.openTorrentApp(path);
        return true;
      }
      if (clean === "browser") {
        this.openBrowserFile(path);
        return true;
      }
      if (clean === "books") {
        const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "books");
        if (page !== undefined) {
          this.openLegacyPage(page, `?open=${encodeURIComponent(path)}`);
          return true;
        }
      }
      if (clean === "media" || clean === "zim") {
        return this.openLegacyFile(path);
      }
      if (clean === "htmlviewer") {
        const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "htmlviewer");
        if (page !== undefined) {
          this.openLegacyPage(page, `?path=${encodeURIComponent(path)}`);
          return true;
        }
      }
    }
    const record: AppRecord = {
      id: `infinity-${clean}.desktop`,
      key: `infinity-${clean}`,
      name: clean,
      comment: "",
      command: ["infinity-open", "--app", clean],
      exec: `infinity-open --app ${clean}`,
      mimeTypes: [],
      words: "",
      icon: "",
      preview: undefined,
      terminal: undefined,
      windowClass: undefined,
    };
    this.launchApp(record);
    return true;
  }

  /** Open a package-generated webapp through the shell backend's local server. */
  private async openWebApp(id: string): Promise<boolean> {
    const clean = id.trim();
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(clean)) return false;
    await this.warmLocalBackend();
    const result = await this.legacyClient().get<{ url?: string; error?: string }>(
      `/api/store/webapp?id=${encodeURIComponent(clean)}`,
      { timeoutSeconds: 12 },
    );
    const url = typeof result.value?.url === "string" ? result.value.url : "";
    if (!result.ok || url === "") {
      this.showNotice(
        this.settings.get().language === "ru"
          ? `Не удалось открыть веб-приложение: ${clean}`
          : `Could not open web app: ${clean}`,
      );
      return false;
    }
    try {
      if (this.domicile.browser.openApp !== undefined) {
        const id = `webapp:${clean}`;
        const windows = this.domicile.browser.windows;
        const reuse = windows === undefined
          ? 1
          : windows.some((item) => item.isApp === true && item.appId === id) ? 1 : 0;
        this.domicile.browser.openApp(url, { id, reuse });
      } else {
        this.domicile.browser.open(url);
      }
      return true;
    } catch (error) {
      this.showNotice(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  /** Acknowledge an `infinity-open` request after the shell has dispatched it. */
  private ackOpenLaunch(token: string): void {
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(token)) return;
    void this.runText([
      "sh",
      "-c",
      'd="${XDG_STATE_HOME:-$HOME/.local/state}/infinityos"; mkdir -p "$d" 2>/dev/null; : > "$d/open-' +
        token +
        '.ack" 2>/dev/null || true',
    ]);
  }

  /**
   * Listen for `org.infinityos.Open.*` signals from the non-GTK launcher.
   * The shim sends a unique token and waits for the matching ack file, so a
   * failed dispatch is visible instead of silently launching another shell.
   */
  private setupOpenBridge(): void {
    const dbus = this.domicile.dbus;
    if (dbus === undefined) return;
    for (const member of ["OpenApp", "OpenAppFile", "OpenFile", "OpenWebApp"]) {
      try {
        const listening = dbus.match({ bus: 0, interface: "org.infinityos.Open", member });
        const reader = listening.items.getReader();
        const pump = async (): Promise<void> => {
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done === true) break;
              if (value.kind !== 0) continue;
              const body = value.item?.body;
              if (!Array.isArray(body)) continue;
              const args = body.filter((item): item is string => typeof item === "string");
              const token = args[args.length - 1] ?? "";
              if (!/^[A-Za-z0-9._-]{1,80}$/.test(token)) continue;
              const values = args.slice(0, -1);
              let opened = false;
              switch (member) {
                case "OpenApp":
                  opened = this.openNamedApp(values[0] ?? "");
                  break;
                case "OpenAppFile":
                  opened = this.openNamedApp(values[0] ?? "", values[1] ?? "");
                  break;
                case "OpenFile":
                  opened = this.openLegacyFile(values[0] ?? "");
                  break;
                case "OpenWebApp":
                  opened = await this.openWebApp(values[0] ?? "");
                  break;
              }
              if (opened) this.ackOpenLaunch(token);
            }
          } catch {
            // The compositor restarted; the match is gone.
          }
        };
        void pump();
        this.cleanups.push(() => listening.stop());
      } catch (error) {
        console.warn(`infinity-domicile: org.infinityos.Open.${member} bridge unavailable`, error);
      }
    }
  }

  /**
   * Let the Hub/store backend ask for an immediate catalog refresh after a
   * package install: `busctl --user emit /org/infinityos/Shell
   * org.infinityos.Shell RefreshApps`.
   */
  private setupAppCatalogBridge(): void {
    const dbus = this.domicile.dbus;
    if (dbus === undefined) return;
    try {
      const listening = dbus.match({
        bus: 0,
        interface: "org.infinityos.Shell",
        member: "RefreshApps",
      });
      const reader = listening.items.getReader();
      const pump = async (): Promise<void> => {
        try {
          for (;;) {
            const { done } = await reader.read();
            if (done === true) break;
            void this.catalog.load();
          }
        } catch {
          // The compositor restarted; the match is gone.
        }
      };
      void pump();
      this.cleanups.push(() => listening.stop());
    } catch (error) {
      console.warn("infinity-domicile: org.infinityos.Shell.RefreshApps bridge unavailable", error);
    }
  }

  /**
   * The catalog is built from .desktop files.  pacman/AUR installs happen
   * outside the shell, so poll it occasionally; AppCatalog.load() only
   * notifies the UI when the app list actually changed.
   */
  private startAppCatalogWatch(): void {
    if (this.catalogTimer !== undefined) return;
    this.catalogTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void this.catalog.load();
    }, 45000);
  }

  private async captureRegionDataUrl(geometry: string): Promise<string | undefined> {
    const script = [
      "f=$(mktemp --suffix=.png) || exit 0",
      `grim -g ${shellQuote(geometry)} "$f" >/dev/null 2>&1 || { rm -f "$f"; exit 0; }`,
      "if command -v convert >/dev/null 2>&1; then",
      "  convert \"$f\" -resize '1280x1280>' -quality 80 jpg:- 2>/dev/null | base64 -w0",
      "else",
      "  base64 -w0 \"$f\"",
      "fi",
      "rm -f \"$f\"",
    ].join("\n");
    const encoded = (await this.runText(["sh", "-c", script])).trim();
    if (encoded === "") return undefined;
    return `data:image/jpeg;base64,${encoded}`;
  }

  private async captureScreenDataUrl(mode: "full" | "region"): Promise<string | undefined> {
    const capture =
      mode === "region"
        ? 'g=$(slurp 2>/dev/null) || exit 0; [ -n "$g" ] || exit 0; grim -g "$g" "$f"'
        : 'grim "$f"';
    const script = [
      "f=$(mktemp --suffix=.png) || exit 0",
      `${capture} >/dev/null 2>&1 || { rm -f "$f"; exit 0; }`,
      "if command -v convert >/dev/null 2>&1; then",
      "  convert \"$f\" -resize '1280x1280>' -quality 80 jpg:- 2>/dev/null | base64 -w0",
      "else",
      "  base64 -w0 \"$f\"",
      "fi",
      "rm -f \"$f\"",
    ].join("\n");
    const encoded = (await this.runText(["sh", "-c", script])).trim();
    if (encoded === "") return undefined;
    return `data:image/jpeg;base64,${encoded}`;
  }

  private showProgressToast(
    title: string,
    detail: string,
  ): { done: (text?: string) => void; fail: (text?: string) => void } {
    const fill = h("span", { class: "toast-progress-fill" });
    const detailEl = h("span", { text: detail });
    const toast = h(
      "article",
      { class: "toast progress-toast", attrs: { role: "status", "aria-live": "polite" } },
      h("span", { class: "toast-icon" }, icon("monitor", 18)),
      h(
        "div",
        { class: "toast-text" },
        h("b", { text: title }),
        detailEl,
        h("div", { class: "toast-progress" }, fill),
      ),
      h(
        "button",
        {
          class: "toast-close",
          attrs: { type: "button", "aria-label": this.i18n.t("osk.close") },
          on: { click: () => toast.remove() },
        },
        icon("close", 12),
      ),
    );
    this.toastLayer.append(toast);
    const close = (delay: number): void => {
      window.setTimeout(() => {
        toast.classList.add("leaving");
        window.setTimeout(() => toast.remove(), 260);
      }, delay);
    };
    return {
      done: (text?: string) => {
        if (text !== undefined) detailEl.textContent = text;
        fill.style.width = "100%";
        toast.classList.add("progress-done");
        close(1200);
      },
      fail: (text?: string) => {
        if (text !== undefined) detailEl.textContent = text;
        toast.classList.add("urgency-2");
        close(2600);
      },
    };
  }

  private hermes(): HermesClient {
    if (this.hermesClient === null) {
      this.hermesClient = new HermesClient({ run: (argv) => this.runText(argv) });
    }
    return this.hermesClient;
  }

  private notes(): NotesClient {
    if (this.notesClient === null) {
      this.notesClient = new NotesClient({ run: (argv) => this.runText(argv) });
    }
    return this.notesClient;
  }

  private openNotesApp(mode: "notes" | "quick" = "notes"): void {
    this.withBackend(() => this.openNotesAppNow(mode));
  }

  private openNotesAppNow(mode: "notes" | "quick" = "notes"): void {
    if (mode === "quick") {
      this.openQuickNotes();
      return;
    }
    const key = "shell:notes";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new NotesApp({
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      client: this.notes(),
      close: () => this.wm.close(key),
      focusWindow: () => this.wm.focus(key),
      theme: this.theme === "light" ? "light" : "dark",
    });
    this.notesApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Заметки" : "Notes",
      width: 1180,
      height: 740,
      content: app.element(),
      onClose: () => {
        app.destroy();
        this.notesApp = null;
      },
    });
    void app.open(mode);
  }

  private openTorrentApp(path = ""): void {
    this.withBackend(() => this.openTorrentAppNow(path));
  }

  private openTorrentAppNow(path = ""): void {
    const key = "shell:torrent";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      if (path !== "") void this.torrentApp?.openSource(path);
      return;
    }
    const lang = this.settings.get().language;
    const app = new TorrentApp({
      lang,
      initialSource: path,
      run: (argv) => this.runText(argv),
      openFolder: (path) => {
        try {
          this.domicile.processes.launch(["xdg-open", path]);
        } catch (error) {
          console.error("infinity-domicile: could not open torrent folder", error);
        }
      },
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
    });
    this.torrentApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Торренты" : "Torrents",
      width: 1020,
      height: 720,
      content: app.element(),
      onClose: () => {
        app.close();
        this.torrentApp = null;
      },
    });
    app.open();
  }

  private openDecentralizationApp(): void {
    this.withBackend(() => this.openDecentralizationAppNow());
  }

  private openDecentralizationAppNow(): void {
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    const settings = this.settings.get();
    const override = (window as unknown as { __INFINITY_DECENTRALIZATION_URL__?: string })
      .__INFINITY_DECENTRALIZATION_URL__;
    const base = typeof override === "string" && override.trim() !== ""
      ? override
      : `${SHELL_API_BASE_URL}/decentralization/`;
    let url: URL;
    try {
      url = new URL(base, location.href);
    } catch {
      url = new URL(`${SHELL_API_BASE_URL}/decentralization/`);
    }
    const appearance = this.decentralizationTheme();
    url.searchParams.set("theme", appearance.theme);
    url.searchParams.set("accent", appearance.accent);
    url.searchParams.set("font", appearance.font);
    url.searchParams.set("lang", settings.language);

    // Open Social as a top-level web app. An iframe inside domicile://shell is
    // a cross-site context, so the SameSite=Strict session cookie is not sent
    // and every feed API call fails with 401, leaving the window empty.
    try {
      if (this.domicile.browser.openApp !== undefined) {
        this.domicile.browser.openApp(url.toString(), { id: "infinity-social", reuse: 1 });
      } else {
        this.domicile.browser.open(url.toString());
      }
    } catch (error) {
      this.showNotice(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * The accent advertised by a fixed design pack. Component-based layouts,
   * the manual Domicile/Blank packs, custom themes and wallpaper palettes all
   * keep their own accent and must not be replaced by a pack swatch.
   */
  private designPackAccent(settings: Settings): string | undefined {
    if (this.hasMixedDesign(settings)) return undefined;
    if (MANUAL_SHELL_DESIGNS.has(settings.shellDesign)) return undefined;
    return SHELL_DESIGNS_META.find((design) => design.id === settings.shellDesign)?.accent;
  }

  private forcedDesignAppearance(settings: Settings): "light" | "dark" | undefined {
    const hasComponentDesign = this.hasMixedDesign(settings);
    if (hasComponentDesign) return undefined;
    const resolved = designThemeMode(
      settings.shellDesign,
      settings.themeMode,
      settings.customTheme.background,
    );
    if (resolved !== undefined) return resolved;
    return SHELL_DESIGNS_META.find((design) => design.id === settings.shellDesign)?.appearance;
  }

  private decentralizationTheme(): { theme: "light" | "dark"; accent: string; font: string } {
    const settings = this.settings.get();
    const customBackground = settings.customTheme.background.replace("#", "");
    const customRgb = customBackground.length === 6
      ? [0, 2, 4].map((offset) => Number.parseInt(customBackground.slice(offset, offset + 2), 16))
      : [0, 1, 2].map((offset) => Number.parseInt(customBackground.charAt(offset).repeat(2), 16));
    const [red = 0, green = 0, blue = 0] = customRgb;
    const customLight = customRgb.every(Number.isFinite) &&
      (red * 0.299 + green * 0.587 + blue * 0.114) > 150;
    const forced = this.forcedDesignAppearance(settings);
    const customTheme = settings.themeMode === "custom" && forced === undefined;
    const light = forced !== undefined
      ? forced === "light"
      : settings.themeMode === "light" ||
        (settings.themeMode === "auto" && this.theme === "light") ||
        (settings.themeMode === "custom" && customLight);
    const wallpaper = this.autoWallpaperPaletteFor(settings, false);
    const designAccent = this.designPackAccent(settings);
    return {
      theme: light ? "light" : "dark",
      accent:
        wallpaper?.accent ??
        (customTheme ? settings.customTheme.accent : designAccent ?? settings.accent),
      font: settings.fontFamily,
    };
  }

  private openStoreApp(): void {
    this.withBackend(() => this.openStoreAppNow());
  }

  private openStoreAppNow(): void {
    const key = "shell:store";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new StoreApp({
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
      openWebApp: (id) => { void this.openWebApp(id); },
    });
    this.storeApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Магазин приложений" : "Application store",
      width: 1100,
      height: 760,
      content: app.element(),
      onClose: () => {
        app.close();
        this.storeApp = null;
      },
    });
    requestAnimationFrame(() => app.open());
  }

  private openSnapshotsApp(): void {
    this.withBackend(() => this.openSnapshotsAppNow());
  }

  private openSnapshotsAppNow(): void {
    const key = "shell:snapshots";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new SnapshotsApp({
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
    });
    this.snapshotsApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Снимки системы" : "System snapshots",
      width: 1040,
      height: 720,
      content: app.element(),
      onClose: () => {
        app.close();
        this.snapshotsApp = null;
      },
    });
    app.open();
  }

  private openVaultApp(): void {
    this.withBackend(() => this.openVaultAppNow());
  }

  private openVaultAppNow(): void {
    const key = "shell:vault";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new VaultApp({
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
    });
    this.vaultApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Пароли" : "Passwords",
      width: 980,
      height: 720,
      content: app.element(),
      onClose: () => {
        app.close();
        this.vaultApp = null;
      },
    });
    app.open();
  }

  private openSecurityApp(): void {
    this.withBackend(() => this.openSecurityAppNow());
  }

  private openSecurityAppNow(): void {
    const key = "shell:security";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new SecurityApp({
      lang,
      run: (argv) => this.runText(argv),
      write: (path, data) => this.domicile.files.write(path, data),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
    });
    this.securityApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Центр безопасности" : "Security centre",
      width: 1120,
      height: 780,
      content: app.element(),
      onClose: () => {
        app.close();
        this.securityApp = null;
      },
    });
    app.open();
  }

  private openOptimizerApp(): void {
    this.withBackend(() => this.openOptimizerAppNow());
  }

  private openOptimizerAppNow(): void {
    const key = "shell:optimizer";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new OptimizerApp({
      lang,
      run: (argv) => this.runText(argv),
      performance: this.performance,
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
    });
    this.optimizerApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Центр оптимизации" : "Optimization Center",
      width: 1180,
      height: 800,
      content: app.element(),
      onClose: () => {
        app.close();
        this.optimizerApp = null;
      },
    });
    app.open();
  }

  private openServiceApp(): void {
    this.withBackend(() => this.openServiceAppNow());
  }

  private openServiceAppNow(): void {
    const key = "shell:service";
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.wm.windows.has(key)) {
      this.wm.focus(key);
      return;
    }
    const lang = this.settings.get().language;
    const app = new ServiceApp({
      lang,
      run: (argv) => this.runText(argv),
      notify: (message) => this.showNotice(message),
      confirm: (options) => this.modal.confirm(options),
      close: () => this.wm.close(key),
      openTools: (tab) => this.openToolsApp(tab),
    });
    this.serviceApp = app;
    this.wm.openShellWindow({
      key,
      title: lang === "ru" ? "Сервисный центр" : "Service Center",
      width: 1180,
      height: 800,
      content: app.element(),
      onClose: () => {
        app.close();
        this.serviceApp = null;
      },
    });
    app.open();
  }

  private openMiniAgent(): void {
    if (!this.quickNotesPalette?.isPinned) this.quickNotesPalette?.close();
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.miniAgent === null) {
      const lang = this.settings.get().language;
      this.miniAgent = new MiniAgent({
        lang,
        host: this.overlayLayer,
        client: this.hermes(),
        notify: (message) => this.showNotice(message),
        openMain: () => this.openAiApp(),
        transcribe: async (audio, mime) => {
          const result = await this.notes().transcribe(audio, mime);
          return {
            ok: result.ok,
            text: result.ok ? result.value : undefined,
            error: result.ok ? undefined : result.error,
          };
        },
        captureScreen: (mode) => this.captureScreenDataUrl(mode),
      });
    }
    void this.miniAgent.toggle();
  }

  private openQuickNotes(): void {
    this.withBackend(() => this.openQuickNotesNow());
  }

  private openQuickNotesNow(): void {
    if (!this.miniAgent?.isPinned) this.miniAgent?.close();
    this.closePopover();
    if (this.launcherOpen) this.closeLauncher();
    if (this.quickNotesPalette === null) {
      const lang = this.settings.get().language;
      this.quickNotesPalette = new QuickNotesPalette({
        lang,
        host: this.overlayLayer,
        client: this.notes(),
        notify: (message) => this.showNotice(message),
        openNotes: () => this.openNotesApp(),
      });
    }
    void this.quickNotesPalette.toggle();
  }

  private updateActiveTitle(): void {
    const focused = this.wm.focusedKey === undefined ? undefined : this.wm.windows.get(this.wm.focusedKey);
    const title = focused?.title ?? "";
    if (title === this.lastFocusedTitle) return;
    this.lastFocusedTitle = title;
    for (const root of [this.panelLayer, this.extraPanelLayer]) {
      for (const el of root.querySelectorAll<HTMLElement>(".panel-active-title")) {
        el.textContent = title;
      }
    }
  }

  private updateWorkspaceUi(): void {
    for (const root of [this.panelLayer, this.extraPanelLayer]) {
      for (const button of root.querySelectorAll<HTMLElement>(".workspace")) {
        const number = Number(button.dataset.workspace ?? "0");
        button.classList.toggle("active", number === this.wm.activeWorkspace);
        button.setAttribute("aria-selected", String(number === this.wm.activeWorkspace));
      }
      for (const overview of root.querySelectorAll<HTMLElement>(".workspace-overview")) {
        overview.classList.toggle("active", this.workspaceOverviewOpen);
        const number = overview.querySelector<HTMLElement>(".workspace-overview-num");
        if (number !== null) number.textContent = String(this.wm.activeWorkspace);
      }
    }
  }

  private updateStatusUi(refreshNotch = true): void {
    const setText = (element: HTMLElement | null, text: string): void => {
      if (element !== null && element.textContent !== text) element.textContent = text;
    };
    const setClass = (element: Element, name: string, on: boolean): void => {
      if (element.classList.contains(name) !== on) element.classList.toggle(name, on);
    };
    const setData = (element: HTMLElement, key: string, value: string): void => {
      if (element.dataset[key] !== value) element.dataset[key] = value;
    };
    for (const root of [this.panelLayer, this.extraPanelLayer]) {
      for (const network of root.querySelectorAll<HTMLElement>('[data-status="network"]')) {
        const online = this.status.network !== "";
        setClass(network, "on", online);
        setClass(network, "off", !online);
        setData(network, "online", String(online));
        const label = network.querySelector<HTMLElement>(".panel-status-text");
        setText(label, online ? this.status.network : this.i18n.t("status.offline"));
        const networkKind = online ? (this.status.wifi ? "wifi" : "ethernet") : "wifiOff";
        if (network.dataset.kind !== networkKind) {
          network.dataset.kind = networkKind;
          const old = network.querySelector(".ico");
          if (old !== null) old.replaceWith(icon(networkKind, 17));
        }
      }

      for (const volume of root.querySelectorAll<HTMLElement>('[data-status="volume"]')) {
        const muted = this.status.muted;
        setClass(volume, "off", muted);
        setClass(volume, "on", !muted);
        const label = volume.querySelector<HTMLElement>(".panel-status-text");
        setText(label, muted ? this.i18n.t("status.muted") : `${this.status.volume}%`);
        const volumeKind = muted ? "volumeMuted" : "volume";
        if (volume.dataset.kind !== volumeKind) {
          volume.dataset.kind = volumeKind;
          const old = volume.querySelector(".ico");
          if (old !== null) old.replaceWith(icon(volumeKind, 17));
        }
      }

      for (const battery of root.querySelectorAll<HTMLElement>('[data-status="battery"]')) {
        if (this.status.battery === undefined) continue;
        setClass(battery, "charging", this.status.charging);
        const label = battery.querySelector<HTMLElement>(".panel-status-text");
        setText(label, `${this.status.battery}%`);
        const gauge = battery.querySelector<HTMLElement>(".battery-gauge");
        if (gauge !== null) {
          setClass(gauge, "charging", this.status.charging);
          setClass(gauge, "low", this.status.battery <= 15);
          const segments = [...gauge.querySelectorAll<HTMLElement>("i")];
          const filled = Math.max(
            0,
            Math.min(segments.length, Math.ceil(this.status.battery / (100 / segments.length))),
          );
          segments.forEach((segment, index) => setClass(segment, "on", index < filled));
        }
        setData(battery, "kind", this.status.charging ? "charging" : "battery");
      }
    }
    // Keep the open network popover header live without rebuilding its list
    // (a rebuild used to trigger another Wi-Fi scan).
    const networkState =
      (this.popover === "network"
        ? this.popoverLayer.querySelector<HTMLElement>(".network-state")
        : null) ?? this.panelLayer.querySelector<HTMLElement>(".network-state");
    if (networkState !== null) {
      const online = this.status.network !== "";
      const titleNode = networkState.querySelector<HTMLElement>("b");
      setText(
        titleNode,
        !online
          ? this.i18n.t("status.offline")
          : this.status.wifi
            ? this.i18n.t("status.wifi", { name: this.status.network })
            : `${this.i18n.t("status.ethernet")}: ${this.status.network}`,
      );
      const iconSlot = networkState.querySelector<HTMLElement>(".network-icon");
      const iconKind = !online ? "wifiOff" : this.status.wifi ? "wifi" : "ethernet";
      if (iconSlot !== null && iconSlot.dataset.kind !== iconKind) {
        iconSlot.dataset.kind = iconKind;
        iconSlot.replaceChildren(icon(iconKind, 28));
      }
    }
    this.updateBellUi();
    if (refreshNotch) this.refreshNotchBody();
  }

  private updateBellUi(): void {
    const count = this.domicile.notifications.list?.length ?? 0;
    const text = count > 99 ? "99+" : String(count);
    for (const root of [this.panelLayer, this.extraPanelLayer]) {
      for (const bell of root.querySelectorAll<HTMLElement>('[data-status="notifications"]')) {
        const badge = bell.querySelector<HTMLElement>(".badge");
        if (count === 0) {
          badge?.remove();
          continue;
        }
        if (badge === null) {
          bell.append(
            h("span", {
              class: "badge",
              text,
            }),
          );
        } else if (badge.textContent !== text) {
          badge.textContent = text;
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Keyboard                                                            */
  /* ------------------------------------------------------------------ */

  private shortcutSignatureFor(): string {
    const settings = this.settings.get();
    const appShortcuts = Object.entries(settings.appRules)
      .filter(([, rule]) => typeof rule.shortcut === "string" && rule.shortcut.trim() !== "")
      .map(([key, rule]) => `${key}=${rule.shortcut}`)
      .sort()
      .join(";");
    return `${JSON.stringify(settings.shortcuts)}|${appShortcuts}`;
  }

  private bindKeys(): void {
    this.unbindKeys();
    this.failedChords.clear();
    const shortcuts = this.settings.get().shortcuts;
    const chords = new Set<string>();
    // Shell shortcuts stay active while a fullscreen app/VM inhibits keys;
    // per-app launch shortcuts respect the inhibitor.
    const critical = new Set<string>();
    for (const raw of Object.values(shortcuts)) {
      const chord = normalizeChord(raw.trim());
      // Alt+Shift has no keysym of its own; the two Shift keys are grabbed
      // below and handled as the layout action.
      if (chord !== "" && chord.toLowerCase() !== "alt+shift") {
        chords.add(chord);
        critical.add(chord);
      }
    }
    for (const rule of Object.values(this.settings.get().appRules)) {
      const raw = typeof rule.shortcut === "string" ? rule.shortcut.trim() : "";
      if (raw === "") continue;
      const chord = normalizeChord(raw);
      if (chord !== "" && chord.toLowerCase() !== "alt+shift") chords.add(chord);
    }
    // The physical Alt+Shift gesture and the legacy Meta+Shift+L alias only
    // exist while the layout action still uses its default chord.  Once the
    // user rebinds "layout", the old chords must stop swallowing keys.
    const layoutChord = normalizeChord(shortcuts.layout ?? "").toLowerCase();
    if (layoutChord === "alt+shift") {
      for (const chord of [
        // Physical Alt+Shift, the gesture users expect from XKB layouts. The
        // Shift modifier is part of the chord because the key event reports it.
        "Alt+Shift+Shift_L",
        "Alt+Shift+Shift_R",
        // The settings UI documents Meta+Shift+L as a compatibility alias.
        // Under the Russian keymap the same physical key is Cyrillic_de.
        "Meta+Shift+L",
      ]) {
        const normalized = normalizeChord(chord);
        chords.add(normalized);
        critical.add(normalized);
      }
    }
    // XKB reports the keysym of the active layout.  Grabbing both the Latin
    // and Cyrillic spelling at once makes one of them swallow the physical
    // key without the other ever firing, so pick the set that belongs to the
    // layout we are in.  With no keymap information keep both as a fallback.
    const russian = this.activeKeymapIsRussian();
    for (const chord of [...chords]) {
      const alias = cyrillicChordAlias(chord);
      if (alias === null) continue;
      const isCritical = critical.has(chord);
      if (russian === true) {
        chords.delete(chord);
        critical.delete(chord);
      }
      if (russian !== false) {
        const normalized = normalizeChord(alias);
        chords.add(normalized);
        if (isCritical) critical.add(normalized);
      }
    }
    // New Domicile engines run browser-extension shortcuts themselves. Keep
    // every shell/app chord for our own keyboard grab instead of letting an
    // extension swallow it; older engines simply have no reserveKeys method.
    const extensionApi = (
      this.domicile as unknown as {
        extensions?: { reserveKeys?: (keys: readonly string[]) => void };
      }
    ).extensions;
    if (typeof extensionApi?.reserveKeys === "function") {
      try {
        extensionApi.reserveKeys([...chords]);
      } catch {
        // An older engine may reject unknown chords; our own grab still works.
      }
    }
    const keyboard = this.domicile.keyboard;
    if (keyboard === undefined || typeof keyboard.grab !== "function") {
      // Older host without a keyboard API: the capture-phase DOM fallback
      // still handles every shortcut.
      this.shortcutSignature = this.shortcutSignatureFor();
      return;
    }
    for (const chord of chords) {
      this.grabChord(keyboard, chord, critical.has(chord));
    }
    if (this.failedChords.size > 0) this.scheduleGrabRetry();
    else this.shortcutRetryCount = 0;
    this.shortcutSignature = this.shortcutSignatureFor();
  }

  private grabChord(
    keyboard: NonNullable<DomicileLike["keyboard"]>,
    chord: string,
    critical: boolean,
  ): void {
    const options = critical ? { whileInhibited: true, longestTap: 300 } : undefined;
    const fail = (): void => {
      const index = this.boundChords.indexOf(chord);
      if (index >= 0) this.boundChords.splice(index, 1);
      this.failedChords.add(chord);
      this.failedChords.add(canonicalChord(chord));
      this.scheduleGrabRetry();
    };
    const track = (result: void | boolean | Promise<unknown>): void => {
      if (result === false) {
        fail();
        return;
      }
      this.boundChords.push(chord);
      if (result !== null && typeof result === "object" && "then" in result) {
        void Promise.resolve(result)
          .then((value) => {
            if (value === false) fail();
          })
          .catch(fail);
      }
    };
    const plain = (): void => {
      try {
        track(keyboard.grab(chord));
      } catch {
        fail();
      }
    };
    if (options === undefined) {
      plain();
      return;
    }
    try {
      track(keyboard.grab(chord, options));
    } catch {
      // A host that predates `whileInhibited` rejects the options object;
      // retry the plain grab before falling back to the DOM handler.
      plain();
    }
  }

  private scheduleGrabRetry(): void {
    if (this.shortcutRetryTimer !== undefined || this.shortcutRetryCount >= 3) return;
    this.shortcutRetryCount += 1;
    this.shortcutRetryTimer = window.setTimeout(() => {
      this.shortcutRetryTimer = undefined;
      this.bindKeys();
    }, 2500);
  }

  private activeKeymapIsRussian(): boolean | null {
    const maps = this.keymaps;
    if (maps === undefined) return null;
    const active = String(maps.active ?? "").toLowerCase();
    if (active === "ru" || active.startsWith("ru") || active.includes("russian")) return true;
    const entry = maps.keymaps.find((item) => item.name === maps.active);
    const text = `${active} ${entry?.description ?? ""}`.toLowerCase();
    return /(^|[^a-z])ru([^a-z]|$)|russian|рус/.test(text);
  }

  private unbindKeys(): void {
    for (const chord of this.boundChords) {
      try {
        this.domicile.keyboard.ungrab(chord);
      } catch {
        // Already gone with the page.
      }
    }
    this.boundChords = [];
  }

  /** Open the overview, or move its selection while it is already open. */
  private cycleOverview(direction: 1 | -1 = 1, viaChord = false): void {
    this.shortcutSheet.close();
    this.closeWorkspaceOverview();
    if (this.wm.overview) this.wm.cycleOverview(direction);
    else this.wm.setOverview(true);
    if (viaChord) this.overviewChordOpened = true;
    this.updateWorkspaceUi();
  }

  private isKnownChord(chord: string): boolean {
    const canonical = canonicalChord(normalizeChord(chord)).toLowerCase();
    const matches = (candidate: string): boolean =>
      canonicalChord(normalizeChord(candidate)).toLowerCase() === canonical;
    return this.boundChords.some(matches) || [...this.failedChords].some(matches);
  }

  private appRuleForChord(chord: string): [string, AppRule] | undefined {
    const normalized = canonicalChord(normalizeChord(chord)).toLowerCase();
    for (const [key, rule] of Object.entries(this.settings.get().appRules)) {
      if (typeof rule.shortcut !== "string" || rule.shortcut.trim() === "") continue;
      if (canonicalChord(normalizeChord(rule.shortcut)).toLowerCase() === normalized) {
        return [key, rule];
      }
    }
    return undefined;
  }

  private handleChord(chord: string): void {
    // The lock screen owns the keyboard while the desk is locked. Otherwise a
    // global shortcut could raise the launcher or settings over the lock UI.
    if (this.domicile.session.locked === true) return;
    // The constructor is a modal editor. Engine-delivered shortcuts bypass the
    // DOM fallback, so block them here as well; otherwise Meta+Space can focus
    // the launcher behind it and Meta+W can close a hidden window.
    if (document.body.classList.contains("constructor-active")) return;
    const normalized = canonicalChord(normalizeChord(chord)).toLowerCase();
    // The engine chord and the DOM physical-code fallback can both deliver the
    // same key in the same frame.  Keep the action idempotent.
    const now = Date.now();
    if (normalized === this.lastChord && now - this.lastChordAt < 120) return;
    this.lastChord = normalized;
    this.lastChordAt = now;
    const shortcuts = this.settings.get().shortcuts;
    const action = Object.entries(shortcuts).find(
      ([, value]) => canonicalChord(normalizeChord(value)).toLowerCase() === normalized,
    )?.[0];
    // The compositor reports the Shift key itself for a modifier-only chord.
    // Treat either Shift as the user's layout toggle while "layout" still uses
    // its default Alt+Shift value; a custom layout chord is matched below.
    const layoutChord = normalizeChord(shortcuts.layout ?? "").toLowerCase();
    if (layoutChord === "alt+shift" && isLayoutShortcut(normalized)) {
      void this.cycleLayout();
      return;
    }
    if (action === "overviewPrev") {
      this.cycleOverview(-1, true);
      return;
    }
    // While the overview is open the focus chords move its highlight instead
    // of handing focus to the window behind it.
    if (this.wm.overview) {
      if (action === "focusPrev" || action === "focusUp") {
        this.cycleOverview(-1, true);
        return;
      }
      if (action === "focusNext" || action === "focusDown") {
        this.cycleOverview(1, true);
        return;
      }
    }
    switch (action) {
      case "launcher":
      case "launcherAlt":
        this.openLauncher();
        return;
      case "overview":
        this.cycleOverview(1, true);
        return;
      case "lock":
        this.shortcutSheet.close();
        this.domicile.session.lock();
        return;
      case "layout":
        void this.cycleLayout();
        return;
      case "theme":
        this.toggleTheme();
        return;
      case "wallpaper":
        this.wallpaperQuick.toggle();
        return;
      case "notifications":
        this.togglePopover("notifications");
        return;
      case "settings":
        this.openCustomization();
        return;
      case "shortcuts":
        this.shortcutSheet.toggle();
        return;
      case "miniAgent":
        this.openMiniAgent();
        return;
      case "quickNotes":
        this.openQuickNotes();
        return;
      case "notes":
        this.openNotesApp();
        return;
      case "readSelection":
        if (!this.settings.get().speechGlobal) {
          this.showNotice(
            this.settings.get().language === "ru"
              ? "Глобальные TTS/STT выключены в настройках"
              : "Global TTS/STT is disabled in settings",
          );
          return;
        }
        void this.speech.speakSelection();
        return;
      case "dictate":
        if (!this.settings.get().speechGlobal) {
          this.showNotice(
            this.settings.get().language === "ru"
              ? "Глобальные TTS/STT выключены в настройках"
              : "Global TTS/STT is disabled in settings",
          );
          return;
        }
        this.dictation.toggle();
        return;
      case "tiling": {
        const tiling = !this.settings.get().tilingMode;
        this.settings.set({ tilingMode: tiling });
        this.showNotice(
          `${this.i18n.t("custom.tilingMode")}: ${this.i18n.t(tiling ? "common.on" : "common.off")}`,
        );
        return;
      }
      case "floating":
        if (this.wm.focusedKey !== undefined) {
          this.wm.toggleFloating(this.wm.focusedKey);
        }
        return;
      case "terminal":
        try {
          this.domicile.processes.launch(["foot"]);
        } catch (error) {
          console.error("infinity-domicile: terminal failed", error);
        }
        return;
      case "keyboard":
        this.toggleOnScreenKeyboard();
        return;
      case "screenshot":
        void this.takeScreenshot(false);
        return;
      case "screenshotRegion":
        void this.takeScreenshot(true);
        return;
      case "record":
        void this.toggleRecording();
        return;
      case "escape": {
        const focused =
          this.wm.focusedKey === undefined ? undefined : this.wm.windows.get(this.wm.focusedKey);
        if (focused?.fullscreen === true) {
          this.wm.toggleFullscreen(focused.key);
          return;
        }
        if (this.launcherOpen) this.closeLauncher();
        else if (this.popover !== "none") this.closePopover();
        else if (this.wm.overview) this.wm.setOverview(false);
        return;
      }
      case "fullscreenAlias":
        if (this.wm.focusedKey !== undefined) this.wm.toggleFullscreen(this.wm.focusedKey);
        return;
      case "tilingScrollPrev":
      case "tilingScrollNext": {
        const step = Math.round(this.wm.workArea().width * 0.5);
        this.wm.scrollTiling(action === "tilingScrollPrev" ? -step : step);
        return;
      }
      case "tilingResizePrev":
      case "tilingResizeNext":
        this.wm.resizeTiling(action === "tilingResizePrev" ? -0.02 : 0.02);
        return;
      case "workspacePrev":
        this.wm.cycleWorkspace(-1);
        this.updateWorkspaceUi();
        return;
      case "workspaceNext":
        this.wm.cycleWorkspace(1);
        this.updateWorkspaceUi();
        return;
      default:
        break;
    }
    // Workspace digits must work even when nothing has keyboard focus.  After
    // Meta+2 the target desk may be empty, so gating this on focusedKey made
    // Meta+1 appear dead while Meta+2 worked.
    const workspace = /^workspace(\d)$/.exec(action ?? "");
    if (workspace !== null) {
      const number = Number(workspace[1]);
      this.wm.switchWorkspace(number);
      this.updateWorkspaceUi();
      this.showOsd("workspace", number * 10, this.i18n.t("osd.workspace", { n: number }));
      return;
    }
    const noFocusedShortcut =
      this.wm.focusedKey === undefined ? this.appRuleForChord(normalized) : undefined;
    if (noFocusedShortcut !== undefined) {
      this.launchRuleApp(...noFocusedShortcut);
      return;
    }
    if (this.wm.focusedKey === undefined) return;
    if (this.launcherOpen || this.constructorLauncherOpenAny() || this.wm.overview || this.workspaceOverviewOpen) {
      // Overlays own the keyboard; do not close or move a window behind them.
      return;
    }
    const focused = this.wm.focusedKey;
    if (action === "close") {
      this.wm.close(focused);
    } else if (action === "maximize") {
      this.wm.toggleMaximize(focused);
    } else if (action === "fullscreen") {
      this.wm.toggleFullscreen(focused);
    } else if (action === "minimize") {
      this.wm.minimize(focused);
    } else if (action === "focusPrev" || action === "focusUp") {
      this.wm.focusNext(-1);
    } else if (action === "focusNext" || action === "focusDown") {
      this.wm.focusNext(1);
    } else {
      const move = /^moveWorkspace(\d)$/.exec(action ?? "");
      if (move !== null) {
        const number = Number(move[1]);
        this.wm.moveToWorkspace(focused, number);
        this.showOsd("workspace", number * 10, this.i18n.t("ws.workspace", { n: number }));
        return;
      }
      const appShortcut = this.appRuleForChord(normalized);
      if (appShortcut !== undefined) this.launchRuleApp(...appShortcut);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Launcher                                                            */
  /* ------------------------------------------------------------------ */

  private openLauncher(display?: DisplayLike): void {
    if (this.customization.isOpen || this.systemSettings.isOpen) return;
    const runtime = this.constructorLayoutMountFor(display)?.runtime ?? null;
    if (runtime !== null && runtime.openLauncher()) return;
    if (this.launcherOpen) {
      this.closeLauncher();
      return;
    }
    this.shortcutSheet.close();
    this.closePopover();
    this.closeContextMenus();
    this.closeNotch();
    this.closeWorkspaceOverview();
    this.wm.setOverview(false);
    this.launcherOpen = true;
    this.launcherReturnKey = this.wm.focusedKey;
    this.catalog.ensureIcons();
    this.companionDesktop.emit("launcher:open", {});
    this.launcherQuery = "";
    this.launcherIndex = 0;
    this.launcherClassicSide = null;
    this.launcherFolderPopup = null;
    const layout = this.settings.get().launcherLayout;
    this.launcherLayoutOpen = layout;
    this.desktop.classList.add("launcher-open");
    try {
      this.domicile.windows.focusShell();
    } catch {
      // No seat yet.
    }
    this.launcherEl?.remove();
    const input = h("input", {
      class: "launcher-input",
      attrs: {
        type: "text",
        placeholder: this.i18n.t("launcher.search"),
        autocomplete: "off",
        spellcheck: "false",
        "aria-label": this.i18n.t("launcher.search"),
      },
    }) as HTMLInputElement;
    this.launcherInput = input;
    const results = h("div", { class: "launcher-results" });
    this.launcherResults = results;
    const search = h(
      "div",
      { class: "launcher-search" },
      icon("search", 22),
      input,
      h(
        "button",
        {
          class: "launcher-close launcher-refresh",
          attrs: {
            "aria-label": this.i18n.t("launcher.refreshApps"),
            title: this.i18n.t("launcher.refreshApps"),
          },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
          on: {
            click: () => {
              void this.catalog.load().then(() => this.renderLauncherPreservingScroll());
            },
          },
        },
      ),
      h(
        "button",
        {
          class: "launcher-close",
          attrs: { "aria-label": this.i18n.t("common.close") },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
          on: { click: () => this.closeLauncher() },
        },
      ),
    );
    const footer = h("div", { class: "launcher-footer", text: this.i18n.t("launcher.hint") });
    let windowEl: HTMLElement;
    if (layout === "classic" || layout === "sidebar") {
      const side = h("aside", { class: "launcher-classic-side" });
      this.launcherClassicSide = side;
      windowEl = h(
        "div",
        {
          class:
            layout === "sidebar"
              ? "launcher-window launcher-window-sidebar"
              : "launcher-window launcher-window-classic",
        },
        side,
        h("main", { class: "launcher-classic-main" }, search, results, footer),
      );
    } else {
      windowEl = h(
        "div",
        {
          class:
            layout === "grid"
              ? "launcher-window launcher-window-grid"
              : layout === "spotlight"
                ? "launcher-window launcher-window-spotlight"
                : "launcher-window",
        },
        search,
        results,
        footer,
      );
    }
    const overlay = h(
      "div",
      {
        class: `launcher layout-${layout}`,
        attrs: {
          role: "dialog",
          "aria-modal": "true",
          "aria-label": this.i18n.t("panel.apps"),
        },
        on: {
          pointerdown: (event) => {
            if (event.target === overlay) this.closeLauncher();
          },
        },
      },
      windowEl,
    );
    overlay.addEventListener("keydown", (event) => this.trapLauncherFocus(overlay, event));
    const launchDisplay = display ?? this.wm.activeDisplay() ?? this.wm.primaryDisplay();
    if (launchDisplay !== undefined) {
      overlay.style.setProperty("inset", "auto", "important");
      overlay.style.setProperty("left", `${launchDisplay.x}px`, "important");
      overlay.style.setProperty("top", `${launchDisplay.y}px`, "important");
      overlay.style.setProperty("width", `${launchDisplay.width}px`, "important");
      overlay.style.setProperty("height", `${launchDisplay.height}px`, "important");
    }
    this.launcherEl = overlay;
    this.launcherReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.setLauncherBackgroundInert(true);
    this.launcherLayer.append(overlay);
    this.applyShaderSurfaces();
    input.addEventListener("input", () => {
      this.launcherQuery = input.value;
      this.launcherIndex = 0;
      this.renderLauncher();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        this.moveLauncher(1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        this.moveLauncher(-1);
      } else if (event.key === "Enter") {
        event.preventDefault();
        this.activateLauncher();
      }
    });
    this.renderLauncher();
    void this.catalog.load().then(() => this.renderLauncher());
    requestAnimationFrame(() => input.focus());
  }

  /** Keep Tab and Shift+Tab inside the launcher dialog. */
  private trapLauncherFocus(overlay: HTMLElement, event: KeyboardEvent): void {
    if (event.key !== "Tab") return;
    const focusable = [
      ...overlay.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((element) => element.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0] as HTMLElement;
    const last = focusable[focusable.length - 1] as HTMLElement;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private setLauncherBackgroundInert(active: boolean): void {
    for (const selector of [
      ".panel-layer",
      ".panel-extra-layer",
      ".dock-layer",
      ".dock-extra-layer",
      ".wm-host",
      ".desktop-icons-layer",
      ".widget-layer",
    ]) {
      const element = this.desktop.querySelector<HTMLElement>(selector);
      if (element !== null) element.inert = active;
    }
  }

  private closeLauncher(): void {
    if (this.closeConstructorLauncher()) return;
    this.launcherOpen = false;
    this.setLauncherBackgroundInert(false);
    this.desktop.classList.remove("launcher-open");
    this.launcherEl?.remove();
    this.launcherEl = null;
    this.launcherInput = null;
    this.launcherResults = null;
    this.launcherClassicSide = null;
    this.launcherFolderPopup = null;
    const returnKey = this.launcherReturnKey;
    this.launcherReturnKey = undefined;
    if (returnKey !== undefined && this.wm.windows.has(returnKey)) {
      this.wm.focus(returnKey);
    } else {
      this.launcherReturnFocus?.focus();
    }
    this.launcherReturnFocus = null;
  }

  /**
   * Background catalog and icon updates must not jump the launcher back to the
   * top while the user is scrolling. User actions (opening, typing) still use
   * the normal render and start at the top.
   */
  private renderLauncherPreservingScroll(): void {
    const results = this.launcherResults;
    if (results === null) {
      this.renderLauncher();
      return;
    }
    const scrollTop = results.scrollTop;
    const classicScrollTop = this.launcherClassicSide?.scrollTop ?? 0;
    this.renderLauncher();
    results.scrollTop = scrollTop;
    if (this.launcherClassicSide !== null) {
      this.launcherClassicSide.scrollTop = classicScrollTop;
    }
  }

  private renderLauncher(): void {
    const results = this.launcherResults;
    if (results === null || !this.launcherOpen) return;
    const settings = this.settings.get();
    const raw = this.launcherQuery.trim();
    const query = raw.toLowerCase();
    const all = this.catalog.list().filter((app) => this.ruleForApp(app)?.hidden !== true);
    this.launcherItems = [];
    const sections: HTMLElement[] = [];
    if (query === "") {
      const pinned = settings.launcherShowPinned ? this.pinnedAppsWithRules() : [];
      if (pinned.length > 0) {
        sections.push(
          this.launcherSection(
            this.i18n.t("launcher.pinned"),
            pinned.map((app) => ({ kind: "app" as const, app })),
          ),
        );
      }
      const pinnedKeys = new Set(pinned.map((app) => app.key.toLowerCase()));
      if (settings.launcherShowRecent) {
        const recent = this.recentApps(all).filter(
          (app) => !pinnedKeys.has(app.key.toLowerCase()),
        );
        if (recent.length > 0) {
          sections.push(
            this.launcherSection(
              this.i18n.t("launcher.recent"),
              recent.map((app) => ({ kind: "app" as const, app })),
            ),
          );
        }
      }
      const others = all.filter(
        (app) =>
          !pinnedKeys.has(app.key.toLowerCase()) &&
          (settings.launcherShowSystemApps || !isSearchOnlyApp(app.id)),
      );
      sections.push(
        this.launcherSection(
          this.i18n.t("launcher.all"),
          others.slice(0, 400).map((app) => ({ kind: "app" as const, app })),
          this.i18n.t("launcher.appCount", { count: others.length }),
        ),
      );
      sections.push(
        this.launcherSection(this.i18n.t("launcher.commands"), this.launcherActionItems("")),
      );
    } else {
      const expression = raw.startsWith("=") ? raw.slice(1).trim() : raw;
      const calculated = calculate(expression);
      if (calculated !== undefined) {
        const item: LauncherItem = { kind: "calc", expression, result: calculated };
        sections.push(this.launcherSection(this.i18n.t("launcher.calculator"), [item]));
      }
      if (isUrl(query)) {
        const url = asUrl(query);
        const item: LauncherItem = { kind: "url", url };
        sections.push(this.launcherSection(this.i18n.t("launcher.webApp"), [item]));
      }
      const actions = this.launcherActionItems(query);
      if (actions.length > 0) {
        sections.push(this.launcherSection(this.i18n.t("launcher.commands"), actions));
      }
      const windows = [...this.wm.windows.values()]
        .filter(
          (window) =>
            window.kind !== "popup" &&
            (query === "" || window.title.toLowerCase().includes(query) ||
              window.desktopId.toLowerCase().includes(query)),
        )
        .slice(0, 8)
        .map((window) => ({ kind: "window" as const, window }));
      if (windows.length > 0) {
        sections.push(this.launcherSection(this.i18n.t("launcher.windows"), windows));
      }
      const found = all
        .filter((app) => {
          const haystack = `${app.name} ${app.comment} ${app.words} ${app.key}`.toLowerCase();
          return query.split(/\s+/).every((word) => haystack.includes(word));
        })
        .slice(0, 80)
        .map((app) => ({ kind: "app" as const, app }));
      if (found.length > 0) {
        sections.push(this.launcherSection(this.i18n.t("launcher.all"), found));
      }
      const web: LauncherItem = { kind: "web", query: raw.replace(/^\?/, "") };
      sections.push(
        this.launcherSection(
          this.i18n.t("launcher.webSearch"),
          [web],
          `duckduckgo.com`,
        ),
      );
      if (sections.length === 0) {
        sections.push(h("p", { class: "custom-empty", text: this.i18n.t("launcher.noResults") }));
      }
    }
    replace(results, ...sections);
    this.paintLauncherSelection();
    this.renderClassicSide();
  }

  private launcherActionItems(query: string): LauncherItem[] {
    const actions: LauncherItem[] = [
      {
        kind: "action",
        id: "notes",
        label: this.i18n.t("control.notes"),
        hint: this.settings.get().shortcuts.notes ?? "Meta+Shift+O",
        icon: "file",
        action: () => this.openNotesApp(),
      },
      {
        kind: "action",
        id: "miniAgent",
        label: this.i18n.t("control.miniAgent"),
        hint: this.settings.get().shortcuts.miniAgent ?? "Meta+Shift+A",
        icon: "infinity",
        action: () => this.openMiniAgent(),
      },
      {
        kind: "action",
        id: "quickNotes",
        label: this.i18n.t("control.quickNote"),
        hint: this.settings.get().shortcuts.quickNotes ?? "Meta+Shift+N",
        icon: "clipboard",
        action: () => this.openQuickNotes(),
      },
      {
        kind: "action",
        id: "customize",
        label: this.i18n.t("panel.settings"),
        hint: this.i18n.t("custom.title"),
        icon: "settings",
        action: () => this.openCustomization(),
      },
      {
        kind: "action",
        id: "system",
        label: this.i18n.t("control.system"),
        hint: this.i18n.t("system.subtitle"),
        icon: "monitor",
        action: () => this.openSystemSettings(),
      },
      {
        kind: "action",
        id: "tiling",
        label: `${this.i18n.t("custom.tilingMode")}: ${this.i18n.t(this.settings.get().tilingMode ? "common.on" : "common.off")}`,
        hint: this.settings.get().shortcuts.tiling ?? "Meta+T",
        icon: "grid",
        action: () => this.settings.set({ tilingMode: !this.settings.get().tilingMode }),
      },
      {
        kind: "action",
        id: "theme",
        label: `${this.i18n.t("control.theme")}: ${this.i18n.t(this.theme === "dark" ? "control.dark" : "control.light")}`,
        hint: this.settings.get().shortcuts.theme ?? "Meta+Shift+T",
        icon: this.theme === "dark" ? "moon" : "sun",
        action: () => this.toggleTheme(),
      },
      {
        kind: "action",
        id: "lock",
        label: this.i18n.t("control.lock"),
        hint: this.settings.get().shortcuts.lock ?? "Meta+L",
        icon: "lock",
        action: () => this.domicile.session.lock(),
      },
      {
        kind: "action",
        id: "notification",
        label: this.i18n.t("notif.title"),
        hint: this.settings.get().shortcuts.notifications ?? "Meta+N",
        icon: "bell",
        action: () => this.togglePopover("notifications"),
      },
      {
        kind: "action",
        id: "terminal",
        label: this.i18n.t("launcher.terminal"),
        hint: "foot",
        icon: "terminal",
        action: () => {
          try {
            this.domicile.processes.launch(["foot"]);
          } catch (error) {
            console.error("infinity-domicile: terminal failed", error);
          }
        },
      },
      {
        kind: "action",
        id: "keyboard",
        label: this.i18n.t("osk.title"),
        hint: this.settings.get().shortcuts.keyboard ?? "Meta+Shift+K",
        icon: "keyboard",
        action: () => this.toggleOnScreenKeyboard(),
      },
      {
        kind: "action",
        id: "screenshot",
        label: this.i18n.t("custom.shortcut.screenshot"),
        hint: this.settings.get().shortcuts.screenshot ?? "Print",
        icon: "monitor",
        action: () => void this.takeScreenshot(false),
      },
      {
        kind: "action",
        id: "screenshotRegion",
        label: this.i18n.t("custom.shortcut.screenshotRegion"),
        hint: this.settings.get().shortcuts.screenshotRegion ?? "Shift+Print",
        icon: "monitor",
        action: () => void this.takeScreenshot(true),
      },
      {
        kind: "action",
        id: "record",
        label: this.i18n.t("custom.shortcut.record"),
        hint: this.settings.get().shortcuts.record ?? "Meta+Shift+R",
        icon: "monitor",
        action: () => void this.toggleRecording(),
      },
      {
        kind: "action",
        id: "power",
        label: this.i18n.t("power.title"),
        hint: this.i18n.t("power.subtitle"),
        icon: "power",
        action: () => this.togglePopover("power"),
      },
    ];
    const wanted = query.startsWith(">") ? query.slice(1).trim() : query;
    if (wanted === "" || query === "") return actions;
    return actions.filter((action) =>
      action.kind === "action"
        ? `${action.label} ${action.hint} ${action.id}`.toLowerCase().includes(wanted)
        : false,
    );
  }

  private launcherSection(title: string, items: LauncherItem[], note?: string): HTMLElement {
    const section = h("section", { class: "launcher-section" });
    section.append(
      h(
        "header",
        { class: "launcher-section-head" },
        h("h2", { text: title }),
        note === undefined ? null : h("span", { class: "launcher-note", text: note }),
      ),
    );
    const grid = h("div", { class: "launcher-grid" });
    for (const item of items) {
      const index = this.launcherItems.push(item) - 1;
      grid.append(this.launcherTile(item, index));
    }
    section.append(grid);
    return section;
  }

  private launcherTile(item: LauncherItem, index: number): HTMLElement {
    const base = (children: (HTMLElement | null)[], title: string): HTMLElement =>
      h(
        "button",
        {
          class: "launcher-tile",
          dataset: { index: String(index) },
          attrs: { title },
          on: { click: () => this.activateLauncher(index) },
        },
        ...children,
      );
    if (item.kind === "url") {
      return h(
        "button",
        {
          class: "launcher-tile launcher-url",
          dataset: { index: String(index) },
          on: { click: () => this.activateLauncher(index) },
        },
        h("span", { class: "launcher-url-icon" }, icon("globe", 26)),
        h(
          "span",
          { class: "launcher-app-text" },
          h("b", { text: this.i18n.t("launcher.openUrl") }),
          h("small", { text: item.url }),
        ),
      );
    }
    if (item.kind === "action") {
      return base(
        [
          h("span", { class: "launcher-url-icon" }, icon(item.icon, 24)),
          h(
            "span",
            { class: "launcher-app-text" },
            h("b", { text: item.label }),
            h("small", { text: item.hint }),
          ),
        ],
        item.label,
      );
    }
    if (item.kind === "window") {
      const app = this.catalog.findForManagedWindow(item.window);
      return base(
        [
          app !== undefined
            ? this.appIcon(app, this.settings.get().launcherIconSize)
            : h("span", { class: "launcher-url-icon" }, icon("layers", 24)),
          h(
            "span",
            { class: "launcher-app-text" },
            h("b", { text: item.window.title }),
            h("small", { text: `${this.i18n.t("ws.workspace", { n: item.window.workspace })} · ${item.window.desktopId}` }),
          ),
        ],
        item.window.title,
      );
    }
    if (item.kind === "calc") {
      return base(
        [
          h("span", { class: "launcher-url-icon" }, icon("calculator", 24)),
          h(
            "span",
            { class: "launcher-app-text" },
            h("b", { text: item.result }),
            h("small", { text: item.expression }),
          ),
        ],
        item.result,
      );
    }
    if (item.kind === "web") {
      return base(
        [
          h("span", { class: "launcher-url-icon" }, icon("globe", 24)),
          h(
            "span",
            { class: "launcher-app-text" },
            h("b", { text: this.i18n.t("launcher.searchWeb") }),
            h("small", { text: item.query }),
          ),
        ],
        item.query,
      );
    }
    const app = item.app;
    const settings = this.settings.get();
    const pinned = settings.pinned.some((id) => sameApp(id, app.key));
    const tile = h(
      "button",
      {
        class: "launcher-tile",
        dataset: { index: String(index) },
        attrs: { title: app.comment || app.name },
        on: {
          click: () => this.activateLauncher(index),
          contextmenu: (event) => {
            event.preventDefault();
            this.togglePinned(app);
            this.renderLauncher();
          },
        },
      },
      this.appIcon(app, settings.launcherIconSize),
      h(
        "span",
        { class: "launcher-app-text" },
        h("b", { text: app.name }),
        settings.launcherShowComments && app.comment !== "" ? h("small", { text: app.comment }) : null,
      ),
      pinned ? h("span", { class: "launcher-pin" }, icon("check", 14)) : null,
    );
    if (settings.launcherLayout === "classic" || settings.launcherLayout === "sidebar") {
      this.makeAppDraggable(tile, app);
    }
    return tile;
  }

  private lt(ru: string, en: string): string {
    return this.settings.get().language === "ru" ? ru : en;
  }

  private renderClassicSide(): void {
    const side = this.launcherClassicSide;
    if (side === null) return;
    const settings = this.settings.get();
    side.replaceChildren();
    side.append(
      h(
        "div",
        { class: "launcher-classic-brand" },
        h("span", { class: "launcher-classic-logo" }, icon("infinity", 22)),
        h(
          "span",
          { class: "launcher-classic-brand-copy" },
          h("b", { text: "Infinity" }),
          h("small", { text: this.lt("Меню приложений", "Application menu") }),
        ),
      ),
    );

    const pinned = this.pinnedAppsWithRules(8);
    const pinnedBlock = h(
      "section",
      { class: "launcher-classic-block" },
      h(
        "header",
        { class: "launcher-classic-block-head" },
        h("h2", { text: this.lt("Закреплённые", "Pinned") }),
      ),
    );
    if (pinned.length === 0) {
      pinnedBlock.append(
        h("p", {
          class: "launcher-classic-empty",
          text: this.lt("Нет закреплённых приложений", "No pinned applications"),
        }),
      );
    } else {
      const list = h("div", { class: "launcher-classic-list" });
      for (const app of pinned) {
        const item = h(
          "button",
          {
            class: "launcher-classic-item",
            attrs: { title: app.comment || app.name },
            on: {
              click: () => {
                this.closeLauncher();
                this.launchApp(app);
              },
            },
          },
          this.appIcon(app, 20),
          h("span", { class: "launcher-classic-item-name", text: app.name }),
        );
        this.makeAppDraggable(item, app);
        list.append(item);
      }
      pinnedBlock.append(list);
    }
    side.append(pinnedBlock);

    const foldersBlock = h("section", {
      class: "launcher-classic-block launcher-classic-folders",
    });
    const addFolder = h(
      "button",
      {
        class: "launcher-classic-add",
        attrs: {
          title: this.lt("Создать папку", "Create folder"),
          "aria-label": this.lt("Создать папку", "Create folder"),
        },
        on: { click: () => void this.createLauncherFolder() },
      },
      icon("plus", 14),
    );
    foldersBlock.append(
      h(
        "header",
        { class: "launcher-classic-block-head" },
        h("h2", { text: this.lt("Папки", "Folders") }),
        addFolder,
      ),
    );
    if (settings.launcherFolders.length === 0) {
      const create = h(
        "button",
        {
          class: "launcher-classic-create",
          on: { click: () => void this.createLauncherFolder() },
        },
        icon("folder", 16),
        h("span", { text: this.lt("Создать папку", "Create folder") }),
      );
      this.makeFolderDropTarget(create);
      foldersBlock.append(create);
    } else {
      const list = h("div", { class: "launcher-classic-folder-list" });
      for (const folder of settings.launcherFolders) {
        list.append(this.classicFolderTile(folder));
      }
      foldersBlock.append(
        list,
        h("p", {
          class: "launcher-classic-hint",
          text: this.lt(
            "Перетащите приложение на папку",
            "Drag an application onto a folder",
          ),
        }),
      );
    }
    side.append(foldersBlock);

    side.append(
      h(
        "div",
        { class: "launcher-classic-side-foot" },
        h(
          "button",
          {
            class: "launcher-classic-tool",
            attrs: {
              title: this.lt("Настройки оболочки", "Shell settings"),
              "aria-label": this.lt("Настройки оболочки", "Shell settings"),
            },
            on: {
              click: () => {
                this.closeLauncher();
                this.openCustomization();
              },
            },
          },
          icon("settings", 16),
        ),
        h(
          "button",
          {
            class: "launcher-classic-tool",
            attrs: {
              title: this.lt("Питание", "Power"),
              "aria-label": this.lt("Питание", "Power"),
            },
            on: {
              click: () => {
                this.closeLauncher();
                this.togglePopover("power");
              },
            },
          },
          icon("power", 16),
        ),
      ),
    );
  }

  private launcherFolderCount(count: number): string {
    if (this.settings.get().language !== "ru") {
      return `${count} application${count === 1 ? "" : "s"}`;
    }
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return `${count} приложение`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${count} приложения`;
    }
    return `${count} приложений`;
  }

  private classicFolderTile(folder: LauncherFolder): HTMLElement {
    const apps = folder.apps
      .map((key) => this.catalog.get(key))
      .filter((app): app is AppRecord => app !== undefined);
    const icons = h("span", { class: "launcher-classic-folder-icons" });
    if (apps.length === 0) {
      icons.append(h("span", { class: "launcher-classic-folder-empty" }, icon("folder", 16)));
    } else {
      for (const app of apps.slice(0, 4)) icons.append(this.appIcon(app, 16));
    }
    const tile = h(
      "button",
      {
        class: "launcher-classic-folder",
        attrs: { title: this.lt("Открыть папку", "Open folder") },
        on: {
          click: () => this.openLauncherFolder(folder.id),
          contextmenu: (event) => {
            event.preventDefault();
            this.showLauncherFolderMenu(event, folder);
          },
        },
      },
      icons,
      h(
        "span",
        { class: "launcher-classic-folder-copy" },
        h("b", { text: folder.name }),
        h("small", {
          text: this.launcherFolderCount(apps.length),
        }),
      ),
    );
    this.makeFolderDropTarget(tile, folder.id);
    return tile;
  }

  private showLauncherFolderMenu(event: MouseEvent, folder: LauncherFolder): void {
    this.showContextMenu(event, [
      {
        label: this.lt("Открыть папку", "Open folder"),
        action: () => this.openLauncherFolder(folder.id),
      },
      {
        label: this.lt("Переименовать", "Rename"),
        action: () => void this.renameLauncherFolder(folder.id),
      },
      {
        label: this.lt("Удалить папку", "Delete folder"),
        action: () => void this.deleteLauncherFolder(folder.id),
        danger: true,
      },
    ]);
  }

  private makeFolderDropTarget(element: HTMLElement, folderId?: string): void {
    const highlight = (on: boolean): void => {
      element.classList.toggle("drag-over", on);
    };
    element.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "copy";
      highlight(true);
    });
    element.addEventListener("dragleave", () => highlight(false));
    element.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      highlight(false);
      const key = event.dataTransfer?.getData("text/plain") ?? "";
      if (key === "") return;
      if (folderId === undefined) void this.createLauncherFolder(key);
      else this.addToLauncherFolder(folderId, key);
    });
  }

  private makeAppDraggable(element: HTMLElement, app: AppRecord): void {
    element.draggable = true;
    element.addEventListener("dragstart", (event) => {
      const layout = this.settings.get().launcherLayout;
      if (layout !== "classic" && layout !== "sidebar") {
        event.preventDefault();
        return;
      }
      if (event.dataTransfer !== null) {
        event.dataTransfer.setData("text/plain", app.key);
        event.dataTransfer.effectAllowed = "copy";
      }
      element.classList.add("dragging");
    });
    element.addEventListener("dragend", () => element.classList.remove("dragging"));
  }

  private addToLauncherFolder(folderId: string, key: string): void {
    const app = this.catalog.get(key);
    if (app === undefined) return;
    const folders = this.settings.get().launcherFolders;
    const folder = folders.find((item) => item.id === folderId);
    if (folder === undefined) return;
    if (folder.apps.some((id) => sameApp(id, app.key))) {
      this.showNotice(
        this.lt(
          `«${app.name}» уже есть в папке «${folder.name}»`,
          `“${app.name}” is already in “${folder.name}”`,
        ),
      );
      return;
    }
    this.settings.set({
      launcherFolders: folders.map((item) =>
        item.id === folderId ? { ...item, apps: [...item.apps, app.key] } : item,
      ),
    });
    this.showNotice(
      this.lt(
        `«${app.name}» добавлено в «${folder.name}»`,
        `“${app.name}” added to “${folder.name}”`,
      ),
    );
    if (this.launcherFolderPopup !== null) this.openLauncherFolder(folderId);
  }

  private removeFromLauncherFolder(folderId: string, key: string): void {
    this.settings.set({
      launcherFolders: this.settings.get().launcherFolders.map((folder) =>
        folder.id === folderId
          ? { ...folder, apps: folder.apps.filter((id) => !sameApp(id, key)) }
          : folder,
      ),
    });
    if (this.launcherFolderPopup !== null) this.openLauncherFolder(folderId);
  }

  private async createLauncherFolder(appKey?: string): Promise<void> {
    const name = await this.modal.prompt({
      title: this.lt("Новая папка", "New folder"),
      message: this.lt(
        "Название папки. Приложения можно перетащить на неё позже.",
        "Folder name. You can drag applications onto it later.",
      ),
      value: this.lt("Новая папка", "New folder"),
      placeholder: this.lt("Например, Работа", "For example, Work"),
      confirmText: this.lt("Создать", "Create"),
      cancelText: this.lt("Отмена", "Cancel"),
    });
    if (name === null || name.trim() === "") return;
    const folders = this.settings.get().launcherFolders;
    const folder: LauncherFolder = {
      id: `lf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: name.trim().slice(0, 60),
      apps: appKey === undefined ? [] : [appKey],
    };
    this.settings.set({ launcherFolders: [...folders, folder] });
    if (this.launcherOpen) this.renderLauncher();
  }

  private async renameLauncherFolder(folderId: string): Promise<void> {
    const folder = this.settings.get().launcherFolders.find((item) => item.id === folderId);
    if (folder === undefined) return;
    const name = await this.modal.prompt({
      title: this.lt("Переименовать папку", "Rename folder"),
      message: this.lt("Новое название", "New name"),
      value: folder.name,
      confirmText: this.lt("Сохранить", "Save"),
      cancelText: this.lt("Отмена", "Cancel"),
    });
    if (name === null || name.trim() === "") return;
    this.settings.set({
      launcherFolders: this.settings.get().launcherFolders.map((item) =>
        item.id === folderId ? { ...item, name: name.trim().slice(0, 60) } : item,
      ),
    });
  }

  private async deleteLauncherFolder(folderId: string): Promise<void> {
    const folder = this.settings.get().launcherFolders.find((item) => item.id === folderId);
    if (folder === undefined) return;
    const confirmed = await this.modal.confirm({
      title: this.lt("Удалить папку?", "Delete folder?"),
      message: this.lt(
        `Папка «${folder.name}» будет удалена, приложения останутся в меню.`,
        `The folder “${folder.name}” will be deleted; its applications stay in the menu.`,
      ),
      confirmText: this.lt("Удалить", "Delete"),
      cancelText: this.lt("Отмена", "Cancel"),
      danger: true,
    });
    if (!confirmed) return;
    this.settings.set({
      launcherFolders: this.settings.get().launcherFolders.filter(
        (item) => item.id !== folderId,
      ),
    });
    this.closeLauncherFolderPopup();
  }

  private closeLauncherFolderPopup(): void {
    this.launcherFolderPopup?.remove();
    this.launcherFolderPopup = null;
  }

  private openLauncherFolder(folderId: string): void {
    const windowEl = this.launcherEl?.querySelector<HTMLElement>(".launcher-window");
    if (windowEl === null || windowEl === undefined) return;
    const folder = this.settings.get().launcherFolders.find((item) => item.id === folderId);
    if (folder === undefined) {
      this.closeLauncherFolderPopup();
      return;
    }
    this.closeLauncherFolderPopup();
    const apps = folder.apps
      .map((key) => this.catalog.get(key))
      .filter((app): app is AppRecord => app !== undefined);
    const popup = h("div", { class: "launcher-folder-popup" });
    popup.append(
      h(
        "header",
        { class: "launcher-folder-head" },
        h("span", { class: "launcher-folder-mark" }, icon("folder", 18)),
        h(
          "span",
          { class: "launcher-folder-title" },
          h("b", { text: folder.name }),
          h("small", {
            text: this.launcherFolderCount(apps.length),
          }),
        ),
        h(
          "button",
          {
            class: "launcher-folder-close",
            attrs: {
              title: this.lt("Закрыть папку", "Close folder"),
              "aria-label": this.lt("Закрыть папку", "Close folder"),
            },
            on: { click: () => this.closeLauncherFolderPopup() },
          },
          icon("close", 14),
        ),
      ),
    );
    if (apps.length === 0) {
      popup.append(
        h("div", { class: "launcher-folder-empty" }, icon("folder", 26), h("p", {
          text: this.lt(
            "Папка пуста. Перетащите приложение из меню на папку.",
            "The folder is empty. Drag an application from the menu onto the folder.",
          ),
        })),
      );
    } else {
      const grid = h("div", { class: "launcher-folder-grid" });
      for (const app of apps) {
        const tile = h(
          "div",
          { class: "launcher-folder-app" },
          h(
            "button",
            {
              class: "launcher-folder-open",
              attrs: { title: app.comment || app.name },
              on: {
                click: () => {
                  this.closeLauncher();
                  this.launchApp(app);
                },
              },
            },
            this.appIcon(app, 34),
            h("span", { text: app.name }),
          ),
          h(
            "button",
            {
              class: "launcher-folder-remove",
              attrs: {
                title: this.lt("Убрать из папки", "Remove from folder"),
                "aria-label": this.lt("Убрать из папки", "Remove from folder"),
              },
              on: {
                click: (event) => {
                  event.stopPropagation();
                  this.removeFromLauncherFolder(folder.id, app.key);
                },
              },
            },
            icon("close", 11),
          ),
        );
        this.makeAppDraggable(tile, app);
        grid.append(tile);
      }
      popup.append(grid);
    }
    popup.append(
      h("p", {
        class: "launcher-folder-hint",
        text: this.lt(
          "Перетащите приложение на папку, чтобы добавить его. Крестик убирает приложение.",
          "Drag an application onto the folder to add it. The cross removes it.",
        ),
      }),
    );
    this.makeFolderDropTarget(popup, folder.id);
    windowEl.append(popup);
    this.launcherFolderPopup = popup;
  }

  private togglePinned(app: AppRecord): void {
    const settings = this.settings.get();
    const pinned = settings.pinned;
    const rules = { ...settings.appRules };
    const ruleKey = Object.keys(rules).find(
      (key) => sameApp(key, app.key) || sameApp(key, app.id),
    );
    const rulePinned = ruleKey !== undefined && rules[ruleKey]?.pinned === true;
    const exists = pinned.some((id) => sameApp(id, app.key)) || rulePinned;
    const nextPinned = exists
      ? pinned.filter((id) => !sameApp(id, app.key))
      : [...pinned, app.key];
    if (rulePinned && ruleKey !== undefined) {
      const merged = { ...rules[ruleKey], pinned: undefined };
      if (Object.values(merged).every((value) => value === undefined)) delete rules[ruleKey];
      else rules[ruleKey] = merged;
      this.settings.set({ pinned: nextPinned, appRules: rules });
    } else {
      this.settings.set({ pinned: nextPinned });
    }
  }

  private moveLauncher(delta: number): void {
    if (this.launcherItems.length === 0) return;
    this.launcherIndex =
      (this.launcherIndex + delta + this.launcherItems.length) % this.launcherItems.length;
    this.paintLauncherSelection();
  }

  private paintLauncherSelection(): void {
    const root = this.launcherResults;
    if (root === null) return;
    for (const el of root.querySelectorAll<HTMLElement>(".launcher-tile")) {
      const index = Number(el.dataset.index ?? "-1");
      el.classList.toggle("selected", index === this.launcherIndex);
      if (index === this.launcherIndex) el.scrollIntoView({ block: "nearest" });
    }
  }

  private activateLauncher(index = this.launcherIndex): void {
    const item = this.launcherItems[index];
    if (item === undefined) return;
    this.closeLauncher();
    switch (item.kind) {
      case "url":
        this.domicile.browser.open(item.url);
        return;
      case "action":
        item.action();
        return;
      case "window":
        this.wm.focus(item.window.key);
        return;
      case "calc":
        void navigator.clipboard?.writeText(item.result).then(
          () => this.showNotice(item.result),
          () => this.showNotice(item.result),
        );
        return;
      case "web": {
        const query = item.query.trim();
        if (query !== "") this.domicile.browser.open(`https://duckduckgo.com/?q=${encodeURIComponent(query)}`);
        return;
      }
      case "app":
        this.launchApp(item.app);
        return;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Popovers                                                            */
  /* ------------------------------------------------------------------ */

  private togglePopover(kind: PopoverKind): void {
    if (kind === "settings") {
      this.closePopover();
      this.openCustomization();
      return;
    }
    if (this.openConstructorPopover(kind)) return;
    this.closeConstructorLauncher(false);
    this.clearHoverTimers();
    if (this.popover === kind) {
      this.closePopover();
      return;
    }
    this.openPopover(kind, false);
  }

  private openPopover(kind: PopoverKind, fromHover: boolean): void {
    if (this.customization.isOpen || this.systemSettings.isOpen) return;
    if (kind === "settings") {
      this.closePopover();
      this.openCustomization();
      return;
    }
    if (this.openConstructorPopover(kind)) return;
    this.closeConstructorLauncher(false);
    if (this.notchOpen) this.closeNotch();
    if (this.popover === kind && this.popoverEl !== null) {
      this.popoverHoverOpened = fromHover ? this.popoverHoverOpened : false;
      return;
    }
    this.closePopover();
    this.popover = kind;
    this.popoverHoverOpened = fromHover;
    if (kind === "battery") void this.refreshBatteryTop(true);
    if (kind === "network") void this.refreshStatus(true);
    this.renderPopover();
    this.updatePanelActiveStates();
  }

  private popoverSelector(kind: PopoverKind): string | undefined {
    switch (kind) {
      case "control":
        return ".panel-button.control";
      case "notifications":
        return ".panel-button.bell";
      case "calendar":
        return ".panel-clock";
      case "tray":
        return ".tray-button";
      case "network":
        return '[data-status="network"]';
      case "volume":
        return '[data-status="volume"]';
      case "battery":
        return '[data-status="battery"]';
      case "clipboard":
        return ".clipboard-button";
      case "power":
        return ".panel-button.power";
      default:
        return undefined;
    }
  }

  private popoverAnchor(kind: PopoverKind): HTMLElement | null {
    const selector = this.popoverSelector(kind);
    return selector === undefined
      ? null
      : this.panelLayer.querySelector<HTMLElement>(selector);
  }

  private bindPanelHoverPopovers(): void {
    if (!this.settings.get().panelHoverPopovers) return;
    const kinds: PopoverKind[] = [
      "control",
      "notifications",
      "calendar",
      "tray",
      "network",
      "volume",
      "clipboard",
      "power",
    ];
    for (const kind of kinds) {
      const selector = this.popoverSelector(kind);
      if (selector === undefined) continue;
      for (const root of [this.panelLayer, this.extraPanelLayer]) {
        for (const button of root.querySelectorAll<HTMLElement>(selector)) {
          button.addEventListener("pointerenter", () => {
            if (!this.settings.get().panelHoverPopovers) return;
            this.clearHoverTimers();
            this.hoverOpenTimer = window.setTimeout(() => {
              this.hoverOpenTimer = null;
              if (document.hidden || !this.settings.get().panelHoverPopovers) return;
              if (this.popover === kind) return;
              this.openPopover(kind, true);
            }, 140);
          });
          button.addEventListener("pointerleave", () => {
            if (this.hoverOpenTimer !== null) {
              window.clearTimeout(this.hoverOpenTimer);
              this.hoverOpenTimer = null;
            }
            if (this.popover === kind && this.popoverHoverOpened) this.scheduleHoverClose();
          });
        }
      }
    }
  }

  private clearHoverTimers(): void {
    if (this.hoverOpenTimer !== null) {
      window.clearTimeout(this.hoverOpenTimer);
      this.hoverOpenTimer = null;
    }
    if (this.hoverCloseTimer !== null) {
      window.clearTimeout(this.hoverCloseTimer);
      this.hoverCloseTimer = null;
    }
  }

  private scheduleHoverClose(): void {
    if (!this.popoverHoverOpened) return;
    if (this.hoverCloseTimer !== null) window.clearTimeout(this.hoverCloseTimer);
    this.hoverCloseTimer = window.setTimeout(() => {
      this.hoverCloseTimer = null;
      if (this.popoverHoverOpened) this.closePopover();
    }, 260);
  }

  private keepPopoverHoverAlive(element: HTMLElement): void {
    if (!this.settings.get().panelHoverPopovers) return;
    element.addEventListener("pointerenter", () => {
      if (!this.settings.get().panelHoverPopovers) return;
      this.clearHoverTimers();
    });
    element.addEventListener("pointerleave", () => {
      if (this.settings.get().panelHoverPopovers) this.scheduleHoverClose();
    });
  }

  private closePopover(): void {
    for (const mount of this.constructorLayoutMounts.values()) {
      mount.runtime.closePopovers();
    }
    this.clearHoverTimers();
    this.popoverHoverOpened = false;
    this.popover = "none";
    this.popoverEl?.remove();
    this.popoverEl = null;
    this.popoverBridgeEl = null;
    this.popoverLayer.replaceChildren();
    this.updatePanelActiveStates();
  }

  private updatePanelActiveStates(): void {
    const active: Partial<Record<PopoverKind, string>> = {
      control: '[class*="control"]',
      notifications: '[data-status="notifications"]',
      calendar: ".panel-clock",
      power: '[class*="power"]',
      tray: '[data-status="tray"]',
      network: '[data-status="network"]',
      volume: '[data-status="volume"]',
      battery: '[data-status="battery"]',
      clipboard: '[data-status="clipboard"]',
    };
    for (const root of [this.panelLayer, this.extraPanelLayer]) {
      for (const button of root.querySelectorAll<HTMLElement>(".panel-button, .panel-clock")) {
        button.classList.remove("active");
      }
      const selector = active[this.popover];
      if (selector !== undefined) {
        for (const button of root.querySelectorAll<HTMLElement>(selector)) {
          button.classList.add("active");
        }
      }
    }
    if (this.notchOpen) this.syncNotchPanelButtons();
  }

  private openCustomization(
    section?:
      | "widgets"
      | "expansions"
      | "rules"
      | "appearance"
      | "extensions"
      | "desktop"
      | "companion"
      | "about"
      | "shortcuts"
      | "inspector",
  ): void {
    void this.warmLocalBackend();
    this.companionDesktop.emit("settings:open", { section: section ?? "" });
    if (this.systemSettings.isOpen) this.systemSettings.close();
    this.shortcutSheet.close();
    this.closePopover();
    this.closeConstructorOverlays();
    if (this.launcherOpen) this.closeLauncher();
    this.wm.setOverview(false);
    try {
      this.customization.open(section);
    } catch (error) {
      console.error("infinity-domicile: customization failed to open", error);
      this.showNotice(
        this.settings.get().language === "ru"
          ? "Не удалось открыть настройки оболочки"
          : "Could not open the shell settings",
      );
    }
  }

  private openSystemSettings(): void {
    this.withBackend(() => this.openSystemSettingsNow());
  }

  private openSystemSettingsNow(): void {
    if (this.customization.isOpen) this.customization.close();
    this.shortcutSheet.close();
    this.closePopover();
    this.closeConstructorOverlays();
    if (this.launcherOpen) this.closeLauncher();
    this.wm.setOverview(false);
    try {
      this.systemSettings.open();
    } catch (error) {
      console.error("infinity-domicile: system settings failed to open", error);
      this.showNotice(
        this.settings.get().language === "ru"
          ? "Не удалось открыть системные настройки"
          : "Could not open the system settings",
      );
    }
  }

  private companionDisplay(): DisplayLike | undefined {
    // Companions live on the primary monitor by convention. The scene iframe
    // is sized to this monitor, so pets cannot spawn in the inter-monitor gap.
    return this.wm.primaryDisplay();
  }

  private syncCompanionWindow(settings: Settings): void {
    try {
      this.companionDesktop.sync(settings, this.companionDisplay());
    } catch (error) {
      // A missing or blocked companion frame must never take the settings
      // panel or the rest of the desktop down with it.
      console.warn("infinity-domicile: companion layer failed", error);
    }
  }

  private async runCompanionCommand(
    command: string,
    data: { action?: string; macroId?: string; confirm?: boolean },
    source: MessageEventSource | null,
    origin = "",
  ): Promise<void> {
    const reply = (ok: boolean, message: string): void => {
      try {
        const target = source as unknown as {
          postMessage?: (payload: unknown, targetOrigin: string) => void;
        } | null;
        const targetOrigin = companionPostTargetOrigin(
          origin || companionApiOrigin() || location.origin,
        );
        target?.postMessage?.(
          {
            type: "infinity-companion-command-result",
            ok,
            message,
            macroId: data.macroId ?? "",
          },
          targetOrigin,
        );
      } catch {
        // The chat may have been closed while the command was running.
      }
    };

    if (command.startsWith("shell:")) {
      const action = command.slice(6).trim().toLowerCase();
      if (action === "settings") {
        this.openCustomization();
        reply(true, this.i18n.t("companion.commandSettings"));
        return;
      }
      if (action === "companion") {
        this.openCustomization("companion");
        reply(true, this.i18n.t("companion.commandCompanion"));
        return;
      }
      if (action === "lock") {
        this.domicile.session.lock();
        reply(true, this.i18n.t("companion.commandLock"));
        return;
      }
      if (action === "launcher") {
        this.openLauncher();
        reply(true, this.i18n.t("companion.commandLauncher"));
        return;
      }
      reply(false, this.i18n.t("companion.commandUnknown"));
      return;
    }

    if (data.action === "python") {
      if (data.confirm === true) {
        const confirmed = await this.modal.confirm({
          title: this.i18n.t("companion.commandConfirmTitle"),
          message: command,
          detail: this.i18n.t("companion.commandConfirmDetail"),
          confirmText: this.i18n.t("companion.commandRun"),
          cancelText: this.i18n.t("companion.commandCancel"),
          danger: true,
        });
        if (!confirmed) {
          reply(false, this.i18n.t("companion.commandCancelled"));
          return;
        }
      }
      try {
        const output = await this.runText([
          "timeout",
          "20",
          "sh",
          "-c",
          `python3 -c ${shellQuote(command)} 2>&1`,
        ]);
        const text = output.trim();
        this.companionDesktop.emit("command:run", {
          command,
          language: "python",
          macroId: data.macroId ?? "",
        });
        reply(true, text === "" ? "Python выполнен." : text.slice(0, 4000));
      } catch {
        reply(false, this.i18n.t("companion.commandFailed"));
      }
      return;
    }

    const dangerous =
      /(^|[\s;|&])(rm|rmdir|mkfs|dd|shutdown|reboot|poweroff|halt|userdel|passwd|visudo|chmod\s+-R|chown\s+-R|pacman\s+-R|systemctl\s+(?:poweroff|reboot|halt|suspend))(\s|$)/i.test(
        command,
      );
    if (data.confirm === true || dangerous) {
      const confirmed = await this.modal.confirm({
        title: this.i18n.t("companion.commandConfirmTitle"),
        message: command,
        detail: this.i18n.t("companion.commandConfirmDetail"),
        confirmText: this.i18n.t("companion.commandRun"),
        cancelText: this.i18n.t("companion.commandCancel"),
        danger: dangerous,
      });
      if (!confirmed) {
        reply(false, this.i18n.t("companion.commandCancelled"));
        return;
      }
    }

    try {
      this.domicile.processes.launch(["sh", "-lc", command]);
      this.companionDesktop.emit("command:run", {
        command,
        macroId: data.macroId ?? "",
      });
      reply(true, `${this.i18n.t("companion.commandRunning")}: ${command}`);
      this.showNotice(`${this.i18n.t("companion.title")}: ${command}`);
    } catch {
      reply(false, this.i18n.t("companion.commandFailed"));
    }
  }

  private showCompanionContextMenu(pet: CompanionPet, event: MouseEvent): void {
    this.companionDesktop.dismiss();
    const items: DesktopMenuItem[] = [
      {
        label: this.i18n.t("companion.pet.pet"),
        icon: "pointer",
        action: () => this.companionDesktop.greet(pet.id),
      },
      {
        label: this.i18n.t("companion.recenter"),
        icon: "maximize",
        action: () => this.companionDesktop.recenter(),
      },
      {
        label: this.i18n.t("companion.pet.settings"),
        icon: "settings",
        action: () => this.openCustomization("companion"),
      },
      { label: "", separator: true },
      {
        label: this.i18n.t("companion.pet.hide"),
        icon: "eyeOff",
        danger: true,
        action: () => this.settings.set({ companionEnabled: false }),
      },
    ];
    this.showContextMenu(event, items);
  }

  private popoverHasFocus(): boolean {
    const active = document.activeElement;
    return active instanceof HTMLElement && this.popoverEl?.contains(active) === true;
  }

  private renderPopoverIfOpen(): void {
    if (this.popover !== "none") this.renderPopover();
  }

  private renderPopover(): void {
    const kind = this.popover;
    if (kind === "none") return;
    this.popoverEl?.remove();
    this.popoverBridgeEl?.remove();
    this.popoverBridgeEl = null;
    const baseWidth =
      kind === "calendar"
        ? 460
        : kind === "settings"
          ? 420
          : kind === "control"
            ? 380
            : kind === "battery"
              ? this.batteryExpanded
                ? 560
                : 430
              : 360;
    const popoverSettings = this.settings.get();
    const width = popoverSettings.popoverCustom
      ? Math.min(popoverSettings.popoverMaxWidth, Math.max(260, globalThis.innerWidth - 24))
      : baseWidth;
    const popover = h("div", {
      class: `popover popover-${kind}`,
      style: { width: `${width}px` },
      attrs: { role: "dialog", "aria-label": this.popoverTitle(kind) },
    });
    if (popoverSettings.popoverCustom) {
      popover.style.setProperty("width", `${width}px`, "important");
    }
    const header = h(
      "header",
      { class: "popover-head" },
      h("h2", { text: this.popoverTitle(kind) }),
      h(
        "button",
        {
          class: "popover-close",
          attrs: { "aria-label": this.i18n.t("common.close") },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
          on: { click: () => this.closePopover() },
        },
      ),
    );
    popover.append(header);
    switch (kind) {
      case "control":
        popover.append(this.controlContent());
        break;
      case "notifications":
        popover.append(this.notificationsContent());
        break;
      case "calendar":
        popover.append(this.calendarContent());
        break;
      case "settings":
        popover.append(this.settingsContent());
        break;
      case "power":
        popover.append(this.powerContent());
        break;
      case "tray":
        popover.append(this.trayContent());
        break;
      case "network":
        popover.append(this.networkContent());
        break;
      case "volume":
        popover.append(this.volumeContent());
        break;
      case "battery":
        popover.append(this.batteryContent());
        break;
      case "clipboard":
        popover.append(this.clipboardContent());
        break;
    }
    this.popoverLayer.append(popover);
    this.popoverEl = popover;
    if (
      popoverSettings.popoverCustom &&
      popoverSettings.popoverPlacement !== "anchored"
    ) {
      this.positionCustomPopover(popover);
    } else if (this.settings.get().panelPopoverMerge) {
      this.positionMergedPopover(popover, kind, width);
    }
    this.keepPopoverHoverAlive(popover);
    if (this.popoverBridgeEl !== null) this.keepPopoverHoverAlive(this.popoverBridgeEl);
  }

  /** Place a popover at an explicit viewport position instead of the panel edge. */
  private positionCustomPopover(popover: HTMLElement): void {
    const settings = this.settings.get();
    const rect = popover.getBoundingClientRect();
    const width = Math.max(1, rect.width || settings.popoverMaxWidth);
    const height = Math.max(1, rect.height || 320);
    const gap = settings.popoverGap;
    const panel = this.panelLayer.querySelector<HTMLElement>(".panel");
    const panelRect = panel?.getBoundingClientRect();
    const topInset =
      panelRect !== undefined && panelRect.top <= 2 ? panelRect.bottom + gap : gap + 4;
    const bottomInset =
      panelRect !== undefined && panelRect.bottom >= globalThis.innerHeight - 2
        ? globalThis.innerHeight - panelRect.top + gap
        : gap + 4;
    const edge = 12;
    let left = edge;
    let top = topInset;
    switch (settings.popoverPlacement) {
      case "center":
        left = (globalThis.innerWidth - width) / 2;
        top = (globalThis.innerHeight - height) / 2;
        break;
      case "top-left":
        left = edge;
        top = topInset;
        break;
      case "top-center":
        left = (globalThis.innerWidth - width) / 2;
        top = topInset;
        break;
      case "top-right":
        left = globalThis.innerWidth - width - edge;
        top = topInset;
        break;
      case "bottom-left":
        left = edge;
        top = globalThis.innerHeight - bottomInset - height;
        break;
      case "bottom-center":
        left = (globalThis.innerWidth - width) / 2;
        top = globalThis.innerHeight - bottomInset - height;
        break;
      case "bottom-right":
        left = globalThis.innerWidth - width - edge;
        top = globalThis.innerHeight - bottomInset - height;
        break;
      case "anchored":
        return;
    }
    left = clamp(left + settings.popoverOffsetX, 8, Math.max(8, globalThis.innerWidth - width - 8));
    top = clamp(top + settings.popoverOffsetY, 8, Math.max(8, globalThis.innerHeight - height - 8));
    const place = (property: string, value: string): void => {
      popover.style.setProperty(property, value, "important");
    };
    place("left", `${left}px`);
    place("top", `${top}px`);
    place("right", "auto");
    place("bottom", "auto");
    place("transform", "none");
  }

  private positionMergedPopover(
    popover: HTMLElement,
    kind: PopoverKind,
    requestedWidth: number,
  ): void {
    const anchor = this.popoverAnchor(kind);
    const panel = this.panelLayer.querySelector<HTMLElement>(".panel");
    if (anchor === null || panel === null) return;
    const panelRect = panel.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const side =
      panelRect.top <= 2
        ? "top"
        : panelRect.bottom >= globalThis.innerHeight - 2
          ? "bottom"
          : panelRect.left <= 2
            ? "left"
            : "right";
    const width = Math.min(requestedWidth, globalThis.innerWidth - 16);
    const popoverSettings = this.settings.get();
    const dx = popoverSettings.popoverCustom ? popoverSettings.popoverOffsetX : 0;
    const dy = popoverSettings.popoverCustom ? popoverSettings.popoverOffsetY : 0;
    popover.classList.add("popover-merged");
    popover.dataset.panelSide = side;
    popover.style.width = `${width}px`;
    popover.style.transform = "none";
    const place = (property: string, value: string): void => {
      popover.style.setProperty(property, value, "important");
    };
    if (side === "top" || side === "bottom") {
      const left = clamp(
        anchorRect.left + anchorRect.width / 2 - width / 2 + dx,
        8,
        Math.max(8, globalThis.innerWidth - width - 8),
      );
      place("left", `${left}px`);
      place("right", "auto");
      if (side === "top") {
        place("top", `${panelRect.bottom + dy}px`);
        place("bottom", "auto");
      } else {
        place("top", "auto");
        place("bottom", `${globalThis.innerHeight - panelRect.top - dy}px`);
      }
    } else {
      const top = clamp(
        anchorRect.top - 8 + dy,
        8,
        Math.max(8, globalThis.innerHeight - 320),
      );
      place("top", `${top}px`);
      place("bottom", "auto");
      if (side === "left") {
        place("left", `${panelRect.right + dx}px`);
        place("right", "auto");
      } else {
        place("left", "auto");
        place("right", `${globalThis.innerWidth - panelRect.left - dx}px`);
      }
    }

    const bridge = h("div", { class: "popover-bridge", dataset: { side } });
    if (side === "top" || side === "bottom") {
      const bridgeWidth = clamp(anchorRect.width + 18, 48, 120);
      bridge.style.width = `${bridgeWidth}px`;
      bridge.style.height = "12px";
      bridge.style.left = `${clamp(
        anchorRect.left + anchorRect.width / 2 - bridgeWidth / 2,
        8,
        Math.max(8, globalThis.innerWidth - bridgeWidth - 8),
      )}px`;
      if (side === "top") bridge.style.top = `${panelRect.bottom - 10}px`;
      else bridge.style.bottom = `${globalThis.innerHeight - panelRect.top - 10}px`;
    } else {
      const bridgeHeight = clamp(anchorRect.height + 18, 48, 120);
      bridge.style.width = "12px";
      bridge.style.height = `${bridgeHeight}px`;
      bridge.style.top = `${clamp(
        anchorRect.top + anchorRect.height / 2 - bridgeHeight / 2,
        8,
        Math.max(8, globalThis.innerHeight - bridgeHeight - 8),
      )}px`;
      if (side === "left") bridge.style.left = `${panelRect.right - 10}px`;
      else bridge.style.right = `${globalThis.innerWidth - panelRect.left - 10}px`;
    }
    const panelStyle = getComputedStyle(panel);
    bridge.style.backgroundColor = panelStyle.backgroundColor;
    bridge.style.backgroundImage = panelStyle.backgroundImage;
    bridge.style.borderColor = panelStyle.borderColor;
    bridge.style.backdropFilter = panelStyle.backdropFilter;
    this.popoverLayer.append(bridge);
    this.popoverBridgeEl = bridge;
  }

  private popoverTitle(kind: PopoverKind): string {
    switch (kind) {
      case "control":
        return this.i18n.t("control.title");
      case "notifications":
        return this.i18n.t("notif.title");
      case "calendar":
        return this.i18n.t("panel.clock");
      case "settings":
        return this.i18n.t("settings.title");
      case "power":
        return this.i18n.t("power.title");
      case "tray":
        return this.i18n.t("tray.title");
      case "network":
        return this.i18n.t("panel.network");
      case "volume":
        return this.i18n.t("panel.volume");
      case "battery":
        return this.i18n.t("panel.battery");
      case "clipboard":
        return this.i18n.t("clipboard.title");
      default:
        return "";
    }
  }

  private controlContent(): HTMLElement {
    const root = h("div", { class: "control-content" });
    const media = this.status.media;
    if (media !== undefined) {
      const mediaAction = (iconName: string, label: string, command: string): HTMLElement =>
        h(
          "button",
          {
            class: "media-control",
            attrs: { type: "button", title: label, "aria-label": label },
            on: {
              click: () => {
                const action = command === "play-pause"
                  ? "toggle"
                  : command === "previous"
                    ? "prev"
                    : command;
                this.mediaControl(action);
              },
            },
          },
          icon(iconName, 16),
        );
      root.append(
        h(
          "div",
          { class: "control-media" },
          h("div", { class: "control-media-icon" }, icon("volume", 18)),
          h(
            "div",
            {
              class: "control-media-copy",
              attrs: { role: "button", tabindex: "0", title: this.i18n.t("control.media") },
              on: {
                click: () => {
                  this.closePopover();
                  this.openMiniPlayer();
                },
                keydown: (event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  this.closePopover();
                  this.openMiniPlayer();
                },
              },
            },
            h("b", { text: media.title }),
            h("span", { text: media.artist === "" ? this.i18n.t("control.media") : media.artist }),
          ),
          h(
            "div",
            { class: "control-media-actions" },
            mediaAction("previous", this.i18n.t("control.previous"), "previous"),
            mediaAction(
              media.playing ? "pause" : "play",
              media.playing ? this.i18n.t("control.pause") : this.i18n.t("control.play"),
              "play-pause",
            ),
            mediaAction("next", this.i18n.t("control.next"), "next"),
          ),
        ),
      );
    }
    const quick = h("div", { class: "quick-grid" });
    const quickButtons: HTMLElement[] = [];
    if (this.controlVisible("wifi")) {
      quickButtons.push(
        this.quickToggle("wifi", this.i18n.t("control.wifi"), this.status.wifiRadio, () => {
          void this.toggleWifiRadio();
        }),
      );
    }
    if (this.controlVisible("bluetooth")) {
      quickButtons.push(
        this.quickToggle("bluetooth", this.i18n.t("control.bluetooth"), this.status.bluetooth, () => {
          void this.runText(
            [
              "sh",
              "-c",
              `rfkill unblock bluetooth 2>/dev/null; bluetoothctl power ${this.status.bluetooth ? "off" : "on"}`,
            ],
            10,
          ).then(() => this.refreshStatus(true));
        }),
      );
    }
    if (this.controlVisible("theme")) {
      quickButtons.push(
        this.quickToggle(
          this.theme === "dark" ? "moon" : "sun",
          this.i18n.t("control.theme"),
          true,
          () => this.toggleTheme(),
        ),
      );
    }
    if (this.controlVisible("lock")) {
      quickButtons.push(
        this.quickToggle("lock", this.i18n.t("control.lock"), false, () => {
          this.closePopover();
          this.domicile.session.lock();
        }),
      );
    }
    if (this.controlVisible("dnd")) {
      quickButtons.push(
        this.quickToggle(
          "bell",
          this.i18n.t("control.dnd"),
          this.settings.get().notificationDoNotDisturb,
          () => {
            this.settings.set({
              notificationDoNotDisturb: !this.settings.get().notificationDoNotDisturb,
            });
            this.renderPopover();
          },
        ),
      );
    }
    if (this.controlVisible("nightLight")) {
      quickButtons.push(
        this.quickToggle("sun", this.i18n.t("control.nightLight"), this.nightLight, () => {
          this.nightLight = !this.nightLight;
          void this.domicile.displays.setColorTemperature?.(this.nightLight ? 4000 : 6500);
          this.renderPopover();
        }),
      );
    }
    quick.append(...quickButtons);
    if (quickButtons.length > 0) root.append(quick);

    if (this.controlVisible("volume")) {
      root.append(
        this.slider(
          "volume",
          this.i18n.t("control.volume"),
          this.status.muted ? 0 : this.status.volume,
          (value) => this.setVolume(value),
        ),
      );
    }
    if (this.controlVisible("brightness")) {
      root.append(
        this.slider(
          "sun",
          this.i18n.t("control.brightness"),
          this.status.brightness,
          (value) => this.setBrightness(value),
        ),
      );
    }

    const actions = h(
      "div",
      { class: "control-actions" },
      h(
        "button",
        {
          class: "wide-button",
          on: {
            click: () => {
              this.closePopover();
              this.openNotesApp();
            },
          },
        },
          icon("file", 17),
          h("span", { text: this.i18n.t("control.notes") }),
        ),
        h(
          "button",
          {
            class: "wide-button",
            on: {
              click: () => {
                this.closePopover();
                this.openMiniAgent();
              },
            },
          },
          icon("infinity", 17),
          h("span", { text: this.i18n.t("control.miniAgent") }),
        ),
        h(
          "button",
          {
            class: "wide-button",
            on: {
              click: () => {
                this.closePopover();
                this.openQuickNotes();
              },
            },
          },
          icon("clipboard", 17),
          h("span", { text: this.i18n.t("control.quickNote") }),
        ),
        h(
          "button",
          {
            class: "wide-button",
            on: { click: () => this.openCustomization() },
          },
          icon("settings", 17),
          h("span", { text: this.i18n.t("control.settings") }),
        ),
        h(
          "button",
          {
            class: "wide-button",
            on: { click: () => this.openSystemSettings() },
          },
          icon("monitor", 17),
          h("span", { text: this.i18n.t("control.system") }),
        ),
        h(
          "button",
          {
            class: "wide-button",
            on: {
              click: () => {
                this.closePopover();
                void this.takeScreenshot(false);
              },
            },
          },
          icon("monitor", 17),
          h("span", { text: this.i18n.t("control.screenshot") }),
        ),
        h(
          "button",
          {
            class: "wide-button",
            on: {
              click: () => {
                this.closePopover();
                void this.takeScreenshot(true);
              },
            },
          },
          icon("layers", 17),
          h("span", { text: this.i18n.t("control.screenshotRegion") }),
        ),
        h(
          "button",
          {
            class: `wide-button ${this.recordingPid !== null ? "danger" : ""}`.trim(),
            on: {
              click: () => {
                this.closePopover();
                if (this.recordingPid === null) this.recordingKind = "full";
                void this.toggleRecording();
              },
            },
          },
          icon(this.recordingPid !== null ? "pause" : "monitor", 17),
          h("span", {
            text: this.i18n.t(this.recordingPid !== null ? "control.stopRecord" : "control.record"),
          }),
        ),
        this.recordingPid !== null
          ? h(
              "button",
              {
                class: `wide-button ${this.recordingPaused ? "active" : ""}`.trim(),
                on: {
                  click: () => {
                    this.closePopover();
                    void this.toggleRecordingPause();
                  },
                },
              },
              icon(this.recordingPaused ? "play" : "pause", 17),
              h("span", {
                text: this.i18n.t(this.recordingPaused ? "control.resumeRecord" : "control.pauseRecord"),
              }),
            )
          : h(
              "button",
              {
                class: "wide-button",
                on: {
                  click: () => {
                    this.closePopover();
                    this.recordingKind = "region";
                    void this.toggleRecording();
                  },
                },
              },
              icon("layers", 17),
              h("span", { text: this.i18n.t("control.recordRegion") }),
            ),
        this.recordingPid === null
          ? h(
              "button",
              {
                class: `wide-button ${this.recordingAudio ? "active" : ""}`.trim(),
                on: {
                  click: () => {
                    this.recordingAudio = !this.recordingAudio;
                    this.showNotice(this.i18n.t(this.recordingAudio ? "control.recordAudio" : "control.record"));
                    this.renderPanels();
                    if (this.popover === "control") this.renderPopover();
                  },
                },
              },
              icon("volume", 17),
              h("span", { text: this.i18n.t("control.recordAudio") }),
            )
          : null,
        h(
          "button",
          {
            class: `wide-button ${this.oskOpen ? "active" : ""}`.trim(),
            on: {
              click: () => {
                this.closePopover();
                this.toggleOnScreenKeyboard();
              },
            },
          },
          icon("keyboard", 17),
          h("span", { text: this.i18n.t("control.keyboard") }),
        ),
        h(
          "button",
          {
            class: "wide-button",
            on: { click: () => this.togglePopover("clipboard") },
          },
          icon("clipboard", 17),
          h("span", { text: this.i18n.t("clipboard.title") }),
        ),
        h(
          "button",
          {
            class: "wide-button danger",
            on: { click: () => this.togglePopover("power") },
          },
          icon("power", 17),
          h("span", { text: this.i18n.t("control.power") }),
        ),
    );
    // Keep the id list aligned with the conditional recording buttons.  The
    // pause/region/audio variants all belong to the single "record" setting.
    const actionIds = [
      "notes",
      "agent",
      "quickNote",
      "settings",
      "system",
      "screenshot",
      "screenshotRegion",
      "record", // start/stop recording
      "record", // pause/resume, or record-region on the idle state
      ...(this.recordingPid === null ? ["record"] : []), // capture audio
      "keyboard",
      "clipboard",
      "power",
    ];
    [...actions.children].forEach((child, index) => {
      const id = actionIds[index];
      if (id !== undefined && !this.controlVisible(id)) child.remove();
    });
    if (actions.childElementCount > 0) root.append(actions);
    return root;
  }

  private controlVisible(id: string): boolean {
    return !this.settings.get().controlCenterHidden.includes(id);
  }

  private quickToggle(
    iconName: string,
    label: string,
    active: boolean,
    action: () => void,
  ): HTMLElement {
    return h(
      "button",
      {
        class: `quick-toggle ${active ? "on" : "off"}`,
        on: { click: action },
      },
      h("span", { class: "quick-icon" }, icon(iconName, 20)),
      h("span", { text: label }),
      h("span", { class: "quick-state", text: active ? this.i18n.t("common.on") : this.i18n.t("common.off") }),
    );
  }

  private slider(
    iconName: string,
    label: string,
    value: number,
    onInput: (value: number) => void,
    onCommit?: () => void,
  ): HTMLElement {
    const input = h("input", {
      class: "slider",
      attrs: {
        type: "range",
        min: "0",
        max: "100",
        value: String(Math.round(value)),
        "aria-label": label,
      },
    }) as HTMLInputElement;
    const output = h("span", { class: "slider-value", text: `${Math.round(value)}%` });
    input.addEventListener("input", () => {
      output.textContent = `${input.value}%`;
      onInput(Number(input.value));
    });
    input.addEventListener("change", () => onCommit?.());
    return h(
      "div",
      { class: "slider-row" },
      h("span", { class: "slider-label" }, icon(iconName, 17), h("span", { text: label })),
      input,
      output,
    );
  }

  private notificationsContent(): HTMLElement {
    const list = this.domicile.notifications.list ?? [];
    const root = h("div", { class: "notifications-content" });
    if (list.length === 0) {
      root.append(h("p", { class: "empty", text: this.i18n.t("notif.empty") }));
      return root;
    }
    root.append(
      h(
        "div",
        { class: "notif-head-actions" },
        h(
          "button",
          {
            class: "text-button",
            text: this.i18n.t("notif.clear"),
            on: {
              click: () => {
                this.domicile.notifications.dismiss(list.map((item) => item.id));
                this.closePopover();
              },
            },
          },
        ),
      ),
    );
    for (const item of list) root.append(this.notificationCard(item));
    return root;
  }

  private notificationCard(item: NotificationLike): HTMLElement {
    const replyAction = item.actions.find((action) => action.key === "inline-reply");
    const actionButtons = item.actions.filter(
      (action) => action.key !== "default" && action.key !== "inline-reply",
    );
    const replyInput = h("input", {
      class: "notif-reply-input",
      attrs: { type: "text", placeholder: this.i18n.t("notif.reply"), spellcheck: "false" },
    }) as HTMLInputElement;
    const replyForm =
      replyAction === undefined
        ? null
        : h(
            "form",
            {
              class: "notif-reply",
              on: {
                submit: (event) => {
                  event.preventDefault();
                  const text = replyInput.value.trim();
                  if (text === "") return;
                  this.domicile.notifications.reply(item.id, text);
                  replyInput.value = "";
                },
              },
            },
            replyInput,
            h("button", {
              class: "text-button",
              text: this.i18n.t("notif.send"),
              attrs: { type: "submit" },
            }),
          );
    const card = h(
      "article",
      { class: `notification-card urgency-${this.notificationUrgency(item.urgency)}` },
      h(
        "div",
        { class: "notif-icon" },
        item.icon === undefined ? icon("bell", 18) : this.iconImage(item.icon, 18, "bell"),
      ),
      h(
        "div",
        { class: "notif-text" },
        h("div", { class: "notif-meta" }, h("b", { text: item.appName }), h("span", { text: new Date(item.time).toLocaleTimeString() })),
        h("h3", { text: item.summary }),
        item.body === "" ? null : h("p", { text: item.body }),
        item.clickable || actionButtons.length > 0
          ? h(
              "div",
              { class: "notif-actions" },
              item.clickable
                ? h("button", {
                    class: "text-button",
                    text: this.i18n.t("notif.default"),
                    on: { click: () => this.domicile.notifications.invoke(item.id, "default") },
                  })
                : null,
              ...actionButtons.map((action) =>
                h("button", {
                  class: "text-button",
                  text: action.label,
                  on: { click: () => this.domicile.notifications.invoke(item.id, action.key) },
                }),
              ),
            )
          : null,
        replyForm,
      ),
      h(
        "button",
        {
          class: "notif-dismiss",
          attrs: { "aria-label": this.i18n.t("notif.dismiss"), title: this.i18n.t("notif.dismiss") },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
          on: { click: () => this.domicile.notifications.dismiss([item.id]) },
        },
      ),
    );
    card.addEventListener("click", (event) => {
      if ((event.target as Element).closest("button, input, form") !== null) return;
      if (!item.clickable) return;
      this.domicile.notifications.invoke(item.id, "default");
    });
    return card;
  }

  private isoDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  private calendarContent(): HTMLElement {
    const root = h("div", { class: "calendar" });
    const step = this.calendarYear ? 12 : 1;
    const header = h(
      "div",
      { class: "calendar-head" },
      h(
        "button",
        {
          class: "calendar-nav",
          attrs: { "aria-label": "Previous" },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6"/></svg>',
          on: {
            click: () => {
              this.calendarCursor = new Date(
                this.calendarCursor.getFullYear(),
                this.calendarCursor.getMonth() - step,
                1,
              );
              this.renderPopover();
            },
          },
        },
      ),
      h(
        "button",
        {
          class: "calendar-title",
          text: this.calendarYear
            ? String(this.calendarCursor.getFullYear())
            : `${this.i18n.months()[this.calendarCursor.getMonth()]} ${this.calendarCursor.getFullYear()}`,
          on: {
            click: () => {
              this.calendarYear = !this.calendarYear;
              this.renderPopover();
            },
          },
        },
      ),
      h(
        "button",
        {
          class: "calendar-nav",
          attrs: { "aria-label": "Next" },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>',
          on: {
            click: () => {
              this.calendarCursor = new Date(
                this.calendarCursor.getFullYear(),
                this.calendarCursor.getMonth() + step,
                1,
              );
              this.renderPopover();
            },
          },
        },
      ),
    );
    root.append(header);
    const views = h(
      "div",
      { class: "calendar-views" },
      ...(["month", "week", "day"] as const).map((view) =>
        h("button", {
          class: `calendar-view ${this.calendarView === view && !this.calendarYear ? "active" : ""}`,
          text: this.i18n.t(`calendar.${view}`),
          on: {
            click: () => {
              this.calendarView = view;
              this.calendarYear = false;
              this.renderPopover();
            },
          },
        }),
      ),
    );
    root.append(views);
    if (this.calendarYear) {
      const months = h("div", { class: "calendar-year-grid" });
      this.i18n.months().forEach((month, index) => {
        months.append(
          h("button", {
            class: `calendar-month ${index === this.calendarCursor.getMonth() ? "current" : ""}`,
            text: month,
            on: {
              click: () => {
                this.calendarCursor = new Date(this.calendarCursor.getFullYear(), index, 1);
                this.calendarYear = false;
                this.renderPopover();
              },
            },
          }),
        );
      });
      root.append(months);
    } else if (this.calendarView === "week") {
      const base = new Date(this.calendarCursor);
      const offset = (base.getDay() + 6) % 7;
      const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offset);
      const events = this.settings.get().calendarEvents;
      const week = h("div", { class: "calendar-week" });
      for (let index = 0; index < 7; index += 1) {
        const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
        const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
        const dayEvents = events.filter((event) => event.date === iso);
        week.append(
          h(
            "div",
            { class: `calendar-week-day ${iso === this.isoDate(new Date()) ? "today" : ""}` },
            h("b", { text: this.i18n.weekdays()[index] ?? "" }),
            h("span", { text: String(day.getDate()) }),
            ...dayEvents.slice(0, 3).map((event) => h("small", { text: event.title })),
          ),
        );
      }
      root.append(week);
    } else if (this.calendarView === "day") {
      const iso = this.isoDate(this.calendarCursor);
      const events = this.settings.get().calendarEvents.filter((event) => event.date === iso);
      root.append(
        h(
          "div",
          { class: "calendar-day-view" },
          h("b", { text: iso }),
          ...(events.length === 0
            ? [h("p", { class: "empty", text: this.i18n.t("notif.empty") })]
            : events.map((event) => h("div", { class: "calendar-event" }, h("span", { text: event.title })))),
        ),
      );
    } else {
      const grid = h("div", { class: "calendar-grid" });
      const weekdays = this.i18n.weekdays();
      if (this.settings.get().weekStart === "sunday") weekdays.push(weekdays.shift() ?? "Sun");
      for (const day of weekdays) grid.append(h("span", { class: "calendar-weekday", text: day }));
      const first = new Date(this.calendarCursor.getFullYear(), this.calendarCursor.getMonth(), 1);
      const days = new Date(this.calendarCursor.getFullYear(), this.calendarCursor.getMonth() + 1, 0).getDate();
      const offset =
        this.settings.get().weekStart === "sunday"
          ? first.getDay()
          : (first.getDay() + 6) % 7;
      for (let index = 0; index < offset; index += 1) grid.append(h("span", { class: "calendar-day blank" }));
      const today = new Date();
      const events = this.settings.get().calendarEvents;
      for (let day = 1; day <= days; day += 1) {
        const dayDate = `${this.calendarCursor.getFullYear()}-${String(this.calendarCursor.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const isToday =
          today.getDate() === day &&
          today.getMonth() === this.calendarCursor.getMonth() &&
          today.getFullYear() === this.calendarCursor.getFullYear();
        const hasEvent = events.some((event) => event.date === dayDate);
        grid.append(
          h("span", {
            class: `calendar-day ${isToday ? "today" : ""} ${hasEvent ? "has-event" : ""}`,
            attrs: { title: hasEvent ? events.filter((event) => event.date === dayDate).map((event) => event.title).join(", ") : "" },
            text: String(day),
          }),
        );
      }
      root.append(grid);
      const monthPrefix = `${this.calendarCursor.getFullYear()}-${String(this.calendarCursor.getMonth() + 1).padStart(2, "0")}`;
      const monthEvents = events.filter((event) => event.date.startsWith(monthPrefix));
      if (monthEvents.length > 0) {
        root.append(
          h(
            "div",
            { class: "calendar-events" },
            ...monthEvents.map((event) =>
              h(
                "div",
                { class: "calendar-event" },
                h("b", { text: event.date.slice(8) }),
                h("span", { text: event.title }),
                h(
                  "button",
                  {
                    class: "icon-button",
                    attrs: { title: this.i18n.t("custom.ruleRemove") },
                    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
                    on: {
                      click: (clickEvent) => {
                        clickEvent.preventDefault();
                        clickEvent.stopPropagation();
                        // A re-render puts the next event under the pointer.
                        // One physical click (or a double click) must delete
                        // one event, never the row that replaced it.
                        const now = Date.now();
                        if (now - this.calendarDeleteAt < 300) return;
                        this.calendarDeleteAt = now;
                        const events = this.settings.get().calendarEvents;
                        // Remove only the clicked row: two events can share a
                        // date and title.
                        const next = events.filter((item) => item !== event);
                        if (next.length === events.length) return;
                        this.settings.set({ calendarEvents: next });
                        this.renderPopover();
                      },
                    },
                  },
                ),
              ),
            ),
          ),
        );
      }
      const dateInput = h("input", {
        class: "calendar-date",
        attrs: { type: "date", value: `${monthPrefix}-${String(today.getDate()).padStart(2, "0")}` },
      }) as HTMLInputElement;
      const titleInput = h("input", {
        class: "calendar-input",
        attrs: { type: "text", placeholder: this.i18n.t("calendar.event") },
      }) as HTMLInputElement;
      root.append(
        h(
          "div",
          { class: "calendar-add" },
          dateInput,
          titleInput,
          h("button", {
            class: "text-button",
            text: this.i18n.t("calendar.add"),
            on: {
              click: () => {
                const title = titleInput.value.trim();
                if (title === "" || dateInput.value === "") return;
                this.settings.set({
                  calendarEvents: [...this.settings.get().calendarEvents, { date: dateInput.value, title }],
                });
                this.renderPopover();
              },
            },
          }),
        ),
      );
    }
    root.append(
      h(
        "div",
        { class: "calendar-footer" },
        h("span", { text: formatDate(new Date(), this.settings.get().language) }),
        h(
          "button",
          {
            class: "text-button",
            text: this.i18n.t("calendar.today"),
            on: {
              click: () => {
                this.calendarCursor = new Date();
                this.calendarYear = false;
                this.renderPopover();
              },
            },
          },
        ),
      ),
    );
    return root;
  }

  private settingsContent(): HTMLElement {
    const settings = this.settings.get();
    const root = h("div", { class: "settings-content" });
    root.append(
      this.settingRow(
        this.i18n.t("settings.language"),
        this.select(
          [
            ["ru", "Русский"],
            ["en", "English"],
          ],
          settings.language,
          (value) => this.settings.set({ language: value as Lang }),
        ),
      ),
      this.settingRow(
        this.i18n.t("settings.accent"),
        this.color(settings.accent, (value) => this.settings.set({ accent: value })),
      ),
      this.settingRow(
        this.i18n.t("settings.wallpaper"),
        this.select(
          [
            ["start", "Infinity Start"],
            ["aurora", "Aurora"],
            ["midnight", "Midnight"],
            ["graphite", "Graphite"],
            ["ocean", "Ocean"],
          ],
          settings.wallpaper,
          (value) =>
            this.settings.set({
              wallpaper: value as Settings["wallpaper"],
              wallpaperMode: "builtin",
              wallpaperCustom: true,
            }),
        ),
      ),
      this.settingRow(
        this.i18n.t("settings.dock"),
        this.select(
          [
            ["bottom", this.i18n.t("settings.dockBottom")],
            ["left", this.i18n.t("settings.dockLeft")],
            ["off", this.i18n.t("settings.dockOff")],
          ],
          settings.dock,
          (value) => this.settings.set({ dock: value as Settings["dock"] }),
        ),
      ),
      this.settingRow(
        this.i18n.t("settings.gaps"),
        this.range(settings.gaps, 0, 48, (value) => this.settings.set({ gaps: value })),
      ),
      this.settingRow(
        this.i18n.t("settings.workspaces"),
        this.range(settings.workspaces, 1, 9, (value) => this.settings.set({ workspaces: Math.round(value) })),
      ),
      this.settingRow(
        this.i18n.t("settings.panelOpacity"),
        this.range(Math.round(settings.panelOpacity * 100), 0, 100, (value) =>
          this.settings.set({ panelOpacity: value / 100 }),
        ),
      ),
      this.settingRow(
        this.i18n.t("custom.panelLiquidGlass"),
        this.checkbox(settings.panelLiquidGlass, (value) =>
          this.settings.set({ panelLiquidGlass: value }),
        ),
      ),
      this.settingRow(
        this.i18n.t("settings.dockSize"),
        this.range(settings.dockSize, 40, 80, (value) => this.settings.set({ dockSize: value })),
      ),
      this.settingRow(
        this.i18n.t("settings.clockSeconds"),
        this.checkbox(settings.clockSeconds, (value) => this.settings.set({ clockSeconds: value })),
      ),
      this.settingRow(
        this.i18n.t("settings.animations"),
        this.checkbox(settings.animations, (value) => this.settings.set({ animations: value })),
      ),
    );
    root.append(
      h("p", { class: "settings-note", text: this.i18n.t("settings.storage") }),
      h("h3", { class: "settings-about-title", text: this.i18n.t("settings.about") }),
      h("p", { class: "settings-about", text: this.i18n.t("settings.aboutText") }),
      h(
        "div",
        { class: "settings-footer" },
        h(
          "button",
          {
            class: "text-button",
            text: this.i18n.t("settings.reset"),
            on: {
              click: () => {
                this.settings.set({
                  ...DEFAULT_SETTINGS,
                  pinned: [...DEFAULT_SETTINGS.pinned],
                });
                this.renderPopover();
              },
            },
          },
        ),
        h(
          "button",
          {
            class: "primary-button",
            text: this.i18n.t("settings.close"),
            on: { click: () => this.closePopover() },
          },
        ),
      ),
    );
    return root;
  }

  private settingRow(label: string, control: HTMLElement): HTMLElement {
    return h("label", { class: "setting-row" }, h("span", { text: label }), control);
  }

  private select(
    options: readonly [string, string][],
    value: string,
    onChange: (value: string) => void,
  ): HTMLElement {
    const select = h("select", { class: "select" }) as HTMLSelectElement;
    for (const [optionValue, label] of options) {
      const option = h("option", { text: label, attrs: { value: optionValue } }) as HTMLOptionElement;
      if (optionValue === value) option.selected = true;
      select.append(option);
    }
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  private color(value: string, onChange: (value: string) => void): HTMLElement {
    const input = h("input", {
      class: "color-input",
      attrs: { type: "color", value },
    }) as HTMLInputElement;
    input.addEventListener("input", () => onChange(input.value));
    return input;
  }

  private range(
    value: number,
    min: number,
    max: number,
    onChange: (value: number) => void,
  ): HTMLElement {
    const input = h("input", {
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

  private checkbox(value: boolean, onChange: (value: boolean) => void): HTMLElement {
    const input = h("input", {
      class: "checkbox",
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    input.checked = value;
    input.addEventListener("change", () => onChange(input.checked));
    return input;
  }

  private powerContent(): HTMLElement {
    const action = (iconName: string, label: string, command: string[] | (() => void), danger = false): HTMLElement =>
      h(
        "button",
        {
          class: `power-action ${danger ? "danger" : ""}`,
          on: {
            click: () => {
              this.closePopover();
              if (typeof command === "function") command();
              else {
                try {
                  this.domicile.processes.launch(command);
                } catch (error) {
                  console.error("infinity-domicile: power action failed", error);
                }
              }
            },
          },
        },
        icon(iconName, 22),
        h("span", { text: label }),
      );
    return h(
      "div",
      { class: "power-content" },
      h("p", { class: "power-subtitle", text: this.i18n.t("power.subtitle") }),
      action("lock", this.i18n.t("power.lock"), () => this.domicile.session.lock()),
      action("moon", this.i18n.t("power.suspend"), () =>
        void this.confirmPower("power.suspend", "power.suspendConfirm", ["systemctl", "suspend"]),
      ),
      action("logout", this.i18n.t("power.logout"), () =>
        void this.confirmPower("power.logout", "power.logoutConfirm", ["domicile", "log-out"]),
      ),
      action("restart", this.i18n.t("power.restart"), () =>
        void this.confirmPower("power.restart", "power.restartConfirm", ["domicile", "reboot"]),
      ),
      action("shutdown", this.i18n.t("power.shutdown"), () =>
        void this.confirmPower("power.shutdown", "power.shutdownConfirm", ["domicile", "power-off"]),
      ),
    );
  }

  private async confirmPower(titleKey: string, messageKey: string, argv: string[]): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.i18n.t(titleKey),
      message: this.i18n.t(messageKey),
      confirmText: this.i18n.t(titleKey),
      cancelText: this.i18n.t("power.cancel"),
      danger: titleKey !== "power.suspend",
    });
    if (!confirmed) return;
    try {
      this.domicile.processes.launch(argv);
    } catch (error) {
      console.error("infinity-domicile: power action failed", error);
    }
  }

  private trayContent(): HTMLElement {
    const items = this.domicile.tray.items ?? [];
    const root = h("div", { class: "tray-content" });
    if (items.length === 0) {
      root.append(h("p", { class: "empty", text: this.i18n.t("tray.empty") }));
      root.append(h("p", { class: "tray-hint", text: this.i18n.t("tray.hint") }));
      return root;
    }
    for (const item of items) {
      const button = h(
        "button",
        {
          class: "tray-row",
          attrs: { title: item.title },
          on: {
            click: () => {
              this.domicile.tray.activate(
                item.id,
                item.itemIsMenu === true ? "context" : "primary",
              );
              this.closePopover();
            },
            contextmenu: (event) => {
              event.preventDefault();
              this.domicile.tray.activate(item.id, "context");
            },
          },
        },
        item.icon === undefined
          ? h("span", { class: "tray-row-icon" }, icon("dot", 18))
          : this.iconImage(item.icon, 16, "dot", "tray-row-icon"),
        h("span", { text: item.title }),
      );
      root.append(button);
    }
    return root;
  }

  private networkContent(): HTMLElement {
    const online = this.status.network !== "";
    const wifi = this.status.wifi;
    const title = !online
      ? this.i18n.t("status.offline")
      : wifi
        ? this.i18n.t("status.wifi", { name: this.status.network })
        : `${this.i18n.t("status.ethernet")}: ${this.status.network}`;
    const root = h("div", { class: "network-content" });
    const wifiList = h("div", { class: "network-wifi-list" });
    const scan = h("button", {
      class: "secondary-button network-scan",
      text: this.i18n.t("network.scan"),
      attrs: { type: "button" },
      on: { click: () => void this.fillWifiNetworks(wifiList, true) },
    });
    const radioLabel = h("span", { text: this.i18n.t("control.wifi") });
    const radioButton = h(
      "button",
      {
        class: "wide-button",
        on: { click: () => void this.toggleWifiRadio() },
      },
      icon("wifi", 17),
      radioLabel,
    );
    void this.runText(["nmcli", "radio", "wifi"], 5).then((raw) => {
      if (!radioButton.isConnected) return;
      const on = raw.trim() === "enabled";
      radioLabel.textContent = `${this.i18n.t("control.wifi")}: ${on ? this.i18n.t("control.on") : this.i18n.t("control.off")}`;
    });
    root.append(
      h(
        "div",
        { class: "network-state" },
        h("span", { class: "network-icon" }, icon(!online ? "wifiOff" : wifi ? "wifi" : "ethernet", 28)),
        h(
          "div",
          {},
          h("b", { text: title }),
          h("small", { text: wifi ? this.i18n.t("control.wifi") : this.i18n.t("status.ethernet") }),
        ),
      ),
      h(
        "div",
        { class: "network-wifi-head" },
        h("b", { text: this.i18n.t("network.available") }),
        scan,
      ),
      wifiList,
      radioButton,
      h(
        "button",
        {
          class: "wide-button",
          on: {
            click: () => {
              this.closePopover();
              this.systemSettings.open("network");
            },
          },
        },
        icon("settings", 17),
        h("span", { text: this.i18n.t("panel.network") }),
      ),
    );
    void this.fillWifiNetworks(wifiList, false);
    return root;
  }

  private async toggleWifiRadio(): Promise<void> {
    const raw = (await this.runText(["nmcli", "radio", "wifi"], 5)).trim();
    const on = raw === "enabled";
    if (!on) await this.runText(["rfkill", "unblock", "wifi"], 5);
    await this.runText(["nmcli", "radio", "wifi", on ? "off" : "on"], 8);
    this.status.wifiRadio = !on;
    if (on) {
      // Radio off: the old SSID must disappear immediately.
      this.status.wifi = false;
      this.status.network = "";
      this.applyStatusUi();
    }
    await this.refreshStatus();
    this.renderPopoverIfOpen();
  }

  private async refreshWifiRadio(): Promise<void> {
    const raw = (await this.runText(["nmcli", "radio", "wifi"], 5)).trim();
    if (raw === "enabled" || raw === "disabled") {
      this.status.wifiRadio = raw === "enabled";
    }
  }

  private async fillWifiNetworks(list: HTMLElement, rescan = false): Promise<void> {
    const token = ++this.wifiFillToken;
    const radio = (await this.runText(["nmcli", "radio", "wifi"], 5)).trim();
    if (token !== this.wifiFillToken) return;
    if (radio !== "enabled") {
      if (list.isConnected) {
        list.replaceChildren(h("p", { class: "empty", text: this.i18n.t("network.wifiOff") }));
      }
      return;
    }
    if (list.isConnected) {
      list.replaceChildren(h("p", { class: "empty", text: this.i18n.t("network.scanning") }));
    }
    const devices = await this.runText(
      ["nmcli", "-t", "-f", "DEVICE,TYPE", "device", "status"],
      6,
    );
    if (token !== this.wifiFillToken) return;
    if (!/(^|\n)[^:\n]*:wifi(\n|$)/.test(devices)) {
      if (list.isConnected) {
        list.replaceChildren(h("p", { class: "empty", text: this.i18n.t("network.noAdapter") }));
      }
      return;
    }
    const argv = [
      "nmcli",
      "-t",
      "-f",
      "IN-USE,SSID,SIGNAL,SECURITY",
      "device",
      "wifi",
      "list",
      // Opening the panel must not start a scan: repeated scans interrupt
      // some adapters and drop the active connection.  Only the explicit
      // "Scan" button (rescan = true) asks NetworkManager for a fresh scan.
      "--rescan",
      rescan ? "yes" : "no",
    ];
    const raw = await this.runText(argv, rescan ? 20 : 8);
    if (!list.isConnected || token !== this.wifiFillToken) return;
    const networks = parseWifiList(raw, true);
    // The active AP can be absent from an old scan cache; keep it visible and
    // marked as connected instead of showing an empty list.
    const activeRaw = await this.runText(
      ["nmcli", "-t", "-f", "ACTIVE,SSID", "dev", "wifi", "--rescan", "no"],
      6,
    );
    if (token !== this.wifiFillToken) return;
    let activeSsid = "";
    for (const line of activeRaw.split("\n")) {
      const fields = nmcliFields(line);
      if ((fields[0] === "yes" || fields[0] === "*") && (fields[1] ?? "") !== "") {
        activeSsid = fields[1] ?? "";
        break;
      }
    }
    if (activeSsid !== "" && !networks.some((network) => network.ssid === activeSsid)) {
      networks.unshift({ ssid: activeSsid, signal: 100, security: "", active: true });
    }
    if (networks.length === 0) {
      list.replaceChildren(
        h("p", { class: "empty", text: this.i18n.t("network.noNetworks") }),
        h(
          "button",
          {
            class: "secondary-button",
            text: this.i18n.t("network.scan"),
            attrs: { type: "button" },
            on: { click: () => void this.fillWifiNetworks(list, true) },
          },
        ),
      );
      return;
    }
    list.replaceChildren(
      ...networks.slice(0, 16).map((network) =>
        h(
          "button",
          {
            class: `network-wifi-row${network.active ? " active" : ""}`,
            attrs: { type: "button" },
            on: {
              click: () => {
                if (network.active) {
                  this.closePopover();
                  return;
                }
                void this.connectWifiFromPanel(network.ssid, network.security);
              },
            },
          },
          icon(network.active ? "check" : wifiNeedsPassword(network.security) ? "lock" : "wifi", 16),
          h("span", { class: "network-wifi-name", text: network.ssid }),
          h("small", { text: `${network.signal}%` }),
        ),
      ),
    );
  }

  private async connectWifiFromPanel(ssid: string, security: string): Promise<void> {
    let password = "";
    if (wifiNeedsPassword(security)) {
      const answer = await this.modal.prompt({
        title: this.i18n.t("network.passwordTitle"),
        message: this.i18n.t("network.passwordMessage", { name: ssid }),
        placeholder: this.i18n.t("network.password"),
        password: true,
        confirmText: this.i18n.t("network.connect"),
        cancelText: this.i18n.t("common.cancel"),
      });
      if (answer === null) return;
      password = answer;
    }
    const argv = ["nmcli", "device", "wifi", "connect", ssid];
    if (password !== "") argv.push("password", password);
    const result = await this.runText([
      "sh",
      "-c",
      `${argv.map((part) => shellQuote(part)).join(" ")} 2>&1`,
    ], 30);
    let connected = false;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const raw = await this.runText(
        ["nmcli", "-t", "-f", "ACTIVE,SSID", "device", "wifi", "--rescan", "no"],
        5,
      );
      if (wifiIsConnected(raw, ssid)) {
        connected = true;
        break;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    }
    if (connected) {
      // The monitor panel can lag by a poll interval; update the header and
      // panel immediately so the successful connection is never shown as
      // offline after the password dialog closes.
      this.status.wifi = true;
      this.status.network = ssid;
      this.applyStatusUi();
      this.showNotice(this.i18n.t("network.connected", { name: ssid }));
    } else if (/secrets|password|psk|802-11-wireless-security/i.test(result)) {
      this.showNotice(this.i18n.t("network.wrongPassword"));
    } else {
      this.showNotice(this.i18n.t("network.connectFailed", { name: ssid }));
    }
    await this.refreshStatus();
    this.renderPopoverIfOpen();
  }

  private clipboardContent(): HTMLElement {
    const entries = this.domicile.clipboard.entries ?? [];
    const root = h("div", { class: "clipboard-content" });
    if (entries.length === 0) {
      root.append(h("p", { class: "empty", text: this.i18n.t("clipboard.empty") }));
      return root;
    }
    const list = h("div", { class: "clipboard-list" });
    for (const entry of entries) {
      const thumbnail = entry.thumbnail;
      list.append(
        h(
          "button",
          {
            class: "clipboard-row",
            attrs: { type: "button", title: entry.preview },
            on: {
              click: () => {
                this.domicile.clipboard.copy(entry.id);
                this.showNotice(this.i18n.t("clipboard.copied"));
                this.closePopover();
              },
            },
          },
          entry.image && thumbnail !== undefined && thumbnail.startsWith("data:")
            ? h("img", { class: "clipboard-thumb", attrs: { src: thumbnail, alt: "" } })
            : h("span", { class: "clipboard-icon" }, icon(entry.image ? "file" : "clipboard", 16)),
          h("span", {
            class: "clipboard-preview",
            text: entry.image ? this.i18n.t("clipboard.image") : entry.preview,
          }),
        ),
      );
    }
    root.append(list, h("p", { class: "clipboard-hint", text: this.i18n.t("clipboard.hint") }));
    return root;
  }

  private volumeContent(): HTMLElement {
    const root = h("div", { class: "volume-content" });
    root.append(
      this.slider("volume", this.i18n.t("control.volume"), this.status.muted ? 0 : this.status.volume, (value) =>
        this.setVolume(value),
      ),
      h(
        "button",
        {
          class: "wide-button",
          on: { click: () => this.toggleMute() },
        },
        icon(this.status.muted ? "volumeMuted" : "volume", 17),
        h("span", {
          text: this.status.muted ? this.i18n.t("osd.muted") : this.i18n.t("status.volume", { percent: this.status.volume }),
        }),
      ),
    );
    return root;
  }

  private batteryContent(): HTMLElement {
    const root = h("div", { class: `battery-popover ${this.batteryExpanded ? "expanded" : ""}` });
    const details = this.batteryDetails;
    const hours = this.i18n.t("battery.hoursShort");
    const minutes = this.i18n.t("battery.minutesShort");
    const days = this.i18n.t("battery.daysShort");
    const duration = (seconds: number | undefined): string =>
      formatDuration(seconds, hours, minutes, days);
    if (details === undefined) {
      root.append(h("p", { class: "battery-empty", text: this.i18n.t("battery.noBattery") }));
      return root;
    }
    const status =
      details.charging
        ? details.status === "Full"
          ? this.i18n.t("battery.full")
          : this.i18n.t("battery.charging")
        : details.status === "Discharging"
          ? this.i18n.t("battery.discharging")
          : details.status || this.i18n.t("battery.unknown");
    root.append(
      h(
        "div",
        { class: "battery-hero" },
        batteryGauge(details.percent, details.charging),
        h(
          "div",
          { class: "battery-hero-copy" },
          h("strong", { text: `${Math.round(details.percent)}%` }),
          h("span", { text: status }),
        ),
      ),
    );
    const grid = h("div", { class: "battery-stats" });
    const stat = (label: string, value: string): void => {
      grid.append(
        h(
          "div",
          { class: "battery-stat" },
          h("span", { text: label }),
          h("strong", { text: value }),
        ),
      );
    };
    stat(
      details.charging ? this.i18n.t("battery.fullIn") : this.i18n.t("battery.remaining"),
      duration(details.charging ? details.timeToFull : details.timeToEmpty),
    );
    stat(
      this.i18n.t("battery.power"),
      details.powerW !== undefined ? `${details.powerW.toFixed(1)} W` : "—",
    );
    stat(
      this.i18n.t("battery.health"),
      details.healthPercent !== undefined ? `${Math.round(details.healthPercent)}%` : "—",
    );
    stat(
      this.i18n.t("battery.cycles"),
      details.cycles !== undefined ? String(details.cycles) : "—",
    );
    stat(
      this.i18n.t("battery.voltage"),
      details.voltageV !== undefined ? `${details.voltageV.toFixed(2)} V` : "—",
    );
    stat(
      this.i18n.t("battery.temperature"),
      details.temperatureC !== undefined ? `${details.temperatureC.toFixed(1)} °C` : "—",
    );
    const capacity =
      details.energyFullWh !== undefined && details.energyDesignWh !== undefined
        ? `${details.energyFullWh.toFixed(1)} / ${details.energyDesignWh.toFixed(1)} Wh`
        : details.energyFullWh !== undefined
          ? `${details.energyFullWh.toFixed(1)} Wh`
          : "—";
    stat(this.i18n.t("battery.capacity"), capacity);
    if (details.model !== undefined) stat(this.i18n.t("battery.model"), details.model);
    if (details.vendor !== undefined) stat(this.i18n.t("battery.vendor"), details.vendor);
    if (this.batterySessionStart !== undefined) {
      stat(
        this.i18n.t("battery.session"),
        duration((Date.now() - this.batterySessionStart) / 1000),
      );
    }
    root.append(grid);

    const tabs = h("div", { class: "battery-tabs" });
    for (const range of ["24h", "7d", "30d"] as const) {
      tabs.append(
        h(
          "button",
          {
            class: `battery-tab ${this.batteryRange === range ? "active" : ""}`,
            attrs: { type: "button" },
            on: {
              click: () => {
                this.batteryRange = range;
                this.renderPopover();
              },
            },
          },
          h("span", {
            text: this.i18n.t(
              range === "24h"
                ? "battery.range24"
                : range === "7d"
                  ? "battery.range7"
                  : "battery.range30",
            ),
          }),
        ),
      );
    }
    root.append(tabs);

    const samples = this.batteryHistory.series(this.batteryRange);
    root.append(
      h(
        "div",
        { class: "battery-chart-block" },
        h(
          "div",
          { class: "battery-chart-head" },
          h("span", { text: this.i18n.t("battery.chargeHistory") }),
          h("small", { text: `${samples.length} ${this.i18n.t("battery.samples")}` }),
        ),
        h("div", {
          class: "battery-chart",
          html: batteryChartSvg(samples, "p", 320, 84, "#63e6a7"),
        }),
      ),
    );
    root.append(
      h(
        "div",
        { class: "battery-chart-block" },
        h(
          "div",
          { class: "battery-chart-head" },
          h("span", { text: this.i18n.t("battery.powerHistory") }),
        ),
        h("div", {
          class: "battery-chart",
          html: batteryChartSvg(samples, "w", 320, 64, "#e0b35a"),
        }),
      ),
    );

    const top = h(
      "div",
      { class: "battery-top" },
      h(
        "div",
        { class: "battery-chart-head" },
        h("span", { text: this.i18n.t("battery.top") }),
        h("small", { text: this.i18n.t("battery.topHint") }),
      ),
    );
    if (this.batteryTop.length === 0) {
      top.append(h("p", { class: "battery-empty", text: this.i18n.t("battery.topEmpty") }));
    } else {
      const list = h("ol", { class: "battery-top-list" });
      for (const item of this.batteryTop.slice(0, this.batteryExpanded ? 10 : 5)) {
        list.append(
          h(
            "li",
            {},
            h("span", { text: item.name }),
            h("strong", { text: `${item.cpu.toFixed(1)}%` }),
          ),
        );
      }
      top.append(list);
    }
    root.append(top);

    root.append(
      h(
        "div",
        { class: "battery-actions" },
        h(
          "button",
          {
            class: "battery-action",
            attrs: { type: "button" },
            on: { click: () => void this.refreshBatteryTop(true) },
          },
          h("span", { text: this.i18n.t("battery.refresh") }),
        ),
        h(
          "button",
          {
            class: "battery-action",
            attrs: { type: "button" },
            on: {
              click: () => {
                this.batteryExpanded = !this.batteryExpanded;
                this.renderPopover();
              },
            },
          },
          h("span", {
            text: this.i18n.t(this.batteryExpanded ? "battery.collapse" : "battery.expand"),
          }),
        ),
      ),
    );
    return root;
  }

  private async refreshBatteryTop(force = false): Promise<void> {
    if (!force && Date.now() - this.batteryTopAt < 30_000) return;
    const output = await this.runText([
      "ps",
      "-eo",
      "comm,pcpu",
      "--sort=-pcpu",
      "--no-headers",
    ]);
    const rows = output
      .split("\n")
      .map((line) => {
        const parts = line.trim().split(/\s+/);
        const cpu = Number(parts.pop());
        const name = parts.join(" ");
        return { name, cpu };
      })
      .filter((item) => item.name !== "" && Number.isFinite(item.cpu))
      .slice(0, 10);
    this.batteryTop = rows;
    this.batteryTopAt = Date.now();
    if (this.popover === "battery") this.renderPopover();
  }

  /** The capture fields are present in newer Domicile hosts than core.ts names. */
  private nativeCapture(): { screenshot?: () => Promise<unknown>; screenRecord?: () => Promise<unknown> } | undefined {
    return this.domicile.capture as
      | { screenshot?: () => Promise<unknown>; screenRecord?: () => Promise<unknown> }
      | undefined;
  }

  /**
   * Warn while a plain live boot keeps files in RAM.  The same check as
   * infinityos-persistence/infinityos-is-live: live session without a
   * cow_label/cow_device has no persistent partition.
   */
  private async livePersistenceWarning(): Promise<string> {
    const live = (await this.runText([
      "sh",
      "-c",
      'command -v infinityos-is-live >/dev/null 2>&1 && infinityos-is-live >/dev/null 2>&1 && ! grep -qs "cow_label=\\|cow_device=" /proc/cmdline && printf 1',
    ])).trim();
    if (live !== "1") return "";
    return this.i18n.language === "ru"
      ? "Live-сессия: файлы хранятся в RAM и исчезнут после перезагрузки. Подготовьте раздел INFINITYOS-PERSIST или скопируйте их на диск."
      : "Live session: files are kept in RAM and will be lost on reboot. Prepare an INFINITYOS-PERSIST partition or copy them to a disk.";
  }

  private async takeScreenshot(region: boolean): Promise<void> {
    if (region) {
      await this.captureForEditor(true);
      return;
    }
    const capture = this.nativeCapture();
    if (typeof capture?.screenshot === "function") {
      let kept: Record<string, unknown> = {};
      try {
        kept = recordOf(resultOr(await capture.screenshot(), {}));
      } catch (error) {
        this.showNotice(error instanceof Error ? error.message : this.i18n.t("screenshot.failed"));
        return;
      }
      if (Number(kept.kind) === 1) {
        this.showNotice(this.i18n.language === "ru"
          ? "Снимок скопирован в буфер обмена"
          : "Screenshot copied to the clipboard");
        return;
      }
      const path = textOf(kept.path);
      if (path === "") {
        this.showNotice(this.i18n.t("screenshot.failed"));
        return;
      }
      const warning = await this.livePersistenceWarning();
      this.showNotice(warning === ""
        ? this.i18n.t("screenshot.saved", { path })
        : `${this.i18n.t("screenshot.saved", { path })} ${warning}`);
      this.companionDesktop.emit("screenshot", { path });
      return;
    }
    // Older hosts: keep a grim fallback, but use the XDG Pictures folder and
    // verify the file is non-empty so a failed capture is visible.
    const script = 'd="$(xdg-user-dir PICTURES 2>/dev/null || printf \'%s\' "$HOME/Pictures")/Screenshots"; mkdir -p "$d"; f="$d/Screenshot_$(date +%Y-%m-%d_%H-%M-%S).png"; grim "$f" >/dev/null 2>&1 && [ -s "$f" ] && printf %s "$f"';
    const path = (await this.runText(["sh", "-c", script])).trim();
    if (path === "") {
      this.showNotice(this.i18n.t("screenshot.failed"));
      return;
    }
    const warning = await this.livePersistenceWarning();
    this.showNotice(warning === ""
      ? this.i18n.t("screenshot.saved", { path })
      : `${this.i18n.t("screenshot.saved", { path })} ${warning}`);
    this.companionDesktop.emit("screenshot", { path });
  }

  /**
   * Hide the Screenshots editor, capture the clean desktop and reopen the
   * editor with the new shot.  Used for both the full-frame and region
   * buttons so the editor never photographs itself.
   */
  private async captureForEditor(region: boolean): Promise<void> {
    const shotKey = "shell:native:screenshots";
    if (this.wm.windows.has(shotKey)) {
      this.wm.close(shotKey);
      await new Promise((resolve) => window.setTimeout(resolve, 260));
    }
    let name = "";
    const capture = this.nativeCapture();
    if (typeof capture?.screenshot === "function") {
      let kept: Record<string, unknown> = {};
      try {
        kept = recordOf(resultOr(await capture.screenshot(), {}));
      } catch (error) {
        this.showNotice(error instanceof Error ? error.message : this.i18n.t("screenshot.failed"));
        return;
      }
      if (Number(kept.kind) === 1) {
        this.showNotice(this.i18n.language === "ru"
          ? "Снимок скопирован в буфер обмена"
          : "Screenshot copied to the clipboard");
        return;
      }
      const path = textOf(kept.path);
      name = path.split(/[\\/]/).pop() ?? "";
    } else {
      const script = 'd="$(xdg-user-dir PICTURES 2>/dev/null || printf \'%s\' "$HOME/Pictures")/Screenshots"; mkdir -p "$d"; f="$d/shot_$(date +%Y-%m-%d_%H-%M-%S_%3N).png"; grim "$f" >/dev/null 2>&1 && [ -s "$f" ] && basename "$f"';
      name = (await this.runText(["sh", "-c", script])).trim();
    }
    if (name === "") {
      this.showNotice(this.i18n.t("screenshot.failed"));
      return;
    }
    const page = LEGACY_PAGE_APPS.find((entry) => entry.name === "screenshots");
    if (page === undefined) {
      this.showNotice(this.i18n.t("screenshot.failed"));
      return;
    }
    const query = `?shot=${encodeURIComponent(name)}${region ? "&mode=crop" : ""}`;
    this.openLegacyPage(page, query);
    this.showNotice(
      region
        ? (this.i18n.language === "ru"
          ? "Выделите область и нажмите Enter"
          : "Select a region and press Enter")
        : (this.i18n.language === "ru"
          ? "Снимок готов"
          : "Screenshot ready"),
    );
  }

  private async toggleRecording(): Promise<void> {
    const capture = this.nativeCapture();
    if (typeof capture?.screenRecord === "function") {
      if (this.recordingPid !== null) {
        this.showNotice(this.i18n.language === "ru"
          ? "Остановите запись на панели Domicile"
          : "Stop the recording from the Domicile recorder toolbar");
        return;
      }
      this.recordingPid = 1;
      this.recordingPath = "";
      this.recordingPaused = false;
      this.renderPanels();
      if (this.popover === "control") this.renderPopover();
      let path = "";
      try {
        path = resultOr(await capture.screenRecord(), "");
      } catch (error) {
        this.showNotice(error instanceof Error ? error.message : this.i18n.t("record.failed"));
      }
      this.recordingPid = null;
      this.recordingPath = path;
      this.recordingPaused = false;
      this.renderPanels();
      if (this.popover === "control") this.renderPopover();
      if (path === "") {
        this.showNotice(this.i18n.t("record.failed"));
        return;
      }
      const warning = await this.livePersistenceWarning();
      this.showNotice(warning === ""
        ? this.i18n.t("record.stopped", { path })
        : `${this.i18n.t("record.stopped", { path })} ${warning}`);
      this.companionDesktop.emit("record:stop", { path });
      return;
    }

    if (this.recordingPid !== null) {
      const api = this.legacyClient();
      const result = await api.post<Record<string, unknown>>("/api/record/stop", {});
      const recording = recordOf(recordOf(result.value).recording);
      const bytes = Number(recording.bytes ?? 0);
      const path = textOf(recordOf(result.value).path) || textOf(recording.path) || this.recordingPath;
      this.recordingPid = null;
      this.recordingPath = "";
      this.recordingPaused = false;
      this.renderPanels();
      if (this.popover === "control") this.renderPopover();
      if (!result.ok || bytes <= 0 || path === "") {
        this.showNotice(result.error || this.i18n.t("record.failed"));
        return;
      }
      this.showNotice(this.i18n.t("record.stopped", { path }));
      this.companionDesktop.emit("record:stop", { path });
      return;
    }
    const api = this.legacyClient();
    const result = await api.post<Record<string, unknown>>("/api/record/start", {
      kind: this.recordingKind,
      audio: this.recordingAudio,
    });
    const payload = recordOf(result.value);
    const recording = recordOf(payload.recording);
    const active = payload.active === true || recording.active === true;
    const path = textOf(payload.path) || textOf(recording.path);
    if (!result.ok || !active) {
      this.showNotice(textOf(payload.error) || result.error || this.i18n.t("record.failed"));
      return;
    }
    this.recordingPid = 1;
    this.recordingPath = path;
    this.recordingPaused = false;
    const warning = await this.livePersistenceWarning();
    this.showNotice(warning === ""
      ? this.i18n.t("record.started", { path })
      : `${this.i18n.t("record.started", { path })} ${warning}`);
    this.companionDesktop.emit("record:start", { path });
    this.renderPanels();
    if (this.popover === "control") this.renderPopover();
  }

  private async toggleRecordingPause(): Promise<void> {
    if (this.recordingPid === null) return;
    if (typeof this.nativeCapture()?.screenRecord === "function") {
      this.showNotice(this.i18n.language === "ru"
        ? "Пауза доступна на панели Domicile"
        : "Pause is available in the Domicile recorder toolbar");
      return;
    }
    const api = this.legacyClient();
    const result = await api.post<Record<string, unknown>>(
      this.recordingPaused ? "/api/record/resume" : "/api/record/pause", {});
    if (!result.ok) {
      this.showNotice(result.error);
      return;
    }
    this.recordingPaused = !this.recordingPaused;
    this.showNotice(this.i18n.t(this.recordingPaused ? "record.paused" : "record.resumed"));
    this.renderPanels();
    if (this.popover === "control") this.renderPopover();
  }

  /* ------------------------------------------------------------------ */
  /* On-screen keyboard                                                  */
  /* ------------------------------------------------------------------ */

  private toggleOnScreenKeyboard(): void {
    this.oskOpen = !this.oskOpen;
    if (!this.oskOpen) {
      this.oskEl?.remove();
      this.oskEl = null;
      return;
    }
    this.oskTargetKey = this.wm.focusedKey;
    this.oskShift = false;
    this.oskCtrl = false;
    this.oskAlt = false;
    this.renderOnScreenKeyboard();
  }

  private renderOnScreenKeyboard(): void {
    this.oskEl?.remove();
    this.oskEl = null;
    if (!this.oskOpen) return;
    type OskKey =
      | string
      | {
          label: string;
          key?: string;
          text?: string;
          modifier?: "shift" | "ctrl" | "alt";
          wide?: boolean;
          accent?: boolean;
        };
    const shifted: Record<string, string> = {
      "1": "!",
      "2": "@",
      "3": "#",
      "4": "$",
      "5": "%",
      "6": "^",
      "7": "&",
      "8": "*",
      "9": "(",
      "0": ")",
      "-": "_",
      "=": "+",
      "[": "{",
      "]": "}",
      "\\": "|",
      ";": ":",
      "'": "\"",
      ",": "<",
      ".": ">",
      "/": "?",
      "`": "~",
    };
    const named: Record<string, string> = {
      Esc: "Escape",
      Tab: "Tab",
      Enter: "Return",
      Backspace: "BackSpace",
      Caps: "Caps_Lock",
    };
    const rows: OskKey[][] = [
      [
        "Esc",
        "1",
        "2",
        "3",
        "4",
        "5",
        "6",
        "7",
        "8",
        "9",
        "0",
        "-",
        "=",
        { label: "⌫", key: "BackSpace", wide: true },
      ],
      [
        { label: this.i18n.t("osk.tab"), key: "Tab", wide: true },
        "q",
        "w",
        "e",
        "r",
        "t",
        "y",
        "u",
        "i",
        "o",
        "p",
        "[",
        "]",
        "\\",
      ],
      [
        { label: this.i18n.t("osk.caps"), key: "Caps_Lock", wide: true },
        "a",
        "s",
        "d",
        "f",
        "g",
        "h",
        "j",
        "k",
        "l",
        ";",
        "'",
        { label: this.i18n.t("osk.enter"), key: "Return", wide: true, accent: true },
      ],
      [
        { label: this.i18n.t("osk.shift"), modifier: "shift", wide: true },
        "z",
        "x",
        "c",
        "v",
        "b",
        "n",
        "m",
        ",",
        ".",
        "/",
        { label: this.i18n.t("osk.shift"), modifier: "shift", wide: true },
      ],
      [
        { label: this.i18n.t("osk.ctrl"), modifier: "ctrl", wide: true },
        { label: this.i18n.t("osk.alt"), modifier: "alt", wide: true },
        { label: this.i18n.t("osk.space"), text: " ", wide: true },
        { label: "←", key: "Left" },
        { label: "↑", key: "Up" },
        { label: "↓", key: "Down" },
        { label: "→", key: "Right" },
      ],
    ];
    const keys = h("div", { class: "osk-keys" });
    for (const row of rows) {
      const rowEl = h("div", { class: "osk-row" });
      for (const item of row) {
        const spec = typeof item === "string" ? { label: item } : item;
        const active =
          spec.modifier === "shift"
            ? this.oskShift
            : spec.modifier === "ctrl"
              ? this.oskCtrl
              : spec.modifier === "alt"
                ? this.oskAlt
                : false;
        const classes = ["osk-key"];
        if (spec.wide === true) classes.push("wide");
        if (spec.accent === true) classes.push("accent");
        if (active) classes.push("active");
        const button = h("button", {
          class: classes.join(" "),
          attrs: { type: "button", "aria-label": spec.label },
          on: {
            click: (event) => {
              event.preventDefault();
              if (spec.modifier !== undefined) {
                if (spec.modifier === "shift") this.oskShift = !this.oskShift;
                else if (spec.modifier === "ctrl") this.oskCtrl = !this.oskCtrl;
                else this.oskAlt = !this.oskAlt;
                this.renderOnScreenKeyboard();
                return;
              }
              let text: string | undefined;
              let key: string | undefined;
              if (spec.key !== undefined) {
                key = spec.key;
              } else if (spec.text !== undefined) {
                text = spec.text;
              } else if (named[spec.label] !== undefined) {
                key = named[spec.label];
              } else if (spec.label.length === 1) {
                text = this.oskShift
                  ? (shifted[spec.label] ?? spec.label.toUpperCase())
                  : spec.label;
              }
              this.oskSend(text, key);
            },
          },
        });
        button.append(h("span", { text: spec.label }));
        rowEl.append(button);
      }
      keys.append(rowEl);
    }
    const panel = h(
      "div",
      { class: "osk", attrs: { role: "dialog", "aria-label": this.i18n.t("osk.title") } },
      h(
        "div",
        { class: "osk-head" },
        h("b", { text: this.i18n.t("osk.title") }),
        h("button", {
          class: "osk-close",
          attrs: {
            type: "button",
            "aria-label": this.i18n.t("osk.close"),
            title: this.i18n.t("osk.close"),
          },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
          on: { click: () => this.toggleOnScreenKeyboard() },
        }),
      ),
      h("p", { class: "osk-hint", text: this.i18n.t("osk.hint") }),
      keys,
    );
    this.overlayLayer.append(panel);
    this.oskEl = panel;
  }

  private oskSend(text: string | undefined, key: string | undefined): void {
    if (this.oskTargetKey !== undefined) {
      try {
        this.wm.focus(this.oskTargetKey);
      } catch {
        // The window may have closed while the keyboard was open.
      }
    }
    const argv = ["wtype"];
    // wtype releases every held modifier when the process exits, so `-M` is
    // enough; `-m` after `--` would be typed as literal text.
    if (this.oskCtrl) argv.push("-M", "ctrl");
    if (this.oskAlt) argv.push("-M", "alt");
    if (key !== undefined) argv.push("-k", key);
    else if (text !== undefined) argv.push("--", text);
    void this.runText(argv);
    this.oskCtrl = false;
    this.oskAlt = false;
    if (this.oskShift) this.oskShift = false;
    this.renderOnScreenKeyboard();
  }

  /** macOS 27 and Windows 11 ship real light and dark variants. */
  private designLocksTheme(): boolean {
    const design = this.settings.get().shellDesign;
    return design !== "domicile" && design !== "macos" && design !== "windows11";
  }

  /** Accent and wallpaper stay owned by every ready-made pack. */
  private designLocksPalette(): boolean {
    return this.settings.get().shellDesign !== "domicile";
  }

  private showDesignThemeLockNotice(): void {
    const ru = this.settings.get().language === "ru";
    const design = SHELL_DESIGNS_META.find(
      (item) => item.id === this.settings.get().shellDesign,
    );
    const name = design === undefined ? this.settings.get().shellDesign : ru ? design.nameRu : design.nameEn;
    this.showNotice(
      ru
        ? `Тема зафиксирована дизайном «${name}». Выберите дизайн Infinity, чтобы переключать тему.`
        : `The «${name}» design fixes its theme. Choose the Infinity design to switch themes.`,
    );
  }

  private toggleTheme(): void {
    if (this.designLocksTheme()) {
      this.showDesignThemeLockNotice();
      return;
    }
    const next: ThemeName = this.theme === "dark" ? "light" : "dark";
    this.theme = next;
    this.runThemeWipe(() => {
      this.suppressThemeWipe = true;
      try {
        this.settings.set({ themeMode: next });
      } finally {
        this.suppressThemeWipe = false;
      }
      this.applyTheme();
      try {
        this.domicile.theme.set(next);
      } catch {
        // A compositor without a theme still switches the shell's own colors.
      }
      this.showOsd("theme", 0, this.i18n.t("osd.theme", { theme: this.i18n.t(next === "dark" ? "control.dark" : "control.light") }));
      this.renderPanels();
    });
  }

  private setVolume(value: number): void {
    const next = clamp(Math.round(value), 0, 100);
    this.status.volume = next;
    this.status.muted = false;
    void this.runText(["pactl", "set-sink-volume", "@DEFAULT_SINK@", `${next}%`]);
    void this.runText(["pactl", "set-sink-mute", "@DEFAULT_SINK@", "0"]);
    this.showOsd("volume", next, this.i18n.t("osd.volume"));
    this.companionDesktop.emit("volume", { value: next });
    // Keep the slider that is being dragged alive; the notch is refreshed on
    // release by the slider's commit callback.
    this.updateStatusUi(false);
  }

  private toggleMute(): void {
    this.status.muted = !this.status.muted;
    void this.runText(["pactl", "set-sink-mute", "@DEFAULT_SINK@", this.status.muted ? "1" : "0"]);
    this.showOsd("volume", this.status.muted ? 0 : this.status.volume, this.status.muted ? this.i18n.t("osd.muted") : this.i18n.t("osd.volume"));
    this.companionDesktop.emit("mute", { muted: this.status.muted });
    if (this.popover === "control" || this.popover === "volume") this.renderPopover();
    this.renderPanels();
  }

  private setBrightness(value: number): void {
    const next = clamp(Math.round(value), 1, 100);
    this.status.brightness = next;
    void this.runText(["brightnessctl", "set", `${next}%`]);
    this.showOsd("brightness", next, this.i18n.t("osd.brightness"));
  }

  private openDockMenu(
    app: AppRecord | undefined,
    window: ManagedWindow | undefined,
    event: MouseEvent,
  ): void {
    const items: { label: string; action: () => void; danger?: boolean }[] = [];
    const related = [...this.wm.windows.values()].filter(
      (candidate) =>
        candidate.kind !== "popup" &&
        (window !== undefined
          ? candidate.key === window.key
          : app !== undefined && this.windowMatchesApp(candidate, app)),
    );
    if (app !== undefined) {
      items.push({
        label: this.i18n.t("dock.newWindow"),
        action: () => this.launchApp(app),
      });
      if (related.length > 0) {
        items.push({
          label: this.i18n.t("dock.showWindows", { count: related.length }),
          action: () => this.focusOrMinimize(related[0] as ManagedWindow),
        });
        items.push({
          label: this.i18n.t("dock.minimizeAll"),
          action: () => {
            for (const item of related) this.wm.minimize(item.key);
          },
        });
        items.push({
          label: this.i18n.t("dock.closeAll"),
          action: () => {
            for (const item of [...related]) this.wm.close(item.key);
          },
          danger: true,
        });
      }
      const pinned =
        this.settings.get().pinned.some((id) => sameApp(id, app.key)) ||
        this.ruleForApp(app)?.pinned === true;
      items.push({
        label: this.i18n.t(pinned ? "dock.unpin" : "dock.pin"),
        action: () => this.togglePinned(app),
      });
      items.push({
        label: this.i18n.t("dock.appRules"),
        action: () => this.customization.open("rules"),
      });
    }
    if (window !== undefined) {
      items.push({
        label: window.fullscreen ? this.i18n.t("wm.exitFullscreen") : this.i18n.t("wm.fullscreen"),
        action: () => this.wm.toggleFullscreen(window.key),
      });
      items.push({
        label: window.maximized ? this.i18n.t("wm.restore") : this.i18n.t("wm.maximize"),
        action: () => this.wm.toggleMaximize(window.key),
      });
      if (this.settings.get().tilingMode) {
        items.push({
          label: this.i18n.t(window.floating ? "wm.tile" : "wm.float"),
          action: () => this.wm.toggleFloating(window.key),
        });
      }
      items.push({
        label: this.i18n.t("wm.minimize"),
        action: () => this.wm.minimize(window.key),
      });
      items.push({
        label: window.pinned ? this.i18n.t("wm.unpin") : this.i18n.t("wm.pin"),
        action: () => this.wm.togglePin(window.key),
      });
      items.push({
        label: this.i18n.t("wm.close"),
        action: () => this.wm.close(window.key),
        danger: true,
      });
    }
    this.showContextMenu(event, items);
  }

  /** Close every menu opened through showContextMenu, including submenus. */
  private closeContextMenus(): void {
    for (const close of [...this.contextMenuClosers]) close();
    this.contextMenuClosers.clear();
    document.querySelectorAll(".context-menu").forEach((node) => node.remove());
  }

  private showContextMenu(
    event: MouseEvent,
    items: readonly DesktopMenuItem[],
  ): void {
    this.closePopover();
    document.querySelectorAll(".context-menu").forEach((node) => node.remove());
    const menus: HTMLElement[] = [];
    const closers = this.contextMenuClosers;
    const returnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let closed = false;

    function closeAll(): void {
      if (closed) return;
      closed = true;
      for (const menu of menus) menu.remove();
      menus.length = 0;
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
      closers.delete(closeAll);
      if (returnFocus?.isConnected === true) returnFocus.focus();
    }
    function outside(pointer: PointerEvent): void {
      if (pointer.target instanceof Node && menus.some((menu) => menu.contains(pointer.target as Node))) {
        return;
      }
      closeAll();
    }
    function escape(key: KeyboardEvent): void {
      if (key.key !== "Escape") return;
      key.preventDefault();
      closeAll();
    }

    const buildMenu = (
      entries: readonly DesktopMenuItem[],
      submenu: boolean,
    ): HTMLElement => {
      const rich =
        entries.some(
          (item) =>
            item.icon !== undefined ||
            item.submenu !== undefined ||
            item.checked !== undefined ||
            item.shortcut !== undefined,
        );
      const menu = h("div", {
        class: `context-menu${rich ? " rich-context-menu" : ""}${submenu ? " context-submenu" : ""}`,
        attrs: { role: "menu" },
      });
      const hasChecks = entries.some((item) => item.checked === true);
      const hasIcons = entries.some((item) => item.icon !== undefined);
      for (const item of entries) {
        if (item.separator === true) {
          menu.append(h("div", { class: "context-sep", attrs: { role: "separator" } }));
          continue;
        }
        const disabled = item.disabled === true;
        const button = h("button", {
          class: `context-item${item.danger === true ? " danger" : ""}${disabled ? " disabled" : ""}`,
          attrs: {
            type: "button",
            role: "menuitem",
            ...(disabled ? { disabled: true } : {}),
            ...(item.checked === true ? { "aria-checked": "true" } : {}),
          },
        });
        if (hasChecks) {
          button.append(
            h(
              "span",
              { class: "context-check" },
              item.checked === true ? icon("check", 12) : null,
            ),
          );
        }
        if (item.icon !== undefined) {
          button.append(h("span", { class: "context-icon" }, icon(item.icon, 15)));
        } else if (hasIcons) {
          button.append(h("span", { class: "context-icon" }));
        }
        button.append(h("span", { class: "context-label", text: item.label }));
        if (item.shortcut !== undefined) {
          button.append(h("span", { class: "context-shortcut", text: item.shortcut }));
        }
        if (item.submenu !== undefined && item.submenu.length > 0) {
          button.append(h("span", { class: "context-arrow" }, icon("chevronRight", 12)));
          let sub: HTMLElement | null = null;
          const clearSubmenus = (): void => {
            for (const node of menu.querySelectorAll<HTMLElement>(".context-submenu")) node.remove();
            for (const node of menu.querySelectorAll<HTMLElement>(".submenu-open")) {
              node.classList.remove("submenu-open");
            }
          };
          const openSubmenu = (): void => {
            if (sub !== null && sub.parentElement !== null) return;
            sub = null;
            clearSubmenus();
            button.classList.add("submenu-open");
            const child = buildMenu(item.submenu ?? [], true);
            menu.append(child);
            menus.push(child);
            sub = child;
            child.style.top = `${button.offsetTop}px`;
            child.style.left = `${menu.clientWidth - 5}px`;
            requestAnimationFrame(() => {
              if (sub === null || sub.parentElement === null) return;
              const rect = sub.getBoundingClientRect();
              if (rect.right > globalThis.innerWidth - 8) {
                sub.style.left = "auto";
                sub.style.right = `${menu.clientWidth - 5}px`;
              }
              const adjusted = sub.getBoundingClientRect();
              if (adjusted.bottom > globalThis.innerHeight - 8) {
                const shift = adjusted.bottom - (globalThis.innerHeight - 8);
                sub.style.top = `${Math.max(0, button.offsetTop - shift)}px`;
              }
            });
          };
          button.addEventListener("mouseenter", openSubmenu);
          button.addEventListener("focus", openSubmenu);
          button.addEventListener("click", (clickEvent) => {
            clickEvent.preventDefault();
            clickEvent.stopPropagation();
            if (disabled) return;
            openSubmenu();
          });
        } else {
          button.addEventListener("mouseenter", () => {
            for (const node of menu.querySelectorAll<HTMLElement>(".context-submenu")) node.remove();
            for (const node of menu.querySelectorAll<HTMLElement>(".submenu-open")) {
              node.classList.remove("submenu-open");
            }
          });
          button.addEventListener("click", (clickEvent) => {
            clickEvent.preventDefault();
            if (disabled) return;
            closeAll();
            item.action?.();
          });
        }
        menu.append(button);
      }
      menu.addEventListener("mouseleave", (leaveEvent) => {
        const related = leaveEvent.relatedTarget;
        if (related instanceof Node && menu.contains(related)) return;
        for (const node of menu.querySelectorAll<HTMLElement>(".context-submenu")) node.remove();
        for (const node of menu.querySelectorAll<HTMLElement>(".submenu-open")) {
          node.classList.remove("submenu-open");
        }
      });
      return menu;
    };

    const root = buildMenu(items, false);
    let anchorX = event.clientX;
    let anchorY = event.clientY;
    const origin = event.target instanceof Element ? event.target.closest(".mac-menus") : null;
    const menuBar = origin?.closest(".panel-top");
    if (menuBar !== null && menuBar !== undefined) {
      anchorY = menuBar.getBoundingClientRect().bottom + 2;
    }
    root.style.left = `${anchorX}px`;
    root.style.top = `${anchorY}px`;
    this.overlayLayer.append(root);
    menus.push(root);
    closers.add(closeAll);
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeAll();
        return;
      }
      if (event.key === "Tab") {
        // A menu is not a tab stop; close it and return focus to its opener.
        event.preventDefault();
        closeAll();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(event.key)) return;
      const items = [
        ...root.querySelectorAll<HTMLButtonElement>(".context-item:not([disabled])"),
      ];
      if (items.length === 0) return;
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        (items[index] ?? items[0])?.click();
        return;
      }
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : index < 0
              ? 0
              : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    });
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    requestAnimationFrame(() => {
      if (closed) return;
      const rect = root.getBoundingClientRect();
      root.style.left = `${Math.max(8, Math.min(anchorX, globalThis.innerWidth - rect.width - 8))}px`;
      root.style.top = `${Math.max(8, Math.min(anchorY, globalThis.innerHeight - rect.height - 8))}px`;
      root.querySelector<HTMLButtonElement>(".context-item:not([disabled])")?.focus();
    });
  }

  private runTitlebarScript(button: TitlebarButton, window: ManagedWindow): void {
    const script = button.script.trim();
    if (script === "") {
      this.showNotice(
        this.settings.get().language === "ru"
          ? "У кнопки не задан скрипт"
          : "This button has no script",
      );
      return;
    }
    const key = window.key;
    const setPinned = (value: boolean): void => {
      const current = this.wm.windows.get(key);
      if (current === undefined || current.pinned === value) return;
      this.wm.togglePin(key);
    };
    const argv = (command: string | readonly string[]): string[] =>
      typeof command === "string" ? ["sh", "-lc", command] : [...command];
    const report = (error: unknown): void => {
      this.showNotice(
        this.settings.get().language === "ru"
          ? `Ошибка кнопки: ${error instanceof Error ? error.message : String(error)}`
          : `Button error: ${error instanceof Error ? error.message : String(error)}`,
      );
    };
    const api = {
      target: {
        key,
        title: window.title,
        appId: window.appId ?? "",
        pinned: window.pinned,
        workspace: window.workspace,
      },
      el: window.el,
      close: () => this.wm.close(key),
      minimize: () => this.wm.minimize(key),
      maximize: () => this.wm.toggleMaximize(key),
      fullscreen: () => this.wm.toggleFullscreen(key),
      pin: () => setPinned(true),
      unpin: () => setPinned(false),
      togglePin: () => setPinned(!(this.wm.windows.get(key)?.pinned ?? false)),
      snap: (side: "left" | "right") => this.wm.snapWindow(key, side),
      snapLeft: () => this.wm.snapWindow(key, "left"),
      snapRight: () => this.wm.snapWindow(key, "right"),
      center: () => this.wm.centerWindow(key),
      workspace: (number: number) =>
        this.wm.moveToWorkspace(
          key,
          Math.max(1, Math.min(this.settings.get().workspaces, Math.round(number))),
        ),
      notify: (text: unknown) => this.showNotice(String(text ?? "")),
      openSettings: () => this.openCustomization(),
      openSystemSettings: () => this.openSystemSettings(),
      openNotes: () => this.openNotesApp(),
      openAgent: () => this.openMiniAgent(),
      openQuickNotes: () => this.openQuickNotes(),
      launch: (command: string | readonly string[]) =>
        this.domicile.processes.launch(argv(command)),
      run: (command: string | readonly string[]) => {
        void this.domicile.processes.run(argv(command)).catch(report);
      },
      refresh: () => this.wm.refreshTitlebarButtons(),
    };
    try {
      const result = new Function(
        "api",
        `"use strict";\nreturn (async () => {\n${script}\n})();`,
      )(api);
      void Promise.resolve(result).catch(report);
    } catch (error) {
      report(error);
    }
    this.wm.refreshTitlebarButtons();
  }

  private openWindowMenu(window: ManagedWindow, event: MouseEvent): void {
    const items: { label: string; action: () => void; danger?: boolean }[] = [
      {
        label: window.maximized ? this.i18n.t("wm.restore") : this.i18n.t("wm.maximize"),
        action: () => this.wm.toggleMaximize(window.key),
      },
      ...(this.settings.get().tilingMode
        ? [
            {
              label: this.i18n.t(window.floating ? "wm.tile" : "wm.float"),
              action: () => this.wm.toggleFloating(window.key),
            },
          ]
        : []),
      {
        label: window.fullscreen ? this.i18n.t("wm.exitFullscreen") : this.i18n.t("wm.fullscreen"),
        action: () => this.wm.toggleFullscreen(window.key),
      },
      { label: this.i18n.t("wm.minimize"), action: () => this.wm.minimize(window.key) },
      {
        label: window.pinned ? this.i18n.t("wm.unpin") : this.i18n.t("wm.pin"),
        action: () => this.wm.togglePin(window.key),
      },
    ];
    for (let number = 1; number <= this.settings.get().workspaces; number += 1) {
      if (number === window.workspace) continue;
      items.push({
        label: this.i18n.t("wm.workspace", { n: number }),
        action: () => this.wm.moveToWorkspace(window.key, number),
      });
    }
    items.push({
      label: this.i18n.t("wm.close"),
      action: () => this.wm.close(window.key),
      danger: true,
    });
    this.showContextMenu(event, items);
  }

  private notificationContentKey(item: NotificationLike): string {
    // The backend keeps an id when it replaces a notification, but a reconnect
    // can replay the same event through a new id.  Content plus arrival time
    // distinguishes a replay from a genuinely repeated notification.
    return [item.appName, item.summary, item.body, item.time].join("\u0000");
  }

  private trimNotificationCaches(): void {
    while (this.notificationsSeen.size > 512) {
      const oldest = this.notificationsSeen.keys().next().value;
      if (oldest === undefined) break;
      this.notificationsSeen.delete(oldest);
    }
    while (this.notificationsRecent.size > 512) {
      const oldest = this.notificationsRecent.keys().next().value;
      if (oldest === undefined) break;
      this.notificationsRecent.delete(oldest);
    }
  }

  /**
   * Queue one event for the next unlock while keeping the map bounded. A
   * replacement for the same backend id keeps its latest payload; the oldest
   * entry is dropped once the cap is reached.
   */
  private queuePendingNotification(item: NotificationLike): void {
    this.pendingNotifications.delete(item.id);
    this.pendingNotifications.set(item.id, item);
    while (this.pendingNotifications.size > MAX_PENDING_NOTIFICATIONS) {
      const oldest = this.pendingNotifications.keys().next().value;
      if (oldest === undefined) break;
      this.pendingNotifications.delete(oldest);
    }
  }

  private queueNotification(item: NotificationLike): void {
    if (this.shellInactive()) {
      // Do not burn the toast timeout behind a hidden or locked desk.
      this.queuePendingNotification(item);
      return;
    }
    this.showToast(item);
  }

  private flushPendingNotifications(): void {
    if (this.pendingNotifications.size === 0 || this.shellInactive()) return;
    const settings = this.settings.get();
    if (!settings.notificationEnabled || settings.notificationDoNotDisturb) {
      this.pendingNotifications.clear();
      return;
    }
    const pending = [...this.pendingNotifications.values()].sort(
      (first, second) => first.time - second.time,
    );
    this.pendingNotifications.clear();
    for (const item of pending) this.showToast(item);
  }

  private handleNotifications(): void {
    const list = this.domicile.notifications.list ?? [];
    const settings = this.settings.get();
    const deliver = (item: NotificationLike): void => {
      if (settings.notificationEnabled && !settings.notificationDoNotDisturb) {
        this.queueNotification(item);
      }
    };
    if (!this.notificationsPrimed) {
      // Existing history is already visible in the notification center; do not
      // replay every entry as a banner on the next shell start.
      this.notificationsPrimed = true;
      for (const item of list) {
        const signature = this.notificationContentKey(item);
        this.notificationsSeen.set(item.id, signature);
        this.notificationsRecent.set(signature, Date.now());
        // Events queued between page load and the first list snapshot were not
        // missed by the user; show them, but never replay older history.
        if (item.time >= this.shellStartedAt) deliver(item);
      }
    } else {
      for (const item of list) {
        const signature = this.notificationContentKey(item);
        const previous = this.notificationsSeen.get(item.id);
        if (previous === signature) {
          // Exact replay after a reconnect: keep the center, not a second toast.
          if (this.pendingNotifications.has(item.id)) {
            this.queuePendingNotification(item);
          }
          continue;
        }
        this.notificationsSeen.set(item.id, signature);
        if (this.notificationsRecent.has(signature)) continue;
        this.notificationsRecent.set(signature, Date.now());
        if (previous === undefined) {
          // A list hydrated after startup may contain old history; only events
          // from this shell lifetime belong in a banner.
          if (item.time >= this.shellStartedAt) deliver(item);
        } else if (this.shellInactive()) {
          // A replacement (progress, edited body) updates the queued entry.
          this.queuePendingNotification(item);
        } else {
          this.showToast(item);
        }
      }
    }
    this.trimNotificationCaches();
    this.flushPendingNotifications();
    this.status.trayCount = this.domicile.tray.items?.length ?? 0;
    this.updateBellUi();
    this.refreshNotchBody(true);
    if (this.popover === "notifications" && !this.popoverHasFocus()) this.renderPopover();
    this.minimalRing?.refresh();
  }

  private showNotice(message: string): void {
    const notice = h("div", { class: "notice", text: message });
    this.toastLayer.append(notice);
    window.setTimeout(() => notice.classList.add("leaving"), 2200);
    window.setTimeout(() => notice.remove(), 2600);
  }

  private notificationUrgency(value: NotificationLike["urgency"]): number {
    if (typeof value === "number") return Math.max(0, Math.min(2, Math.round(value)));
    return value === "critical" ? 2 : value === "normal" ? 1 : 0;
  }

  private trackToastTimer(toast: HTMLElement, timer: number): void {
    const timers = this.toastTimers.get(toast);
    if (timers === undefined) this.toastTimers.set(toast, [timer]);
    else timers.push(timer);
  }

  /** Remove a toast and cancel every timer that still references it. */
  private removeToast(toast: HTMLElement): void {
    const timers = this.toastTimers.get(toast);
    if (timers !== undefined) {
      for (const timer of timers) window.clearTimeout(timer);
      this.toastTimers.delete(toast);
    }
    toast.remove();
  }

  private clearToastTimers(): void {
    for (const timers of this.toastTimers.values()) {
      for (const timer of timers) window.clearTimeout(timer);
    }
    this.toastTimers.clear();
  }

  private showToast(item: NotificationLike): void {
    // A replayed event must not stack a second banner for the same entry.
    if (
      this.toastLayer.querySelector(
        `[data-notification-id="${item.id}"]:not(.leaving)`,
      ) !== null
    ) {
      return;
    }
    const urgency = this.notificationUrgency(item.urgency);
    this.companionDesktop.emit("notification", {
      app: item.appName,
      summary: item.summary,
      urgency,
    });
    const settings = this.settings.get();
    const body =
      settings.notificationShowBody && item.body !== "" ? h("p", { text: item.body }) : null;
    const toast = h(
      "article",
      {
        class: `toast urgency-${urgency}`,
        dataset: { notificationId: String(item.id) },
      },
      h(
        "div",
        { class: "toast-icon" },
        item.icon === undefined ? icon("bell", 19) : this.iconImage(item.icon, 19, "bell"),
      ),
      h(
        "div",
        { class: "toast-text" },
        h("b", { text: item.appName }),
        h("span", { text: item.summary }),
        body,
      ),
      h(
        "button",
        {
          class: "toast-close",
          attrs: { "aria-label": this.i18n.t("notif.dismiss") },
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
          on: {
            click: (event) => {
              event.stopPropagation();
              this.removeToast(toast);
              this.domicile.notifications.dismiss([item.id]);
            },
          },
        },
      ),
    );
    toast.addEventListener("click", () => {
      if (item.clickable === true) this.domicile.notifications.invoke(item.id, "default");
      this.removeToast(toast);
    });
    this.toastLayer.append(toast);
    // The notification contract: 0 means "until dismissed" and urgency 2 is
    // critical.  Both must survive until the user closes them.
    const critical = urgency >= 2;
    const requested = item.timeoutMs;
    const timeout =
      critical || requested === 0
        ? 0
        : Math.max(1000, requested ?? settings.notificationTimeout * 1000);
    if (timeout > 0) {
      const leave = window.setTimeout(() => {
        if (toast.isConnected) toast.classList.add("leaving");
      }, timeout);
      this.trackToastTimer(toast, leave);
      const remove = window.setTimeout(() => this.removeToast(toast), timeout + 400);
      this.trackToastTimer(toast, remove);
    } else {
      toast.classList.add("persistent");
    }
    while (this.toastLayer.children.length > settings.notificationMax) {
      const victim = [...this.toastLayer.children].find(
        (element) => !element.classList.contains("persistent"),
      );
      if (!(victim instanceof HTMLElement)) break;
      this.removeToast(victim);
    }
  }

  private showOsd(kind: "volume" | "brightness" | "workspace" | "theme", value: number, label: string): void {
    const settings = this.settings.get();
    if (!settings.osdEnabled) return;
    this.osdEl?.remove();
    const iconName = kind === "volume" ? (this.status.muted ? "volumeMuted" : "volume") : kind === "brightness" ? "sun" : kind === "theme" ? "moon" : "layers";
    const osd = h(
      "div",
      { class: `osd osd-${kind} osd-style-${settings.osdStyle}` },
      h("span", { class: "osd-icon" }, icon(iconName, 24)),
      h(
        "div",
        { class: "osd-body" },
        h("span", { class: "osd-label", text: label }),
        kind === "volume" || kind === "brightness"
          ? h(
              "span",
              { class: "osd-bar" },
              h("span", {
                class: "osd-fill",
                style: { width: `${clamp(value, 0, 100)}%` },
              }),
            )
          : null,
      ),
    );
    this.osdEl = osd;
    this.osdLayer.append(osd);
    if (this.osdTimer !== undefined) window.clearTimeout(this.osdTimer);
    this.osdTimer = window.setTimeout(() => {
      osd.classList.add("leaving");
      window.setTimeout(() => osd.remove(), 250);
      if (this.osdEl === osd) this.osdEl = null;
    }, settings.osdTimeout);
  }

  /* ------------------------------------------------------------------ */
  /* Lock screen, portals, unlock errors                                 */
  /* ------------------------------------------------------------------ */

  private lockTimer: number | undefined;
  private lockNotesAt = 0;

  private renderLock(): void {
    // Lock and idle changes pause or wake the background pollers.
    this.resumePolling();
    const locked = this.domicile.session.locked === true;
    this.companionDesktop.setPaused(locked);
    this.companionDesktop.emit(locked ? "lock" : "unlock", {});
    if (!locked) {
      this.animations.setLocked(false);
      this.lockScreen?.destroy();
      this.lockScreen = null;
      this.lockEl?.remove();
      this.lockEl = null;
      delete this.desktop.dataset.locked;
      if (this.lockTimer !== undefined) {
        window.clearInterval(this.lockTimer);
        this.lockTimer = undefined;
      }
      this.lockTicks = 0;
      this.wallpaperPausedFor = "";
      this.updateWallpaperPause();
      return;
    }
    if (this.lockEl !== null) return;
    this.closePopover();
    this.closeLauncher();
    this.closeNotch();
    this.shortcutSheet.close();
    this.minimalRing?.close();
    this.wallpaperQuick.close();
    this.wallpaperFilePicker?.close();
    this.notepadFilePicker?.close();
    this.closeConstructorOverlays();
    this.wm.setOverview(false);
    // The constructor, inspector, modal dialogs, context menus and desktop
    // properties all sit above the lock screen's z-index.  Leaving any of them
    // mounted lets a click run a privileged action without unlocking.
    this.modal.close();
    this.closeContextMenus();
    this.desktopIcons?.closeOverlays();
    this.inspector.closeConstructor();
    this.inspector.close();
    this.lockScreen = new LockScreen({
      config: this.lockConfig(),
      snapshot: this.lockSnapshot(),
      actions: {
        unlock: (password) => {
          if (password === "") return;
          try {
            this.domicile.session.unlock(password);
          } catch {
            this.lockScreen?.showError(1);
          }
        },
        suspend: () =>
          void this.confirmPower("power.suspend", "power.suspendConfirm", ["systemctl", "suspend"]),
        reboot: () =>
          void this.confirmPower("power.restart", "power.restartConfirm", ["domicile", "reboot"]),
        shutdown: () =>
          void this.confirmPower("power.shutdown", "power.shutdownConfirm", ["domicile", "power-off"]),
        logout: () =>
          void this.confirmPower("power.logout", "power.logoutConfirm", ["domicile", "log-out"]),
        quickNote: async (text) => {
          const result = await this.notes().saveQuickNote(text);
          if (!result.ok) {
            this.showNotice(result.error);
            return false;
          }
          this.lockNotesAt = 0;
          void this.refreshLockExtras();
          return true;
        },
        media: (action) => {
          if (action === "previous") {
            this.mediaControl("prev");
          } else if (action === "next") {
            this.mediaControl("next");
          } else {
            this.mediaControl("toggle");
          }
        },
        refresh: () => void this.refreshLockExtras(),
      },
    });
    this.lockEl = this.lockScreen.element();
    this.desktop.dataset.locked = "true";
    this.updateWallpaperPause();
    this.wallpaperQuick.close();
    this.animations.setLocked(true);
    this.overlayLayer.append(this.lockEl);
    this.lockTicks = 0;
    this.lockTimer = window.setInterval(() => {
      if (document.hidden) return;
      this.lockScreen?.update(this.lockConfig(), this.lockSnapshot());
      this.lockTicks += 1;
      if (this.lockTicks % 5 === 0) void this.refreshLockExtras();
    }, 1000);
    this.lockScreen.focus();
    void this.refreshLockExtras();
    try {
      this.domicile.windows.focusShell();
    } catch {
      // No seat yet.
    }
  }

  private lockConfig(): LockScreenConfig {
    const settings = this.settings.get();
    const palette = settings.autoThemeFromWallpaper
      ? this.autoWallpaperPaletteFor(settings, false)
      : undefined;
    return {
      lang: settings.language,
      showClock: settings.lockShowClock,
      showDate: settings.lockShowDate,
      showUser: settings.lockShowUser,
      showAvatar: settings.lockShowAvatar,
      clockSeconds: settings.lockClockSeconds,
      clockFormat: settings.clockFormat,
      blur: settings.lockBlur,
      dim: settings.lockDim,
      layout: settings.lockLayout,
      background: settings.lockBackground,
      design: settings.lockDesign,
      showActions: settings.lockShowActions,
      showWidgets: settings.lockShowWidgets,
      showNotifications: settings.lockShowNotifications,
      widgets: settings.lockWidgets as LockWidgetId[],
      accent:
        palette?.accent ??
        (settings.themeMode === "custom" ? settings.customTheme.accent : settings.accent),
      title: settings.lockTitle,
    };
  }

  private lockSnapshot(): LockSnapshot {
    return {
      time: new Date(),
      userName: this.lockUserName || this.i18n.t("app.name"),
      ...(this.status.battery === undefined
        ? {}
        : { battery: { percent: this.status.battery, charging: this.status.charging } }),
      ...(this.status.network === "" ? {} : { network: this.status.network }),
      bluetooth: this.status.bluetooth,
      ...(this.lockCpu === undefined ? {} : { cpu: this.lockCpu }),
      ...(this.lockMemory === undefined ? {} : { memory: this.lockMemory }),
      ...(this.status.media === undefined
        ? {}
        : {
            media: {
              title: this.status.media.title,
              artist: this.status.media.artist,
              playing: this.status.media.playing,
            },
          }),
      notes: this.lockNotes,
      quickNotes: this.lockQuickNotes,
      notifications: this.domicile.notifications.list?.length ?? 0,
    };
  }

  private async refreshLockExtras(): Promise<void> {
    if (this.domicile.session.locked !== true) return;
    if (this.lockUserName === "") {
      const name = (await this.runText(["id", "-un"])).trim();
      this.lockUserName = name === "" ? this.i18n.t("app.name") : name;
    }
    // System stats are a local file read and must not wait for notes/Qdrant.
    // Read them first so the lock screen's System widget appears at once even
    // when the notes backend is starting up or slow.
    for (const path of await this.monitorPathList("panel")) {
      const raw = await this.readText(path);
      if (raw.trim() === "") continue;
      try {
        const parsed = JSON.parse(raw) as {
          timestamp?: unknown;
          cpu?: { percent?: unknown };
          memory?: { percent?: unknown };
        };
        if (
          typeof parsed.timestamp === "number" &&
          Date.now() / 1000 - parsed.timestamp > 20
        ) {
          continue;
        }
        const cpu = parsed.cpu?.percent;
        const memory = parsed.memory?.percent;
        if (typeof cpu !== "number" && typeof memory !== "number") continue;
        if (typeof cpu === "number") this.lockCpu = cpu;
        if (typeof memory === "number") this.lockMemory = memory;
        break;
      } catch {
        // A torn read should not break the lock screen.
      }
    }
    this.lockScreen?.update(this.lockConfig(), this.lockSnapshot());

    // Notes are comparatively expensive (two backend calls); the lock screen
    // only needs them occasionally.  System stats come from the same daemon
    // file, but through the files API instead of a `sh -c cat` process.
    if (Date.now() - this.lockNotesAt >= 30_000) {
      this.lockNotesAt = Date.now();
      const [notes, quick] = await Promise.all([
        this.notes().listNotes({}),
        this.notes().quickNotes(),
      ]);
      if (notes.ok) {
        this.lockNotes = notes.value.slice(0, 3).map((note) => ({
          id: String(note.id),
          title:
            note.title ||
            (this.settings.get().language === "ru" ? "Без названия" : "Untitled"),
          preview: note.content.replace(/\s+/g, " ").trim().slice(0, 120),
        }));
      }
      if (quick.ok) {
        this.lockQuickNotes = quick.value.slice(0, 3).map((note) => ({
          id: String(note.id),
          text: note.text,
        }));
      }
    }
    this.lockScreen?.update(this.lockConfig(), this.lockSnapshot());
  }

  private showLockError(refusal: number | undefined): void {
    const kind = refusal === 1 ? 1 : refusal === 2 ? 2 : 0;
    this.lockScreen?.showError(kind);
  }

  private renderPortals(): void {
    this.portalDialogs.render(
      this.domicile.portals.requests,
      this.domicile.session.locked === true,
    );
  }
}

/* -------------------------------------------------------------------- */
/* Utilities                                                             */
/* -------------------------------------------------------------------- */

const hexToRgba = (hex: string, alpha: number): string => {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (match === null) return `rgba(122, 162, 255, ${alpha})`;
  return `rgba(${parseInt(match[1] ?? "00", 16)}, ${parseInt(match[2] ?? "00", 16)}, ${parseInt(match[3] ?? "00", 16)}, ${alpha})`;
};

/**
 * Domicile runs the shell and every web app in one Chromium page.  The live
 * image only adds --enable-gpu-rasterization when nvidia-drm is bound, and
 * even that path falls back to software raster on some driver versions.  On a
 * software rasterizer a single window-sized backdrop-filter blur can occupy
 * the main thread for seconds, which is exactly the cursor lag + freeze
 * pattern seen on the live ISO.  Detect that class of renderer once so the
 * CSS can drop to opaque surfaces and short transitions without changing the
 * user's theme.
 *
 * `localStorage.infinityos.performanceMode = "on" | "off"` is a diagnostic
 * override for support sessions.
 */
const detectLowPowerShell = (): boolean => {
  try {
    const override = globalThis.localStorage?.getItem("infinityos.performanceMode");
    if (override === "on") return true;
    if (override === "off") return false;
  } catch {
    // Storage can be unavailable on an opaque origin.
  }
  // Chromium on Linux does not GPU-rasterize unless --enable-gpu-rasterization
  // is passed, even when WebGL reports a hardware renderer.  Domicile also
  // disables it on NVIDIA because the driver stalls on rasterization, so a
  // WebGL renderer probe cannot tell us the raster path safely.  Default to
  // the low-cost path (opaque surfaces, short/no transitions) for every
  // Domicile session; support sessions can opt out with the storage override.
  console.info("[shell] low-power mode: CPU-raster-safe default");
  return true;
};

const shade = (hex: string, factor: number): string => {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (match === null) return hex;
  const channel = (value: string | undefined): number =>
    Math.min(255, Math.max(0, Math.round(parseInt(value ?? "00", 16) * factor)));
  return `#${[match[1], match[2], match[3]]
    .map((value) => channel(value).toString(16).padStart(2, "0"))
    .join("")}`;
};

const hashHue = (text: string): number => {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash % 360;
};

/**
 * Keysym names are case-sensitive: letters are lowercase, while `Return`,
 * `Tab`, `Escape`, `Print` and the arrow names keep their spelling. Sway's
 * grammar, which Domicile uses, describes the launcher as `Meta+space`, not
 * `Meta+Space`.
 */
const shellQuote = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

/** A small arithmetic parser for the launcher; no `eval`, no page CSP holes. */
const calculate = (expression: string): string | undefined => {
  const text = expression.replace(/,/g, ".").trim();
  if (
    text === "" ||
    !/^[0-9+\-*/().%\s^]+$/.test(text) ||
    !/[0-9]/.test(text) ||
    !/[+\-*/^%]/.test(text)
  ) {
    return undefined;
  }
  let index = 0;
  const skip = (): void => {
    while (index < text.length && /\s/.test(text[index] ?? "")) index += 1;
  };
  const number = (): number => {
    skip();
    const start = index;
    while (index < text.length && /[0-9.]/.test(text[index] ?? "")) index += 1;
    const value = Number(text.slice(start, index));
    if (!Number.isFinite(value)) throw new Error("number");
    return value;
  };
  const factor = (): number => {
    skip();
    if (text[index] === "+") {
      index += 1;
      return factor();
    }
    if (text[index] === "-") {
      index += 1;
      return -factor();
    }
    let value: number;
    if (text[index] === "(") {
      index += 1;
      value = expressionValue();
      skip();
      if (text[index] !== ")") throw new Error("paren");
      index += 1;
    } else {
      value = number();
    }
    skip();
    while (text[index] === "%") {
      index += 1;
      value /= 100;
      skip();
    }
    return value;
  };
  const power = (): number => {
    const base = factor();
    skip();
    if (text[index] === "^") {
      index += 1;
      return Math.pow(base, power());
    }
    return base;
  };
  const term = (): number => {
    let value = power();
    for (;;) {
      skip();
      const operator = text[index];
      if (operator !== "*" && operator !== "/") return value;
      index += 1;
      const right = power();
      value = operator === "*" ? value * right : value / right;
    }
  };
  const expressionValue = (): number => {
    let value = term();
    for (;;) {
      skip();
      const operator = text[index];
      if (operator !== "+" && operator !== "-") return value;
      index += 1;
      const right = term();
      value = operator === "+" ? value + right : value - right;
    }
  };
  try {
    const value = expressionValue();
    skip();
    if (index !== text.length || !Number.isFinite(value)) return undefined;
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(8)));
  } catch {
    return undefined;
  }
};

const resolveTheme = (mode: Settings["themeMode"], current: ThemeName): ThemeName => {
  if (mode === "light" || mode === "dark") return mode;
  const media = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
  return media === undefined ? current : media.matches ? "dark" : "light";
};
