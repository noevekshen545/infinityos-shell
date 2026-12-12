import { h, icon, replace } from "./dom";
import { releaseFor } from "./listener-registry";
import { resultOr, type BrowserProfileLike, type BrowserWindowLike, type DirEntry, type DomicileLike, type DownloadLike, type InstalledExtensionLike, type SettingsStore } from "./core";
import type { WindowManager } from "./wm";
import { ShellApi } from "./shell-api";
import { HermesClient } from "./hermes-client";
import {
  browserBestVaultEntry,
  browserClampZoom,
  browserFileAccepted,
  browserGreeting,
  browserHost,
  browserJoinPath,
  browserNormaliseInput,
  browserParentFolder,
  browserRelativeTime,
  browserScheme,
  browserVaultEntriesFor,
  browserSearchUrl,
} from "./browser-model";
import "./browser-app.css";

type BrowserView = HTMLElement & {
  url?: string;
  title?: string;
  favicon?: string;
  description?: string;
  security?: string;
  canGoBack?: boolean;
  canGoForward?: boolean;
  loading?: boolean;
  loadProgress?: number;
  findMatches?: number;
  findActiveMatch?: number;
  zoom?: number;
  contentWidth?: number;
  contentHeight?: number;
  renderProcessGone?: string;
  renderProcessExitCode?: number;
  pageFullscreen?: boolean;
  pageFailure?: string;
  pageFailureUrl?: string;
  pageFailureError?: string;
  pageFailureHttpStatus?: number;
  pageFailureCanProceed?: boolean;
  src?: string;
  goBack?: () => void;
  goForward?: () => void;
  reload?: () => void;
  stop?: () => void;
  find?: (text: string, backward?: boolean) => void;
  stopFinding?: () => void;
  setZoom?: (factor: number) => void;
  print?: () => void;
  inspect?: () => void;
  exitPageFullscreen?: () => void;
  proceedPastWarning?: () => void;
  sitePermissions?: () => Record<string, string>;
  setSitePermission?: (permission: string, setting: string) => void;
  /** Domicile 1.4 site privacy; absent on an older engine. */
  privacySite?: string;
  blockAdsAndTrackers?: string;
  blockAdsAndTrackersSetFor?: string;
  blockedCount?: number;
  setBlockAdsAndTrackers?: (mode: string | null, scope: "site" | "window") => void;
  privacyProtections?: () => Record<string, string>;
  privacyProtectionsSetFor?: () => Record<string, string>;
  setPrivacyProtection?: (
    protection: string,
    on: boolean | null,
    scope: "site" | "window",
  ) => void;
};

type Tab = BrowserWindowLike & {
  favicon?: string;
  description?: string;
  isPrivate?: boolean;
  profile?: string | null;
  isApp?: boolean;
  /** Set for a chrome.windows popup, such as an extension's sign-in window. */
  popupWindow?: number | null;
  width?: number;
  height?: number;
  partition?: string;
};

type VaultEntry = {
  id: string;
  title: string;
  username: string;
  url: string;
  has_password?: boolean;
};

type HistoryEntry = { url: string; title: string; at: number };
type Bookmark = { url: string; title: string; at: number };
type AgentMessage = { role: "user" | "assistant"; text: string };
type ClosedTab = { url: string; title: string; isPrivate: boolean };
type FileEntry = {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  modifiedMs: number | undefined;
};

type Panel =
  | "tabs"
  | "bookmarks"
  | "history"
  | "downloads"
  | "passwords"
  | "extensions"
  | "agent"
  | "site"
  | "permissions";
type SidebarGroup = "library" | "tools" | "assistant";
const SIDEBAR_GROUP_PANELS: Record<SidebarGroup, readonly Panel[]> = {
  library: ["bookmarks", "history", "downloads"],
  tools: ["passwords", "extensions", "permissions"],
  assistant: ["agent"],
};

type SitePermissionState = "allow" | "block" | "ask";
type SitePermissionSetting = SitePermissionState;
type SitePermissionRecord = {
  profile: string;
  origin: string;
  notifications: SitePermissionState;
  updatedAt: number;
};

type DialogEvent = Event & {
  dialogType: string;
  origin: string | null;
  message: string;
  defaultValue: string;
  accept: (value?: string) => void;
  dismiss: () => void;
};

type SignInEvent = Event & {
  url: string;
  realm: string;
  proxy: boolean;
  secure: boolean;
  signIn: (username: string, password: string) => void;
  dismiss: () => void;
};

type PermissionRequestEvent = Event & {
  origin: string;
  permissions: readonly string[];
  allow: () => void;
  deny: () => void;
  dismiss: () => void;
};

type ExternalAppEvent = Event & {
  url: string;
  origin: string;
  mayRemember: boolean;
  open: (remember?: boolean) => void;
  dismiss: () => void;
};

type PromptEvent = Event & {
  kind: string;
  origin: string;
  subject: string;
  details: readonly string[];
  pin: string;
  accept: (choice?: number, text?: string) => void;
  dismiss: () => void;
};

type PickerEvent = Event & {
  kind: string;
  value: string;
  min: string;
  max: string;
  step: string;
  options: readonly string[];
  labels: readonly string[];
  anchorX: number;
  anchorY: number;
  anchorWidth: number;
  anchorHeight: number;
  choose: (value: string) => void;
  cancel: () => void;
};

type FileChooserEvent = Event & {
  mode: string;
  accept: readonly string[];
  suggestedName: string;
  home: string;
  currentFolder: string | undefined;
  choose: (paths: readonly string[]) => void;
  cancel: () => void;
};

type ContextMenuEvent = Event & {
  x: number;
  y: number;
  linkUrl: string;
  linkText: string;
  srcUrl: string;
  mediaType: string;
  hasImageContents: boolean;
  selectionText: string;
  isEditable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canCut: boolean;
  canCopy: boolean;
  canPaste: boolean;
  canDelete: boolean;
  canSelectAll: boolean;
  run: (action: string) => void;
};

type MenuItem =
  | { separator: true }
  | {
      separator?: false;
      label: string;
      icon?: string;
      hint?: string;
      disabled?: boolean;
      danger?: boolean;
      action: () => void;
    };

type ChooserState = {
  viewId: string;
  event: FileChooserEvent;
  mode: "open" | "open-multiple" | "open-folder" | "save";
  accept: string[];
  folder: string;
  fileName: string;
  selected: Set<string>;
  entries: FileEntry[];
  busy: boolean;
  status: string;
};

type PickerState = {
  viewId: string;
  event: PickerEvent;
};

type Options = {
  domicile: DomicileLike;
  wm: WindowManager;
  settings: SettingsStore;
  api: ShellApi;
  agent: HermesClient;
  run: (argv: string[]) => Promise<string>;
  lang: () => "ru" | "en";
  notify: (message: string) => void;
  confirm: (options: {
    title: string;
    message: string;
    detail?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  prompt: (options: {
    title: string;
    message: string;
    value?: string;
    placeholder?: string;
    confirmText?: string;
    cancelText?: string;
    password?: boolean;
  }) => Promise<string | null>;
  openVault: () => void;
  openAi: () => void;
  installWebApp?: (url: string, title: string) => void;
  /** Open the native Files app at a folder, without the D-Bus launcher. */
  openFiles?: (path: string) => void;
  /** Open a downloaded file with the same router as desktop files. */
  openFile?: (path: string) => void;
};

const HOST_KEY = "shell:browser";
const BOOKMARKS_KEY = "infinityos.browser.bookmarks";
const HISTORY_KEY = "infinityos.browser.history";
const AGENT_SESSION_KEY = "infinityos.browser.agentSession";
const LAYOUT_KEY = "infinityos.browser.layout";
const SIDEBAR_MODE_KEY = "infinityos.browser.sidebarMode";
const MAX_HISTORY = 80;
const MAX_CLOSED_TABS = 10;
const SIDEBAR_GROUPS_KEY = "infinityos.browser.sidebarGroups";
const SIDEBAR_HEIGHT_KEY = "infinityos.browser.sidebarHeight";
const SITE_PERMISSIONS_KEY = "infinityos.browser.sitePermissions";
const SITE_NOTIFICATION_POLICY_KEY = "infinityos.browser.siteNotificationPolicy";
const SITE_NOTIFICATIONS_KEY = "infinityos.browser.siteNotifications";
const PENDING_PANEL_KEY = "infinityos.browser.pendingPanel";
const TRANSLATE_TARGET_KEY = "infinityos.browser.translateTarget";
const TRANSLATE_CONSENT_KEY = "infinityos.browser.translateConsent";
const BITWARDEN_ID = "nngceckbapebfimnlniiiahkandclblb";
const BITWARDEN_STORE_URL =
  "https://chromewebstore.google.com/detail/bitwarden/nngceckbapebfimnlniiiahkandclblb";
const UBLOCK_IDS = new Set([
  "ddkjiahejlhfcafbddmgiahcphecmpfh", // uBlock Origin Lite (MV3)
  "cjpalhdlnbpafiamejdnhcphjbkeiagm", // uBlock Origin (MV2; not supported by the engine)
]);
const TRANSLATE_LANGUAGES: readonly (readonly [string, string])[] = [
  ["en", "English"],
  ["ru", "Русский"],
  ["de", "Deutsch"],
  ["fr", "Français"],
  ["es", "Español"],
  ["it", "Italiano"],
  ["pt", "Português"],
  ["pl", "Polski"],
  ["uk", "Українська"],
  ["tr", "Türkçe"],
  ["zh-CN", "中文"],
  ["ja", "日本語"],
  ["ko", "한국어"],
  ["ar", "العربية"],
];

type BrowserLayout = "classic" | "sidebar";

/**
 * How the tab/sidebar column behaves: always visible, collapsed by its button,
 * or revealed when the pointer reaches the left edge and hidden again after
 * the pointer leaves.  The context menu on the collapse button switches modes.
 */
type SidebarMode = "pinned" | "button" | "auto";

const PERMISSIONS = [
  "camera",
  "microphone",
  "location",
  "notifications",
  "clipboard",
  "midi",
  "window-management",
  "local-fonts",
  "idle-detection",
  "automatic-downloads",
] as const;

const asText = (value: unknown): string =>
  typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const readList = <T extends { url?: string; title?: string; at?: number }>(key: string): T[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return asArray(parsed)
      .map((item) => {
        const row = asRecord(item);
        const url = asText(row.url);
        if (url === "") return undefined;
        return {
          url,
          title: asText(row.title) || url,
          at: Number(row.at) || Date.now(),
        } as T;
      })
      .filter((item): item is T => item !== undefined);
  } catch {
    return [];
  }
};

const writeList = (key: string, value: readonly unknown[], max = MAX_HISTORY): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value.slice(0, max)));
  } catch {
    // Private mode or a blocked store: the browser still works for this session.
  }
};

const isDangerousScheme = (url: string): boolean => {
  const scheme = browserScheme(url);
  return scheme === "javascript" || scheme === "data" || scheme === "vbscript";
};

const formatSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${Math.round(value)} ${units[unit]}` : `${value.toFixed(1)} ${units[unit]}`;
};

const formatDate = (ms: number | undefined, lang: "ru" | "en"): string => {
  if (ms === undefined || !Number.isFinite(ms)) return "";
  try {
    return new Date(ms).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-US", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
    });
  } catch {
    return "";
  }
};

/**
 * Infinity Browser.
 *
 * The engine owns each page; this app is the browser chrome over its
 * `<webview window="id">` elements.  While it is open the window manager stops
 * drawing browser windows as separate desktop windows, so one coherent tab
 * strip owns them instead.
 *
 * It is also the shell's browser UI: page dialogs, site permissions, HTTP
 * authentication through the Infinity vault, file uploads and downloads,
 * context menus, zoom and page fullscreen are answered here, because the
 * engine deliberately draws no chrome of its own.
 */
export class BrowserApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private readonly sidebar: HTMLElement;
  private readonly sidebarHead: HTMLElement;
  private readonly sidebarBody: HTMLElement;
  private readonly main: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly sidebarToggle: HTMLButtonElement;
  private readonly sidebarReveal: HTMLButtonElement;
  private readonly viewHost: HTMLElement;
  private readonly newtab: HTMLElement;
  private readonly failure: HTMLElement;
  private readonly address: HTMLInputElement;
  private readonly security: HTMLElement;
  private readonly shieldButton: HTMLButtonElement;
  private readonly translateButton: HTMLButtonElement;
  private shieldPopover: HTMLElement | null = null;
  private shieldBackdrop: HTMLElement | null = null;
  private shieldScope: "site" | "window" = "site";
  private profilePopover: HTMLElement | null = null;
  private profileBackdrop: HTMLElement | null = null;
  private readonly vaultButton: HTMLButtonElement;
  private readonly bookmarkButton: HTMLButtonElement;
  private readonly downloadButton: HTMLButtonElement;
  private readonly zoomButton: HTMLButtonElement;
  private readonly backButton: HTMLButtonElement;
  private readonly forwardButton: HTMLButtonElement;
  private readonly reloadButton: HTMLButtonElement;
  private readonly progress: HTMLElement;
  private readonly findBar: HTMLElement;
  private readonly findInput: HTMLInputElement;
  private readonly findCount: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly contextMenu: HTMLElement;
  private readonly overlayHost: HTMLElement;
  private readonly tabs = new Map<string, Tab>();
  private readonly views = new Map<string, BrowserView>();
  private activeId = "";
  private newtabActive = true;
  private layout: BrowserLayout = "classic";
  private sidebarMode: SidebarMode = "pinned";
  private readonly expandedSidebarGroups = new Set<SidebarGroup>();
  private sidebarContentHeight = 0;
  private sidebarHideTimer: number | undefined;
  private hostOpen = false;
  private opening = false;
  private browserUnsubscribe: (() => void) | null = null;
  private profilesUnsubscribe: (() => void) | null = null;
  private downloadsUnsubscribe: (() => void) | null = null;
  private notificationsUnsubscribe: (() => void) | null = null;
  private siteNotificationsEnabled = true;
  private readonly sitePermissionRecords = new Map<string, SitePermissionRecord>();
  /**
   * What each open or remembered origin should go back to when the global
   * switch is turned on again.  While it is off every page is set to "block";
   * the engine has no single profile-wide notification switch to flip.
   */
  private readonly siteNotificationPolicy = new Map<string, SitePermissionState>();
  private permissionFilter = "";
  private permissionProfileFilter = "all";
  private permissionBusy = false;
  private permissionStatus = "";
  private readonly permissionProbeHost = h("div", { class: "browser-permission-probe-host" });
  private extensionCleanups: (() => void)[] = [];
  private extensionProfile = "";
  private extensionPopup: HTMLElement | null = null;
  private extensionPopupBackdrop: HTMLElement | null = null;
  private readonly extensionPopupHost = h("div", { class: "browser-extension-popup-host" });
  private readonly extensionWindowHost = h("div", { class: "browser-extension-window-host" });
  private readonly extensionWindows = new Map<string, HTMLElement>();
  private translatePopover: HTMLElement | null = null;
  private translateBackdrop: HTMLElement | null = null;
  private translateTarget = "en";
  private pendingTranslate: {
    originalId: string;
    originalUrl: string;
    target: string;
  } | null = null;
  private readonly translatedTabs = new Map<string, {
    originalId: string;
    originalUrl: string;
    target: string;
  }>();
  private panel: Panel = "tabs";
  private pendingBefore: Set<string> | null = null;
  /** A tab first seen while the host was still opening; activated after open(). */
  private deferredActivation = "";
  private pendingAddress = "";
  private bookmarks: Bookmark[] = readList<Bookmark>(BOOKMARKS_KEY);
  private history: HistoryEntry[] = readList<HistoryEntry>(HISTORY_KEY);
  private closedTabs: ClosedTab[] = [];
  private vaultEntries: VaultEntry[] = [];
  private vaultUnlocked = false;
  private vaultBusy = false;
  private vaultError = "";
  private vaultPromise: Promise<void> | null = null;
  private agentMessages: AgentMessage[] = [];
  private agentBusy = false;
  private agentSessionId = "";
  private menuOpen = false;
  private findOpen = false;
  private tabSignature = "";
  private chooser: ChooserState | null = null;
  private picker: PickerState | null = null;
  private contextEvent: ContextMenuEvent | null = null;
  private readonly onBrowserChange = (): void => this.syncTabs();

  constructor(options: Options) {
    this.options = options;
    try {
      this.layout = localStorage.getItem(LAYOUT_KEY) === "sidebar" ? "sidebar" : "classic";
      const mode = localStorage.getItem(SIDEBAR_MODE_KEY);
      if (mode === "pinned" || mode === "button" || mode === "auto") this.sidebarMode = mode;
    } catch {
      this.layout = "classic";
    }
    try {
      const savedHeight = Number(localStorage.getItem(SIDEBAR_HEIGHT_KEY) ?? "0");
      if (Number.isFinite(savedHeight) && savedHeight >= 140) {
        this.sidebarContentHeight = savedHeight;
      }
    } catch {
      // No saved height: the flex layout sizes the content.
    }
    try {
      const savedGroups = JSON.parse(
        localStorage.getItem(SIDEBAR_GROUPS_KEY) ?? "[]",
      ) as unknown;
      if (Array.isArray(savedGroups)) {
        for (const group of savedGroups) {
          if (group === "library" || group === "tools" || group === "assistant") {
            this.expandedSidebarGroups.add(group);
          }
        }
      }
    } catch {
      // No saved groups: every group starts collapsed.
    }
    try {
      if (localStorage.getItem(SITE_NOTIFICATIONS_KEY) === "off") {
        this.siteNotificationsEnabled = false;
      }
    } catch {
      // Private mode: site notifications stay on for this session.
    }
    try {
      const saved = JSON.parse(localStorage.getItem(SITE_PERMISSIONS_KEY) ?? "[]") as unknown;
      if (Array.isArray(saved)) {
        for (const item of saved) {
          const row = asRecord(item);
          const profile = asText(row.profile);
          const origin = this.siteOrigin(asText(row.origin));
          const state = asText(row.notifications);
          if (
            profile !== "" &&
            origin !== "" &&
            !this.profileIsPrivate(profile) &&
            (state === "allow" || state === "block" || state === "ask")
          ) {
            this.sitePermissionRecords.set(this.permissionKey(profile, origin), {
              profile,
              origin,
              notifications: state,
              updatedAt: Number(row.updatedAt) || 0,
            });
          }
        }
      }
    } catch {
      // A corrupt list should not stop the browser from opening.
    }
    try {
      const saved = JSON.parse(
        localStorage.getItem(SITE_NOTIFICATION_POLICY_KEY) ?? "[]",
      ) as unknown;
      if (Array.isArray(saved)) {
        for (const item of saved) {
          const row = asRecord(item);
          const profile = asText(row.profile);
          const origin = this.siteOrigin(asText(row.origin));
          const state = asText(row.notifications);
          if (
            profile !== "" &&
            origin !== "" &&
            !this.profileIsPrivate(profile) &&
            (state === "allow" || state === "block" || state === "ask")
          ) {
            this.siteNotificationPolicy.set(this.permissionKey(profile, origin), state);
          }
        }
      }
    } catch {
      // A corrupt policy must not stop the browser from opening.
    }
    try {
      const savedTarget = localStorage.getItem(TRANSLATE_TARGET_KEY) ?? "";
      this.translateTarget = TRANSLATE_LANGUAGES.some(([code]) => code === savedTarget)
        ? savedTarget
        : this.lang === "ru"
          ? "ru"
          : "en";
    } catch {
      this.translateTarget = this.lang === "ru" ? "ru" : "en";
    }
    this.root = h("div", { class: "browser-app" });
    this.root.dataset.layout = this.layout;
    this.sidebar = h("aside", { class: "browser-sidebar" });
    this.sidebarHead = h("div", { class: "browser-sidebar-head" });
    this.sidebarBody = h("div", { class: "browser-sidebar-body" });
    this.main = h("main", { class: "browser-main" });
    this.toolbar = h("div", { class: "browser-toolbar" });
    this.sidebarToggle = h("button", {
      class: "browser-tool browser-sidebar-toggle",
      attrs: {
        type: "button",
        "aria-label": this.text("Боковая панель", "Sidebar"),
        title: this.text("Свернуть боковую панель", "Collapse sidebar"),
      },
      html: icon("panelLeft", 18),
      on: {
        click: () => this.toggleSidebar(),
        contextmenu: (event) => this.openSidebarModeMenu(event as MouseEvent),
      },
    }) as HTMLButtonElement;
    this.sidebarReveal = h("button", {
      class: "browser-sidebar-reveal",
      attrs: {
        type: "button",
        "aria-label": this.text("Показать боковую панель", "Show sidebar"),
        title: this.text("Показать боковую панель", "Show sidebar"),
      },
      html: icon("panelLeft", 16),
      on: { click: () => this.expandSidebar() },
    }) as HTMLButtonElement;
    this.viewHost = h("div", { class: "browser-view-host" });
    this.newtab = h("div", { class: "browser-newtab" });
    this.failure = h("div", { class: "browser-failure" });
    this.address = h("input", {
      class: "browser-address",
      attrs: {
        type: "text",
        spellcheck: "false",
        autocomplete: "off",
        placeholder: this.text("Поиск или адрес", "Search or enter address"),
        "aria-label": this.text("Адресная строка", "Address bar"),
      },
    }) as HTMLInputElement;
    this.security = h("span", { class: "browser-security" });
    this.shieldButton = h("button", {
      class: "browser-tool browser-shield-button",
      attrs: {
        type: "button",
        "aria-label": this.text("Защита от рекламы и трекеров", "Ad and tracker protection"),
        title: this.text("Защита от рекламы и трекеров", "Ad and tracker protection"),
      },
      html: icon("shield", 17),
      on: { click: () => this.toggleShield() },
    }) as HTMLButtonElement;
    this.translateButton = h("button", {
      class: "browser-tool browser-translate-button",
      attrs: {
        type: "button",
        "aria-label": this.text("Перевести страницу", "Translate page"),
        title: this.text("Перевести страницу", "Translate page"),
      },
      html: icon("globe", 17),
      on: {
        click: () => {
          if (this.translatedTabs.has(this.activeId)) this.restoreTranslatedPage();
          else this.toggleTranslate();
        },
      },
    }) as HTMLButtonElement;
    this.vaultButton = h("button", {
      class: "browser-address-action browser-vault-button",
      attrs: { type: "button", title: this.text("Входы для сайта", "Logins for this site") },
      html: icon("lock", 14),
    }) as HTMLButtonElement;
    this.bookmarkButton = h("button", {
      class: "browser-address-action browser-bookmark-button",
      attrs: { type: "button", title: this.text("Закладка", "Bookmark") },
      html: icon("star", 15),
    }) as HTMLButtonElement;
    this.downloadButton = h("button", {
      class: "browser-tool browser-download-button",
      attrs: {
        type: "button",
        title: this.text("Загрузки", "Downloads"),
        "aria-label": this.text("Загрузки", "Downloads"),
      },
      on: { click: () => this.showPanel("downloads") },
    },
      h("span", { html: icon("download", 17) }),
      h("span", { class: "browser-download-badge", text: "" }),
    ) as HTMLButtonElement;
    this.zoomButton = h("button", {
      class: "browser-tool browser-zoom-button",
      attrs: { type: "button", title: this.text("Сбросить масштаб", "Reset zoom") },
    }) as HTMLButtonElement;
    this.backButton = h("button", {
      class: "browser-tool",
      attrs: { type: "button", "aria-label": this.text("Назад", "Back") },
      html: icon("chevronLeft", 18),
    }) as HTMLButtonElement;
    this.forwardButton = h("button", {
      class: "browser-tool",
      attrs: { type: "button", "aria-label": this.text("Вперёд", "Forward") },
      html: icon("chevronRight", 18),
    }) as HTMLButtonElement;
    this.reloadButton = h("button", {
      class: "browser-tool",
      attrs: { type: "button", "aria-label": this.text("Обновить", "Reload") },
      html: icon("refresh", 17),
    }) as HTMLButtonElement;
    this.progress = h("span", { class: "browser-progress" });
    this.findBar = h("div", { class: "browser-find" });
    this.findInput = h("input", {
      class: "browser-find-input",
      attrs: {
        type: "text",
        spellcheck: "false",
        placeholder: this.text("Найти на странице", "Find in page"),
        "aria-label": this.text("Найти на странице", "Find in page"),
      },
    }) as HTMLInputElement;
    this.findCount = h("span", { class: "browser-find-count", text: "" });
    this.menu = h("div", { class: "browser-menu", attrs: { role: "menu" } });
    this.contextMenu = h("div", { class: "browser-context-menu", attrs: { role: "menu", tabindex: "-1" } });
    this.overlayHost = h("div", { class: "browser-overlay-host" });
    this.build();
    this.bindEvents();
    this.applySidebarMode();
  }

  /** Open the app, adopting every browser window the engine already holds. */
  open(): void {
    let pendingPanel = "";
    try {
      pendingPanel = localStorage.getItem(PENDING_PANEL_KEY) ?? "";
      if (pendingPanel !== "") localStorage.removeItem(PENDING_PANEL_KEY);
    } catch {
      pendingPanel = "";
    }
    if (pendingPanel === "permissions") {
      this.panel = "permissions";
      this.ensureSidebarGroupForPanel("permissions");
    }
    if (this.hostOpen) {
      this.wm.focus(HOST_KEY);
      if (pendingPanel === "permissions") this.showPanel("permissions");
      if (this.siteNotificationsEnabled && this.siteNotificationPolicy.size > 0) {
        void this.restoreSiteNotificationPolicy();
      }
      return;
    }
    this.opening = true;
    this.wm.setBrowserAppActive(true);
    this.wm.openShellWindow({
      key: HOST_KEY,
      title: "Infinity Browser",
      width: 1280,
      height: 820,
      content: this.root,
    });
    this.hostOpen = true;
    this.wm.toggleMaximize(HOST_KEY);
    if (this.browserUnsubscribe === null) {
      this.browserUnsubscribe = this.options.domicile.browser.on("change", this.onBrowserChange);
    }
    if (this.downloadsUnsubscribe === null) {
      const downloads = this.options.domicile.downloads;
      if (downloads !== undefined) {
        this.downloadsUnsubscribe = downloads.on("change", () => {
          this.updateDownloadButton();
          if (this.panel === "downloads") this.renderSidebar();
        });
      }
    }
    this.updateDownloadButton();
    if (this.notificationsUnsubscribe === null) {
      const notifications = this.notificationsApi();
      if (notifications !== undefined && typeof notifications.on === "function") {
        this.notificationsUnsubscribe = notifications.on("change", () => {
          this.enforceSiteNotificationPolicy();
        });
      }
    }
    this.enforceSiteNotificationPolicy();
    if (this.siteNotificationsEnabled && this.siteNotificationPolicy.size > 0) {
      // A previous session closed while the global switch was off; its
      // per-site blocks must be put back before the user starts browsing.
      void this.restoreSiteNotificationPolicy();
    }
    if (this.profilesUnsubscribe === null) {
      this.profilesUnsubscribe = this.options.domicile.browser.on(
        "profilesChange",
        () => this.renderSidebar(),
      );
    }
    if (this.extensionCleanups.length === 0) {
      const extensions = this.options.domicile.extensions;
      if (extensions !== undefined) {
        const refresh = (): void => {
          if (this.panel === "extensions") this.renderSidebar();
        };
        this.extensionCleanups.push(
          extensions.on("change", refresh),
          extensions.on("installed", refresh),
          extensions.on("popup", ((request: { id: string; popup: string; profile: string }) => {
            this.openExtensionPopup(request);
          }) as never),
        );
      }
    }
    this.syncTabs();
    this.opening = false;
    if (this.tabs.size > 0) {
      // A tab opened by the page/extension during the host startup is more
      // important than the oldest adopted tab.  syncTabs() records it here
      // because activation is deferred while this.opening is true.
      const deferred = this.deferredActivation !== "" && this.tabs.has(this.deferredActivation)
        ? this.deferredActivation
        : "";
      this.deferredActivation = "";
      const first = deferred !== "" ? deferred : this.tabs.keys().next().value;
      if (first !== undefined && this.activeId === "") this.activate(first);
    } else {
      this.showNewtab();
      if (pendingPanel === "permissions") this.showPanel("permissions");
    }
    this.renderAll();
    void this.loadVault(true);
    if (this.activeId !== "") this.focusView();
  }

  /** Open a URL in a new browser tab, for a shell-side file handler. */
  openUrl(url: string): void {
    this.open();
    this.openTab(url);
  }

  /** Open a local file in the browser, for a shell-side file handler. */
  openFile(path: string): void {
    this.open();
    this.openFileInBrowser(path);
  }

  /** Called by the shell when a managed window closes. */
  hostChanged(): void {
    if (!this.hostOpen || this.opening) return;
    if (this.wm.windows.has(HOST_KEY)) return;
    this.hostOpen = false;
    if (this.browserUnsubscribe !== null) {
      this.browserUnsubscribe();
      this.browserUnsubscribe = null;
    }
    if (this.profilesUnsubscribe !== null) {
      this.profilesUnsubscribe();
      this.profilesUnsubscribe = null;
    }
    if (this.downloadsUnsubscribe !== null) {
      this.downloadsUnsubscribe();
      this.downloadsUnsubscribe = null;
    }
    if (this.notificationsUnsubscribe !== null) {
      this.notificationsUnsubscribe();
      this.notificationsUnsubscribe = null;
    }
    for (const cleanup of this.extensionCleanups) cleanup();
    this.extensionCleanups = [];
    this.closeOverlays();
    this.closeAllTabs();
    this.wm.setBrowserAppActive(false);
  }

  private toggleSidebar(): void {
    this.setSidebarCollapsed(!this.root.classList.contains("sidebar-collapsed"));
  }

  private expandSidebar(): void {
    this.clearSidebarHideTimer();
    this.setSidebarCollapsed(false, false);
  }

  private setSidebarCollapsed(collapsed: boolean, armAutoHide = true): void {
    this.clearSidebarHideTimer();
    this.root.classList.toggle("sidebar-collapsed", collapsed);
    this.sidebar.setAttribute("aria-hidden", collapsed ? "true" : "false");
    if (collapsed) {
      this.closeProfileMenu();
      this.closeShield();
      if (this.menuOpen) this.toggleMenu(false);
    } else if (armAutoHide && this.sidebarMode === "auto") {
      this.armSidebarAutoHide();
    }
  }

  private applySidebarMode(): void {
    this.root.dataset.sidebarMode = this.sidebarMode;
    if (this.sidebarMode === "auto") {
      this.setSidebarCollapsed(true, false);
    } else {
      this.clearSidebarHideTimer();
    }
  }

  /** In auto mode, hide the column after the pointer and focus leave it. */
  private armSidebarAutoHide(): void {
    this.clearSidebarHideTimer();
    if (this.sidebarMode !== "auto") return;
    this.sidebarHideTimer = window.setTimeout(() => {
      this.sidebarHideTimer = undefined;
      if (this.sidebarMode !== "auto") return;
      if (this.sidebar.matches(":hover")) return;
      const active = document.activeElement;
      if (active instanceof Node && this.sidebar.contains(active)) return;
      if (this.menuOpen || this.profilePopover !== null || this.shieldPopover !== null) return;
      this.setSidebarCollapsed(true, false);
    }, 480);
  }

  private clearSidebarHideTimer(): void {
    if (this.sidebarHideTimer === undefined) return;
    window.clearTimeout(this.sidebarHideTimer);
    this.sidebarHideTimer = undefined;
  }

  private setSidebarMode(mode: SidebarMode): void {
    this.sidebarMode = mode;
    try {
      localStorage.setItem(SIDEBAR_MODE_KEY, mode);
    } catch {
      // Private mode: the mode still applies for this session.
    }
    this.applySidebarMode();
    if (mode !== "auto") this.expandSidebar();
  }

  private openSidebarModeMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const collapsed = this.root.classList.contains("sidebar-collapsed");
    const modeItem = (mode: SidebarMode, label: string, iconName: string): MenuItem => ({
      label,
      icon: this.sidebarMode === mode ? "check" : iconName,
      action: () => this.setSidebarMode(mode),
    });
    const items: MenuItem[] = [
      modeItem("pinned", this.text("Показывать всегда", "Always visible"), "panelLeft"),
      modeItem("button", this.text("Скрывать по кнопке", "Toggle with button"), "chevronLeft"),
      modeItem("auto", this.text("Автоскрытие", "Auto-hide"), "eye"),
      { separator: true },
      {
        label: collapsed
          ? this.text("Развернуть панель", "Expand sidebar")
          : this.text("Свернуть панель", "Collapse sidebar"),
        icon: collapsed ? "chevronRight" : "chevronLeft",
        action: () => this.setSidebarCollapsed(!collapsed),
      },
    ];
    const rootRect = this.root.getBoundingClientRect();
    this.showContextMenu(event.clientX - rootRect.left, event.clientY - rootRect.top, items);
  }

  /** Open a sidebar panel and make sure the sidebar is visible. */
  private showPanel(panel: Panel): void {
    this.panel = panel;
    this.ensureSidebarGroupForPanel(panel);
    this.expandSidebar();
    this.renderSidebar();
  }

  private setLayout(layout: BrowserLayout): void {
    if (this.layout === layout) return;
    this.layout = layout;
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
    } catch {
      // Private mode or a locked store: the layout still changes for this session.
    }
    if (layout === "classic") {
      // The classic layout has a visible toolbar; a collapsed tab column is
      // recoverable from that toolbar.
      this.root.classList.remove("sidebar-collapsed");
      this.sidebar.setAttribute("aria-hidden", "false");
    }
    this.root.dataset.layout = layout;
    this.renderAll();
    this.applyLayoutMode();
    this.applySidebarMode();
  }

  /**
   * Move the single toolbar between the classic top bar and the sidebar.
   * Keeping one toolbar (instead of two address bars) preserves focus,
   * history and every event listener across a layout switch.
   */
  private applyLayoutMode(): void {
    this.root.dataset.layout = this.layout;
    this.toolbar.classList.toggle("browser-toolbar-sidebar", this.layout === "sidebar");
    if (this.layout === "sidebar") {
      if (this.toolbar.parentElement !== this.sidebar) {
        this.sidebar.insertBefore(this.toolbar, this.sidebarBody);
      }
    } else if (this.toolbar.parentElement !== this.main) {
      this.main.prepend(this.toolbar);
    }
  }

  private get wm(): WindowManager {
    return this.options.wm;
  }

  private get lang(): "ru" | "en" {
    return this.options.lang();
  }

  private text(ru: string, en: string): string {
    return this.lang === "ru" ? ru : en;
  }

  /* ------------------------------------------------------------------ */
  /* Construction                                                        */
  /* ------------------------------------------------------------------ */

  private build(): void {
    this.root.append(this.sidebar, this.main);
    this.sidebar.append(this.sidebarHead, this.sidebarBody);
    const addressWrap = h(
      "div",
      { class: "browser-address-wrap" },
      this.security,
      this.address,
      this.vaultButton,
      this.bookmarkButton,
    );
    const toolbarEnd = h(
      "div",
      { class: "browser-toolbar-end" },
      this.downloadButton,
      this.shieldButton,
      this.translateButton,
      this.zoomButton,
      h("button", {
        class: "browser-tool",
        attrs: { type: "button", "aria-label": this.text("Найти", "Find") },
        html: icon("search", 17),
        on: { click: () => this.toggleFind(true) },
      }),
      h("button", {
        class: "browser-tool browser-menu-button",
        attrs: { type: "button", "aria-label": this.text("Меню", "Menu") },
        html: icon("menu", 18),
        on: { click: () => this.toggleMenu() },
      }),
    );
    this.toolbar.append(
      this.sidebarToggle,
      this.backButton,
      this.forwardButton,
      this.reloadButton,
      addressWrap,
      toolbarEnd,
      this.progress,
    );
    this.findBar.append(
      h("span", { class: "browser-find-icon", html: icon("search", 14) }),
      this.findInput,
      this.findCount,
      h("button", {
        class: "browser-find-button",
        attrs: { type: "button", "aria-label": this.text("Предыдущее", "Previous") },
        html: icon("chevronUp", 14),
        on: { click: () => this.find(false) },
      }),
      h("button", {
        class: "browser-find-button",
        attrs: { type: "button", "aria-label": this.text("Следующее", "Next") },
        html: icon("chevronDown", 14),
        on: { click: () => this.find(true) },
      }),
      h("button", {
        class: "browser-find-button",
        attrs: { type: "button", "aria-label": this.text("Закрыть", "Close") },
        html: icon("close", 14),
        on: { click: () => this.closeFind() },
      }),
    );
    this.main.append(this.toolbar, this.findBar, this.viewHost, this.newtab, this.sidebarReveal, this.menu);
    this.viewHost.append(this.failure);
    this.root.append(
      this.overlayHost,
      this.extensionWindowHost,
      this.extensionPopupHost,
      this.permissionProbeHost,
      this.contextMenu,
    );
    this.renderAll();
  }

  private bindEvents(): void {
    this.backButton.addEventListener("click", () => this.view()?.goBack?.());
    this.forwardButton.addEventListener("click", () => this.view()?.goForward?.());
    this.reloadButton.addEventListener("click", () => {
      const view = this.view();
      if (view?.loading === true) view.stop?.();
      else view?.reload?.();
    });
    this.vaultButton.addEventListener("click", () => {
      this.panel = "passwords";
      void this.loadVault();
      this.renderSidebar();
    });
    this.bookmarkButton.addEventListener("click", () => this.toggleBookmark());
    this.zoomButton.addEventListener("click", () => this.setZoom(1));
    this.address.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.navigate(this.address.value);
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.renderToolbar();
        this.address.blur();
        this.focusView();
      }
    });
    this.address.addEventListener("focus", () => this.address.select());
    this.address.addEventListener("blur", () => this.renderToolbar());
    this.findInput.addEventListener("input", () => this.find(true));
    this.findInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.closeFind();
      } else if (event.key === "Enter") {
        event.preventDefault();
        this.find(!event.shiftKey);
      }
    });
    this.root.addEventListener("keydown", (event) => {
      if (event.defaultPrevented) return;
      if (this.handleShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    });
    document.addEventListener("pointerdown", (event) => {
      if (!this.hostOpen) return;
      const target = event.target;
      if (target instanceof Element && target.closest(".browser-menu, .browser-context-menu") !== null) {
        return;
      }
      if (this.menuOpen) this.toggleMenu(false);
      this.closeContextMenu();
    });
    this.sidebar.addEventListener("pointerenter", () => {
      this.clearSidebarHideTimer();
      if (this.sidebarMode === "auto" && this.root.classList.contains("sidebar-collapsed")) {
        this.expandSidebar();
      }
    });
    this.sidebar.addEventListener("pointerleave", () => {
      if (this.sidebarMode === "auto") this.armSidebarAutoHide();
    });
    this.sidebar.addEventListener("focusout", () => {
      if (this.sidebarMode === "auto") this.armSidebarAutoHide();
    });
    this.sidebarReveal.addEventListener("pointerenter", () => {
      if (this.sidebarMode === "auto") this.expandSidebar();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Tabs                                                                */
  /* ------------------------------------------------------------------ */

  private syncTabs(): void {
    if (!this.hostOpen) return;
    const windows = this.options.domicile.browser.windows ?? [];
    const seen = new Set<string>();
    const popupIds = new Set<string>();
    const before = this.pendingBefore;
    const previousCount = this.tabs.size;
    const beforeIds = new Set(this.tabs.keys());
    let newest = "";
    let activeNewest = "";
    let removed = false;
    for (const source of windows) {
      const id = asText(source.id);
      if (id === "") continue;
      // App windows belong to the desktop, not to the browser's tab strip.
      if ((source as Tab).isApp === true) continue;
      // A chrome.windows popup (Bitwarden sign-in, an extension side panel)
      // is a floating view, never a tab.
      if ((source as Tab).popupWindow != null) {
        popupIds.add(id);
        this.showExtensionWindow(source as Tab);
        continue;
      }
      seen.add(id);
      let tab = this.tabs.get(id);
      if (tab === undefined) {
        tab = {
          ...source,
          id,
          favicon: asText((source as Tab).favicon),
          description: "",
          isPrivate: (source as Tab).isPrivate === true,
          profile: (source as Tab).profile ?? null,
          isApp: (source as Tab).isApp === true,
        };
        this.tabs.set(id, tab);
      } else {
        tab.title = asText(source.title) || tab.title;
        tab.url = asText(source.url) || tab.url;
        tab.favicon = asText((source as Tab).favicon) || tab.favicon;
        tab.isPrivate = (source as Tab).isPrivate === true;
      }
      if (!this.views.has(id)) this.addView(id);
      // A tab opened by the page itself (target=_blank, window.open or an
      // extension) does not pass through openTab(), so it has no
      // pendingBefore marker.  Any id that was not in the tab strip before
      // this sync is a new tab and should become active immediately, unless
      // the engine explicitly reports it as a background tab.
      if (!beforeIds.has(id) && (source as Tab).active !== false) {
        newest = id;
        if ((source as Tab).active === true) activeNewest = id;
      }
    }
    for (const [id, view] of [...this.views]) {
      if (seen.has(id)) continue;
      const tab = this.tabs.get(id);
      if (tab !== undefined) this.rememberClosed(tab);
      view.remove();
      releaseFor(view);
      this.views.delete(id);
      this.tabs.delete(id);
      this.translatedTabs.delete(id);
      removed = true;
      if (this.activeId === id) this.activeId = "";
    }
    for (const [id, view] of [...this.extensionWindows]) {
      if (popupIds.has(id)) continue;
      view.remove();
      this.extensionWindows.delete(id);
    }
    if (this.extensionWindows.size === 0) {
      this.root.classList.remove("extension-window-open");
      if (this.extensionPopup === null) {
        this.viewHost.inert = false;
        this.viewHost.removeAttribute("aria-hidden");
      }
    }
    if (before !== null && newest !== "") {
      this.pendingBefore = null;
      if (this.pendingTranslate !== null) {
        const pending = this.pendingTranslate;
        this.pendingTranslate = null;
        if (pending.originalId !== "") this.translatedTabs.set(newest, pending);
      }
      this.activate(newest);
    } else if (!this.opening && newest !== "") {
      this.activate(activeNewest !== "" ? activeNewest : newest);
    } else if (this.opening && newest !== "") {
      // Do not override the initial adoption with the last pre-existing tab:
      // only defer a tab the engine marks active, or one that appeared after
      // the host already owned a tab strip.
      if (activeNewest !== "" || beforeIds.size > 0) {
        this.deferredActivation = activeNewest !== "" ? activeNewest : newest;
      }
    } else if (!this.opening && this.newtabActive && this.tabs.size > previousCount) {
      const last = [...this.tabs.keys()].pop();
      if (last !== undefined) this.activate(last);
    }
    if (this.activeId !== "" && !seen.has(this.activeId)) this.activeId = "";
    if (this.activeId === "" && this.tabs.size > 0 && !this.newtabActive && !this.opening) {
      const last = [...this.tabs.keys()].pop();
      if (last !== undefined) this.activate(last);
    }
    if (this.tabs.size === 0 && this.hostOpen && !this.newtabActive) {
      this.showNewtab();
    } else if (removed && this.activeId === "") {
      this.showNewtab();
    }
    this.prunePrivatePermissionRecords();
    this.renderTabs();
    this.renderToolbar();
  }

  /**
   * An extension action popup is not a browser tab.  The engine gives it a
   * kExtensionPopup view when the element carries `extensionpopup`; without
   * that, context-sensitive popups (uBlock, Bitwarden) query their own tab
   * and their controls become inert.
   */
  private openExtensionPopup(request: { id: string; popup: string; profile: string }): void {
    const target = /^(https?|chrome-extension):/i.test(request.popup)
      ? request.popup
      : `chrome-extension://${request.id}/${request.popup.replace(/^\/+/, "")}`;
    if (!/^chrome-extension:\/\//i.test(target)) {
      this.options.notify(this.text(
        "Расширение запросило недопустимый попап",
        "The extension asked for an unsupported popup",
      ));
      return;
    }
    this.closeExtensionPopup();
    const view = document.createElement("webview") as BrowserView;
    // Both attributes are read once, when the element enters the document.
    view.setAttribute("extensionpopup", "");
    if (request.profile !== "") view.setAttribute("profile", request.profile);
    view.setAttribute("src", target);
    view.className = "browser-extension-popup";
    view.style.visibility = "hidden";

    const size = (): void => {
      const contentWidth = view.contentWidth ?? 0;
      const contentHeight = view.contentHeight ?? 0;
      if (contentWidth <= 0 || contentHeight <= 0) {
        // An older engine may not report the size.  Never leave the popup
        // invisible: keep the default panel box once loading has stopped.
        if (view.loading === false) view.style.visibility = "visible";
        return;
      }
      const width = Math.min(800, Math.max(25, contentWidth));
      const height = Math.min(600, Math.max(25, contentHeight));
      view.style.width = `${Math.min(width, window.innerWidth - 24)}px`;
      view.style.height = `${Math.min(height, window.innerHeight - 24)}px`;
      if (view.loading !== true) view.style.visibility = "visible";
    };
    view.addEventListener("domicile-content-size-change", size);
    view.addEventListener("domicile-loading-change", size);
    view.addEventListener("domicile-close", () => this.closeExtensionPopup());
    view.addEventListener("domicile-guest-focus", () => this.wm.focus(HOST_KEY));
    view.addEventListener("domicile-prompt", (event) =>
      this.onPrompt(event as PromptEvent, "extension-popup"),
    );
    view.addEventListener("domicile-permission-request", (event) =>
      this.onPermission(event as PermissionRequestEvent, "extension-popup"),
    );
    view.addEventListener("domicile-dialog", (event) =>
      this.onDialog(event as DialogEvent, "extension-popup"),
    );

    const anchor =
      [...this.root.querySelectorAll<HTMLElement>(".browser-extension-action")]
        .find((element) => element.dataset.extensionId === request.id) ??
      this.root.querySelector<HTMLElement>('.browser-tool-link[data-panel="extensions"]');
    const rect = anchor?.getBoundingClientRect();
    const width = Math.min(400, window.innerWidth - 24);
    view.style.left = `${Math.max(12, Math.min(rect?.left ?? 12, window.innerWidth - width - 12))}px`;
    view.style.top = `${Math.max(12, Math.min((rect?.bottom ?? 44) + 6, window.innerHeight - 120))}px`;
    view.style.width = `${width}px`;
    view.style.height = "480px";

    const backdrop = h("div", {
      class: "browser-extension-popup-backdrop",
      on: { click: () => this.closeExtensionPopup() },
    });
    this.extensionPopup = view;
    this.extensionPopupBackdrop = backdrop;
    this.extensionPopupHost.append(backdrop, view);
    // Engine webviews are live compositor surfaces.  A page view above the
    // popup in paint order swallows pointer input even when the popup host has
    // a higher z-index, so make the page inert and hide its surface while the
    // popup is open.  Both are restored in closeExtensionPopup().
    this.root.classList.add("extension-popup-open");
    this.viewHost.inert = true;
    this.viewHost.setAttribute("aria-hidden", "true");
    this.wm.focus(HOST_KEY);
    queueMicrotask(() => {
      try {
        view.focus();
      } catch {
        // The engine may not have the page yet.
      }
    });
    window.setTimeout(() => {
      if (this.extensionPopup === view) view.style.visibility = "visible";
    }, 800);
  }

  private closeExtensionPopup(): void {
    this.extensionPopup?.remove();
    this.extensionPopupBackdrop?.remove();
    this.extensionPopup = null;
    this.extensionPopupBackdrop = null;
    this.extensionPopupHost.replaceChildren();
    this.root.classList.remove("extension-popup-open");
    if (this.extensionWindows.size === 0) {
      this.viewHost.inert = false;
      this.viewHost.removeAttribute("aria-hidden");
    }
    this.wm.focus(HOST_KEY);
    this.focusView();
  }

  /** An extension's chrome.windows popup: floating, no address bar. */
  private showExtensionWindow(tab: Tab): void {
    let wrap = this.extensionWindows.get(tab.id);
    let created = false;
    if (wrap === undefined) {
      created = true;
      const view = document.createElement("webview") as BrowserView;
      view.setAttribute("window", tab.id);
      view.className = "browser-extension-window-view";
      view.addEventListener("domicile-focus-request", () => this.wm.focus(HOST_KEY));
      view.addEventListener("domicile-close", () => {
        this.options.domicile.browser.close(tab.id);
        window.setTimeout(() => this.syncTabs(), 250);
      });
      const close = h("button", {
        class: "browser-extension-window-close",
        attrs: { type: "button", title: this.text("Закрыть", "Close") },
        html: icon("close", 13),
        on: {
          click: () => {
            this.options.domicile.browser.close(tab.id);
            // If the engine does not publish a windows-change event for a
            // chrome.windows popup, release the hidden page ourselves.
            window.setTimeout(() => this.syncTabs(), 250);
          },
        },
      });
      wrap = h(
        "div",
        { class: "browser-extension-window" },
        h(
          "div",
          { class: "browser-extension-window-bar" },
          h("span", { text: tab.title || "Extension" }),
          close,
        ),
        view,
      );
      wrap.addEventListener("pointerdown", () => this.wm.focus(HOST_KEY));
      this.extensionWindowHost.append(wrap);
      this.extensionWindows.set(tab.id, wrap);
    }
    const title = wrap.querySelector<HTMLElement>(".browser-extension-window-bar > span");
    if (title !== null) title.textContent = tab.title || "Extension";
    const width = tab.width !== undefined && tab.width > 0 ? tab.width : 420;
    const height = tab.height !== undefined && tab.height > 0 ? tab.height : 560;
    const index = this.extensionWindows.size - 1;
    wrap.style.width = `${Math.min(width, window.innerWidth - 24)}px`;
    wrap.style.height = `${Math.min(height, window.innerHeight - 24)}px`;
    wrap.style.left = `${Math.max(12, window.innerWidth - width - 24 - (index % 5) * 22)}px`;
    wrap.style.top = `${Math.max(12, 60 + (index % 5) * 22)}px`;

    // A live page webview is painted by the compositor above shell DOM even
    // when this host has a higher z-index.  Hide and disable the page while a
    // popup window is on screen; otherwise the window looks open but every
    // click lands on the page behind it.  The same rule as action popups.
    this.root.classList.add("extension-window-open");
    this.viewHost.inert = true;
    this.viewHost.setAttribute("aria-hidden", "true");
    if (created) {
      this.wm.focus(HOST_KEY);
      window.requestAnimationFrame(() => {
        try {
          wrap?.querySelector<HTMLElement>("webview")?.focus();
        } catch {
          // The engine may still be attaching the view.
        }
      });
    }
  }

  private extensionDashboardUrl(extension: InstalledExtensionLike): string {
    if (extension.optionsUrl?.startsWith("chrome-extension://")) {
      return extension.optionsUrl;
    }
    if (UBLOCK_IDS.has(extension.id)) {
      return `chrome-extension://${extension.id}/dashboard.html`;
    }
    return "";
  }

  private installedUblock(): InstalledExtensionLike | undefined {
    return (this.options.domicile.extensions?.installed ?? [])
      .find((extension) => UBLOCK_IDS.has(extension.id));
  }

  private installedBitwarden(): InstalledExtensionLike | undefined {
    return (this.options.domicile.extensions?.installed ?? []).find(
      (extension) => extension.id === BITWARDEN_ID || /bitwarden/i.test(extension.name),
    );
  }

  private async disableUblockAndReload(view: BrowserView): Promise<void> {
    const extension = this.installedUblock();
    const profile = this.activeProfile();
    const browser = this.options.domicile.browser;
    if (extension === undefined || profile.id === "" || browser.setExtensionEnabled === undefined) {
      this.options.notify(this.text(
        "uBlock не найден или профиль ещё не готов",
        "uBlock is not installed or the profile is not ready",
      ));
      return;
    }
    try {
      await browser.setExtensionEnabled(profile.id, extension.id, false);
      view.reload?.();
    } catch (error) {
      this.options.notify(error instanceof Error ? error.message : String(error));
    }
  }

  private syncExtensionProfile(tab: Tab | undefined): void {
    const profile = tab?.profile ?? "";
    if (profile === "" || this.options.domicile.extensions === undefined) return;
    if (this.extensionProfile === profile) return;
    this.extensionProfile = profile;
    this.options.domicile.extensions.setProfile(profile);
  }

  private permissionKey(profile: string, origin: string): string {
    return `${profile}\n${origin}`;
  }

  private siteOrigin(url: string): string {
    try {
      const parsed = new URL(url);
      return parsed.protocol === "http:" || parsed.protocol === "https:"
        ? parsed.origin
        : "";
    } catch {
      return "";
    }
  }

  private profileIdForView(id: string): string {
    const tab = this.tabs.get(id);
    const profile = tab?.profile ?? "";
    if (profile !== "") return profile;
    const profiles = this.options.domicile.browser.profiles ?? [];
    if (tab?.isPrivate === true) {
      // An older engine may not name the private profile; never fall back to
      // the normal one, or private origins would be mixed into its list.
      return profiles.find((item) => item.isDefaultPrivate)?.id ??
        profiles.find((item) => item.isPrivate)?.id ??
        "private";
    }
    return (
      profiles.find((item) => item.isDefault)?.id ??
      profiles[0]?.id ??
      "default"
    );
  }

  private profileLabel(id: string): string {
    const profile = (this.options.domicile.browser.profiles ?? [])
      .find((item) => item.id === id);
    return profile?.name || id;
  }

  private profileIsPrivate(id: string): boolean {
    const profile = (this.options.domicile.browser.profiles ?? [])
      .find((item) => item.id === id);
    // "private" is the fallback for an older engine that does not name its
    // private profile; never persist site data under it.
    return profile === undefined ? id === "private" : profile.isPrivate;
  }

  private persistSitePermissions(): void {
    try {
      // A private profile forgets its pages when the last one closes, so its
      // origins must not outlive them in the shell's localStorage.
      const rows = [...this.sitePermissionRecords.values()]
        .filter((record) => !this.profileIsPrivate(record.profile));
      localStorage.setItem(SITE_PERMISSIONS_KEY, JSON.stringify(rows));
    } catch {
      // Private mode: the list still works for this session.
    }
  }

  private persistSiteNotificationPolicy(): void {
    try {
      const rows = [...this.siteNotificationPolicy].flatMap(([key, notifications]) => {
        const newline = key.indexOf("\n");
        if (newline <= 0) return [];
        const profile = key.slice(0, newline);
        const origin = key.slice(newline + 1);
        if (this.profileIsPrivate(profile)) return [];
        return [{ profile, origin, notifications }];
      });
      localStorage.setItem(SITE_NOTIFICATION_POLICY_KEY, JSON.stringify(rows));
    } catch {
      // Private mode: the policy still applies for this session.
    }
  }

  private recordSitePermission(
    profile: string,
    origin: string,
    state: SitePermissionState,
    force = false,
  ): void {
    const site = this.siteOrigin(origin);
    if (profile === "" || site === "") return;
    const key = this.permissionKey(profile, site);
    const existing = this.sitePermissionRecords.get(key);
    // "ask" is not the engine default here (notifications are allowed by
    // default), so a reset row stays visible as "Default" instead of
    // vanishing.  Pages merely visited are never added unless the user asks.
    if (existing === undefined && state === "ask" && !force) return;
    if (existing !== undefined && existing.notifications === state) return;
    this.sitePermissionRecords.set(key, {
      profile,
      origin: site,
      notifications: state,
      updatedAt: Date.now(),
    });
    this.persistSitePermissions();
    if (this.panel === "permissions") this.renderSidebar();
  }

  private refreshSitePermissionRecord(id: string, create: boolean): void {
    const view = this.views.get(id);
    if (view === undefined) return;
    const origin = this.siteOrigin(view.url ?? "");
    if (origin === "") return;
    let values: Record<string, string> = {};
    try {
      values = view.sitePermissions?.() ?? {};
    } catch {
      return;
    }
    const raw = values.notifications;
    if (raw !== "allow" && raw !== "block" && raw !== "ask") return;
    const profile = this.profileIdForView(id);
    const key = this.permissionKey(profile, origin);
    if (!this.siteNotificationsEnabled) {
      // The page itself is blocked by the global policy.  Its remembered
      // choice is what the list must show, and only when asked to add it.
      if (!create) return;
      const remembered = this.siteNotificationPolicy.get(key);
      if (remembered === undefined) return;
      this.recordSitePermission(profile, origin, remembered, true);
      return;
    }
    const pending = this.siteNotificationPolicy.get(key);
    if (pending !== undefined) {
      // A policy restore could not reach this site earlier; apply it now.
      try {
        if (typeof view.setSitePermission !== "function") return;
        view.setSitePermission("notifications", pending);
        this.siteNotificationPolicy.delete(key);
        this.persistSiteNotificationPolicy();
      } catch {
        // Keep it for the next navigation.
      }
      return;
    }
    const existing = this.sitePermissionRecords.get(key);
    // Do not turn every visited page into a notification entry: the engine's
    // default is "allow".  Only explicit grants/blocks and records the user
    // added are listed.
    if (!create && existing === undefined && raw !== "block") return;
    this.recordSitePermission(profile, origin, raw);
  }

  /** Put an open page under the global policy, remembering its choice. */
  private applyGlobalPolicyToView(id: string, view: BrowserView): void {
    if (this.siteNotificationsEnabled) return;
    const origin = this.siteOrigin(view.url ?? "");
    if (origin === "") return;
    const profile = this.profileIdForView(id);
    const key = this.permissionKey(profile, origin);
    let values: Record<string, string> = {};
    try {
      values = view.sitePermissions?.() ?? {};
    } catch {
      return;
    }
    const current = values.notifications;
    if (current !== "allow" && current !== "ask" && current !== "block") return;
    if (!this.siteNotificationPolicy.has(key)) {
      this.siteNotificationPolicy.set(key, current);
      this.persistSiteNotificationPolicy();
    }
    if (current === "block") return;
    try {
      view.setSitePermission?.("notifications", "block");
    } catch {
      // The page navigated between the read and the write.
    }
  }

  /** Absent on an older engine and in a partial test host. */
  private notificationsApi(): DomicileLike["notifications"] | undefined {
    return (this.options.domicile as { notifications?: DomicileLike["notifications"] })
      .notifications;
  }

  private enforceSiteNotificationPolicy(): void {
    if (this.siteNotificationsEnabled) return;
    const notifications = this.notificationsApi();
    if (notifications === undefined || typeof notifications.dismiss !== "function") return;
    const list = notifications.list ?? [];
    const ids = list
      .filter((item) => {
        const browserWindow = (item as { browserWindow?: string }).browserWindow;
        return browserWindow !== undefined && this.tabs.has(browserWindow);
      })
      .map((item) => item.id);
    if (ids.length > 0) notifications.dismiss(ids);
  }

  private setSiteNotificationsEnabled(enabled: boolean): void {
    if (enabled === this.siteNotificationsEnabled) return;
    this.siteNotificationsEnabled = enabled;
    try {
      localStorage.setItem(SITE_NOTIFICATIONS_KEY, enabled ? "on" : "off");
    } catch {
      // Private mode: the switch still applies for this session.
    }
    if (!enabled) {
      this.enforceSiteNotificationPolicy();
      for (const [id, view] of this.views) this.applyGlobalPolicyToView(id, view);
      this.persistSiteNotificationPolicy();
      this.permissionStatus = this.text(
        "Все уведомления сайтов заблокированы.",
        "All site notifications are blocked.",
      );
      this.renderSidebar();
      return;
    }
    void this.restoreSiteNotificationPolicy();
  }

  private async restoreSiteNotificationPolicy(): Promise<void> {
    if (this.permissionBusy) return;
    const entries = [...this.siteNotificationPolicy.entries()];
    if (entries.length === 0) {
      this.permissionStatus = this.text(
        "Уведомления сайтов включены.",
        "Site notifications are on.",
      );
      this.renderSidebar();
      return;
    }
    this.permissionBusy = true;
    this.permissionStatus = this.text("Включаю…", "Turning on…");
    this.renderSidebar();
    let restored = 0;
    try {
      // Hidden probes are heavy: restore a few sites at a time, not the
      // whole list at once.
      const batchSize = 3;
      for (let index = 0; index < entries.length; index += batchSize) {
        const batch = entries.slice(index, index + batchSize);
        await Promise.all(batch.map(async ([key, setting]) => {
          const newline = key.indexOf("\n");
          if (newline <= 0) return;
          const profile = key.slice(0, newline);
          const origin = key.slice(newline + 1);
          if (await this.setPermissionForOrigin(profile, origin, setting)) {
            restored += 1;
            this.siteNotificationPolicy.delete(key);
          }
        }));
        this.permissionStatus = this.text(
          `Включаю… ${Math.min(index + batchSize, entries.length)} из ${entries.length}`,
          `Turning on… ${Math.min(index + batchSize, entries.length)} of ${entries.length}`,
        );
        this.renderSidebar();
      }
      // Failures stay so the next visit or open can try again.
      this.persistSiteNotificationPolicy();
      this.permissionStatus = this.text(
        `Восстановлено: ${restored} из ${entries.length}`,
        `Restored ${restored} of ${entries.length}`,
      );
    } finally {
      this.permissionBusy = false;
      this.renderSidebar();
    }
  }

  private findViewForOrigin(profile: string, origin: string): BrowserView | undefined {
    for (const [id, view] of this.views) {
      if (this.profileIdForView(id) !== profile) continue;
      if (this.siteOrigin(view.url ?? "") === origin) return view;
    }
    return undefined;
  }

  private applyPermissionInProbe(
    profile: string,
    origin: string,
    setting: SitePermissionSetting,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const profiles = this.options.domicile.browser.profiles ?? [];
      // A probe with a profile the engine does not have would silently open
      // in the default profile and store the choice on the wrong site.
      const knownProfile =
        profile === "" ||
        profiles.some((item) => item.id === profile) ||
        (profiles.length === 0 && profile === "default");
      if (!knownProfile) {
        resolve(false);
        return;
      }
      const view = document.createElement("webview") as BrowserView;
      if (profile !== "") view.setAttribute("profile", profile);
      view.setAttribute("src", `${origin}/`);
      view.className = "browser-permission-probe";
      let settled = false;
      let timer = 0;
      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        if (timer !== 0) window.clearTimeout(timer);
        view.remove();
        resolve(ok);
      };
      const apply = (): void => {
        if (settled) return;
        if (
          typeof view.setSitePermission !== "function" ||
          this.siteOrigin(view.url ?? "") !== origin
        ) {
          finish(false);
          return;
        }
        try {
          view.setSitePermission("notifications", setting);
          finish(true);
        } catch {
          finish(false);
        }
      };
      view.addEventListener("domicile-page-change", apply);
      view.addEventListener("domicile-loading-change", () => {
        if (view.loading === false) apply();
      });
      this.permissionProbeHost.append(view);
      timer = window.setTimeout(() => finish(false), 6000);
    });
  }

  private async setPermissionForOrigin(
    profile: string,
    origin: string,
    setting: SitePermissionSetting,
  ): Promise<boolean> {
    const openView = this.findViewForOrigin(profile, origin);
    if (openView !== undefined && typeof openView.setSitePermission === "function") {
      try {
        openView.setSitePermission("notifications", setting);
        return true;
      } catch {
        // Fall through to a short-lived probe below.
      }
    }
    return this.applyPermissionInProbe(profile, origin, setting);
  }

  private async updateNotificationPermission(
    record: SitePermissionRecord,
    setting: SitePermissionSetting,
  ): Promise<void> {
    if (this.permissionBusy) return;
    const key = this.permissionKey(record.profile, record.origin);
    if (!this.siteNotificationsEnabled) {
      // Keep every page blocked; save the choice for when the switch is on.
      this.siteNotificationPolicy.set(key, setting);
      this.persistSiteNotificationPolicy();
      this.recordSitePermission(record.profile, record.origin, setting);
      this.permissionStatus = this.text(
        "Сохранено. Применится, когда уведомления сайтов включены.",
        "Saved. It applies when site notifications are turned on.",
      );
      this.renderSidebar();
      return;
    }
    if (this.siteNotificationPolicy.delete(key)) this.persistSiteNotificationPolicy();
    this.permissionBusy = true;
    this.permissionStatus = this.text("Применяю…", "Applying…");
    this.renderSidebar();
    try {
      const ok = await this.setPermissionForOrigin(record.profile, record.origin, setting);
      if (ok) {
        this.recordSitePermission(record.profile, record.origin, setting);
        this.permissionStatus = this.text("Сохранено", "Saved");
      } else {
        this.permissionStatus = this.text(
          "Не удалось применить. Откройте сайт и повторите.",
          "Could not apply. Open the site and try again.",
        );
      }
    } finally {
      this.permissionBusy = false;
      this.renderSidebar();
    }
  }

  private async clearProfileNotifications(profile: string): Promise<void> {
    if (this.permissionBusy) return;
    const records = [...this.sitePermissionRecords.values()]
      .filter((record) => record.profile === profile);
    if (records.length === 0) return;
    const confirmed = await this.options.confirm({
      title: this.text("Очистить разрешения?", "Clear permissions?"),
      message: this.text(
        `Сбросить все разрешения на уведомления для профиля «${this.profileLabel(profile)}»?`,
        `Reset all notification permissions for “${this.profileLabel(profile)}”?`,
      ),
      detail: this.text(
        "Сайты снова будут спрашивать разрешение.",
        "Sites will ask for permission again.",
      ),
      confirmText: this.text("Очистить", "Clear"),
      cancelText: this.text("Отмена", "Cancel"),
      danger: true,
    });
    if (!confirmed || this.permissionBusy) return;
    if (!this.siteNotificationsEnabled) {
      // The policy restores every cleared origin to "ask" when the global
      // switch is turned on, whether or not the site is still open now.
      for (const record of records) {
        const key = this.permissionKey(profile, record.origin);
        this.sitePermissionRecords.delete(key);
        this.siteNotificationPolicy.set(key, "ask");
      }
      this.persistSitePermissions();
      this.persistSiteNotificationPolicy();
      this.permissionStatus = this.text(
        `Очищено: ${records.length}`,
        `Cleared ${records.length}`,
      );
      this.renderSidebar();
      return;
    }
    this.permissionBusy = true;
    this.permissionStatus = this.text("Очищаю…", "Clearing…");
    this.renderSidebar();
    const profiles = this.options.domicile.browser.profiles ?? [];
    const profileStillExists =
      profiles.some((item) => item.id === profile) ||
      (profiles.length === 0 && profile === "default");
    let cleared = 0;
    let policyChanged = false;
    try {
      for (const record of records) {
        if (
          profileStillExists &&
          !(await this.setPermissionForOrigin(record.profile, record.origin, "ask"))
        ) {
          continue;
        }
        const key = this.permissionKey(profile, record.origin);
        this.sitePermissionRecords.delete(key);
        if (this.siteNotificationPolicy.delete(key)) policyChanged = true;
        cleared += 1;
      }
      this.persistSitePermissions();
      if (policyChanged) this.persistSiteNotificationPolicy();
      this.permissionStatus = this.text(
        `Очищено: ${cleared} из ${records.length}`,
        `Cleared ${cleared} of ${records.length}`,
      );
    } finally {
      this.permissionBusy = false;
      this.renderSidebar();
    }
  }

  private prunePrivatePermissionRecords(): void {
    const live = new Set<string>();
    for (const tab of this.tabs.values()) {
      if (tab.isPrivate === true && tab.profile != null) live.add(tab.profile);
    }
    let changed = false;
    for (const [key, record] of [...this.sitePermissionRecords]) {
      if (this.profileIsPrivate(record.profile) && !live.has(record.profile)) {
        this.sitePermissionRecords.delete(key);
        changed = true;
      }
    }
    let policyChanged = false;
    for (const key of [...this.siteNotificationPolicy.keys()]) {
      const newline = key.indexOf("\n");
      const profile = newline > 0 ? key.slice(0, newline) : "";
      if (this.profileIsPrivate(profile) && !live.has(profile)) {
        this.siteNotificationPolicy.delete(key);
        policyChanged = true;
      }
    }
    if (policyChanged) this.persistSiteNotificationPolicy();
    if (changed) {
      this.persistSitePermissions();
      if (this.panel === "permissions") this.renderSidebar();
    }
  }

  private addCurrentSitePermission(): void {
    if (this.activeId === "") {
      this.options.notify(this.text("Сначала откройте страницу", "Open a page first"));
      return;
    }
    const view = this.view();
    if (view === undefined) return;
    this.applyGlobalPolicyToView(this.activeId, view);
    this.refreshSitePermissionRecord(this.activeId, true);
    const origin = this.siteOrigin(view.url ?? "");
    if (origin === "") {
      this.options.notify(this.text(
        "У этой страницы нет сайта с разрешениями",
        "This page has no site permissions",
      ));
      return;
    }
    this.renderSidebar();
  }

  private rememberClosed(tab: Tab): void {
    if (tab.isPrivate === true || tab.url === "" || tab.url === "about:blank") return;
    this.closedTabs = [
      { url: tab.url, title: tab.title || tab.url, isPrivate: false },
      ...this.closedTabs,
    ].slice(0, MAX_CLOSED_TABS);
  }

  private addView(id: string): void {
    const view = document.createElement("webview") as BrowserView;
    view.setAttribute("window", id);
    // Yandex and several portals open their menus/links with target=_blank or
    // window.open.  Without this the engine silently drops the click; the
    // browser app adopts the resulting window through browser.windows.
    view.setAttribute("allowpopups", "");
    view.className = "browser-view";
    view.style.display = "none";
    view.addEventListener("domicile-page-change", () => this.onPageChange(id));
    view.addEventListener("domicile-history-change", () => {
      if (id === this.activeId) this.renderToolbar();
    });
    view.addEventListener("domicile-loading-change", () => {
      if (id === this.activeId) this.renderToolbar();
    });
    view.addEventListener("domicile-load-progress-change", () => {
      if (id === this.activeId) this.renderProgress();
    });
    view.addEventListener("domicile-favicon-change", () => {
      const tab = this.tabs.get(id);
      if (tab === undefined) return;
      tab.favicon = view.favicon ?? "";
      this.renderTabs();
    });
    view.addEventListener("domicile-description-change", () => {
      const tab = this.tabs.get(id);
      if (tab !== undefined) tab.description = view.description ?? tab.description;
    });
    view.addEventListener("domicile-page-failure-change", () => {
      if (id === this.activeId) this.renderFailure();
    });
    view.addEventListener("domicile-render-process-change", () => {
      if (id === this.activeId) this.renderFailure();
    });
    view.addEventListener("domicile-zoom-change", () => {
      if (id === this.activeId) this.renderToolbar();
    });
    view.addEventListener("domicile-zoom-in-request", () => {
      if (id === this.activeId) this.zoomBy(0.1);
    });
    view.addEventListener("domicile-zoom-out-request", () => {
      if (id === this.activeId) this.zoomBy(-0.1);
    });
    view.addEventListener("domicile-focus-request", () => {
      if (this.tabs.has(id)) this.activate(id);
    });
    view.addEventListener("domicile-find-change", () => {
      if (id === this.activeId) this.renderFindCount();
    });
    view.addEventListener("domicile-page-fullscreen-change", () => {
      if (id === this.activeId) this.applyPageFullscreen();
    });
    view.addEventListener("domicile-site-permissions-change", () => {
      if (!this.siteNotificationsEnabled) this.applyGlobalPolicyToView(id, view);
      else this.refreshSitePermissionRecord(id, false);
      if (id === this.activeId && (this.panel === "site" || this.panel === "permissions")) {
        this.renderSidebar();
      }
    });
    view.addEventListener("domicile-site-privacy-change", () => {
      if (id !== this.activeId) return;
      this.updateShield();
      if (this.shieldPopover !== null) this.renderShield();
    });
    view.addEventListener("domicile-guest-focus", () => {
      this.wm.focus(HOST_KEY);
      this.syncExtensionProfile(this.tabs.get(id));
      if (this.menuOpen) this.toggleMenu(false);
      this.closeContextMenu();
    });
    view.addEventListener("domicile-guest-keydown", (event) => {
      if (id !== this.activeId) return;
      const key = event as KeyboardEvent;
      if (this.handleShortcut(key)) {
        key.preventDefault();
        key.stopPropagation();
      }
    });
    view.addEventListener("domicile-context-menu", (event) =>
      this.onContextMenu(event as ContextMenuEvent),
    );
    view.addEventListener("domicile-dialog", (event) => this.onDialog(event as DialogEvent, id));
    view.addEventListener("domicile-sign-in", (event) => this.onSignIn(event as SignInEvent, id));
    view.addEventListener("domicile-permission-request", (event) =>
      this.onPermission(event as PermissionRequestEvent, id),
    );
    view.addEventListener("domicile-external-app", (event) =>
      this.onExternalApp(event as ExternalAppEvent, id),
    );
    view.addEventListener("domicile-prompt", (event) => this.onPrompt(event as PromptEvent, id));
    view.addEventListener("domicile-picker", (event) => this.onPicker(event as PickerEvent, id));
    view.addEventListener("domicile-picker-withdrawn", () => {
      if (this.picker?.viewId === id) this.closeOverlay();
    });
    view.addEventListener("domicile-file-chooser", (event) =>
      this.onFileChooser(event as FileChooserEvent, id),
    );
    view.addEventListener("domicile-file-chooser-withdrawn", () => {
      if (this.chooser?.viewId === id) this.closeOverlay();
    });
    this.views.set(id, view);
    this.viewHost.append(view);
    queueMicrotask(() => {
      const tab = this.tabs.get(id);
      if (tab === undefined) return;
      tab.url = view.url ?? tab.url;
      tab.title = view.title || tab.title;
      tab.favicon = view.favicon ?? tab.favicon;
      tab.description = view.description ?? tab.description;
      this.applyGlobalPolicyToView(id, view);
      if (id === this.activeId) this.renderToolbar();
      this.renderTabs();
    });
  }

  private onPageChange(id: string): void {
    const view = this.views.get(id);
    const tab = this.tabs.get(id);
    if (view === undefined || tab === undefined) return;
    tab.url = view.url ?? tab.url;
    tab.title = view.title || tab.title;
    tab.favicon = view.favicon ?? tab.favicon;
    tab.description = view.description ?? tab.description;
    this.refreshSitePermissionRecord(id, false);
    this.applyGlobalPolicyToView(id, view);
    if (id === this.activeId) {
      this.pendingAddress = "";
      // A window-only exception must not silently become the default for the
      // next site.  The shield starts on site scope for every new page.
      this.shieldScope = "site";
      if (document.activeElement !== this.address) this.address.value = tab.url;
      if (tab.isPrivate !== true) this.recordVisit(tab.url, tab.title);
      this.renderToolbar();
      this.renderFailure();
    }
    this.renderTabs();
    if (this.panel === "site" && id === this.activeId) this.renderSidebar();
  }

  private activate(id: string): void {
    if (!this.tabs.has(id)) return;
    if (id !== this.activeId) this.closeExtensionPopup();
    this.closeTranslate();
    this.activeId = id;
    this.newtabActive = false;
    this.pendingAddress = "";
    this.syncExtensionProfile(this.tabs.get(id));
    for (const [viewId, view] of this.views) {
      view.style.display = viewId === id ? "flex" : "none";
    }
    this.newtab.hidden = true;
    // A tab switch does not change the new-tab page or the menu.  Rebuild only
    // the chrome that depends on the active view; a full renderAll() here made
    // every switch re-create the sidebar and toolbar.
    this.renderToolbar();
    this.renderTabs();
    this.renderProgress();
    this.applyPageFullscreen();
    this.renderFailure();
    this.focusView();
  }

  private showNewtab(): void {
    this.closeExtensionPopup();
    this.closeTranslate();
    this.panel = "tabs";
    this.activeId = "";
    this.newtabActive = true;
    this.pendingAddress = "";
    for (const view of this.views.values()) view.style.display = "none";
    this.newtab.hidden = false;
    this.address.value = "";
    this.renderAll();
    this.applyPageFullscreen();
    this.renderFailure();
    this.focusNewtabSearch();
  }

  /** Put the caret in the new-tab search without rebuilding the page. */
  private focusNewtabSearch(): void {
    this.newtab.querySelector<HTMLInputElement>(".browser-newtab-search")?.focus();
  }

  /** Close the synthetic new-tab entry by returning to the last real tab. */
  private closeNewtab(): void {
    if (!this.newtabActive) return;
    const last = [...this.tabs.keys()].pop();
    if (last !== undefined) this.activate(last);
  }

  private focusView(): void {
    if (this.activeId === "") return;
    const view = this.views.get(this.activeId);
    if (view === undefined) return;
    try {
      this.wm.focus(HOST_KEY);
      view.focus();
    } catch {
      // The engine may not have the page yet.
    }
  }

  private openTab(url: string, privateTab = false): void {
    const target = browserNormaliseInput(url);
    if (target === "") {
      this.showNewtab();
      return;
    }
    if (isDangerousScheme(target)) {
      this.options.notify(this.text("Этот адрес не открывается в браузере", "This address cannot open in the browser"));
      return;
    }
    this.pendingBefore = new Set(this.tabs.keys());
    const before = this.pendingBefore;
    try {
      if (privateTab) {
        if (this.options.domicile.browser.openPrivate !== undefined) {
          this.options.domicile.browser.openPrivate(target);
        } else {
          this.options.domicile.browser.open(target);
        }
      } else {
        const profile = this.activeProfile().id;
        this.options.domicile.browser.open(
          target,
          profile === "" ? undefined : { profile },
        );
      }
      // A synchronous engine (or a fast window) may already have listed the
      // window; adopt and activate it now instead of waiting for the event.
      this.syncTabs();
    } catch (error) {
      this.pendingBefore = null;
      this.options.notify(error instanceof Error ? error.message : String(error));
      return;
    }
    // Cold engine starts and slow package/DNS paths can legitimately take
    // longer than four seconds.  Keep the pending marker alive long enough to
    // avoid a false failure while the window is still opening.
    window.setTimeout(() => {
      if (this.pendingBefore !== before) return;
      this.pendingBefore = null;
      if (this.hostOpen && this.tabs.size <= before.size) {
        this.options.notify(this.text("Вкладка ещё открывается…", "The tab is still opening…"));
      }
    }, 10_000);
  }

  private openPrivateTab(): void {
    this.pendingBefore = new Set(this.tabs.keys());
    const before = this.pendingBefore;
    try {
      if (this.options.domicile.browser.openPrivate !== undefined) {
        this.options.domicile.browser.openPrivate("about:blank");
      } else {
        this.options.domicile.browser.open("about:blank");
      }
      this.syncTabs();
    } catch (error) {
      this.pendingBefore = null;
      this.options.notify(error instanceof Error ? error.message : String(error));
      return;
    }
    window.setTimeout(() => {
      if (this.pendingBefore !== before) return;
      this.pendingBefore = null;
      if (this.hostOpen && this.tabs.size <= before.size) {
        this.options.notify(this.text("Не удалось открыть приватную вкладку", "Could not open the private tab"));
      }
    }, 4000);
  }

  private closeTab(id: string): void {
    this.options.domicile.browser.close(id);
  }

  private closeAllTabs(): void {
    this.closeExtensionPopup();
    this.closeTranslate();
    for (const view of this.extensionWindows.values()) view.remove();
    this.extensionWindows.clear();
    for (const id of [...this.tabs.keys()]) {
      try {
        this.options.domicile.browser.close(id);
      } catch {
        // The engine may have closed it already.
      }
    }
    for (const view of this.views.values()) {
      view.remove();
      releaseFor(view);
    }
    this.views.clear();
    this.tabs.clear();
    this.activeId = "";
    this.newtabActive = true;
    this.closedTabs = [];
  }

  private navigate(value: string): void {
    const target = browserNormaliseInput(value);
    if (target === "") return;
    const scheme = browserScheme(target);
    if (isDangerousScheme(target)) {
      this.options.notify(this.text("Этот адрес не открывается в браузере", "This address cannot open in the browser"));
      return;
    }
    if (
      scheme !== "" &&
      scheme !== "http" &&
      scheme !== "https" &&
      scheme !== "about" &&
      scheme !== "file" &&
      scheme !== "chrome-extension"
    ) {
      void this.options.run(["xdg-open", target]).catch(() => {
        this.options.notify(this.text("Нет приложения для этой ссылки", "No application handles this link"));
      });
      this.renderToolbar();
      return;
    }
    if (this.activeId === "" || this.newtabActive) {
      this.openTab(target);
      return;
    }
    const view = this.view();
    if (view !== undefined) {
      // Show the typed address while the page loads, then the committed one.
      this.pendingAddress = target;
      this.address.blur();
      this.failure.hidden = true;
      try {
        view.src = target;
      } catch {
        this.pendingAddress = "";
        this.renderToolbar();
        this.options.notify(this.text("Не удалось открыть адрес", "Could not open the address"));
        return;
      }
      this.address.value = target;
    }
  }

  private cycleTab(direction: 1 | -1): void {
    const ids = [...this.tabs.keys()];
    if (ids.length === 0) return;
    const index = ids.indexOf(this.activeId);
    const next = (index + direction + ids.length) % ids.length;
    const id = ids[next];
    if (id !== undefined) this.activate(id);
  }

  private reopenClosedTab(): void {
    const tab = this.closedTabs.shift();
    if (tab === undefined) return;
    this.openTab(tab.url, tab.isPrivate);
  }

  /* ------------------------------------------------------------------ */
  /* Keyboard                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * Match shortcuts by `KeyboardEvent.code` first, so Ctrl+W and friends work
   * with the Russian keymap as well as the US one.
   */
  private handleShortcut(event: KeyboardEvent): boolean {
    const code = event.code;
    const key = event.key.toLowerCase();
    const command = event.ctrlKey || event.metaKey;
    if (event.key === "Escape") {
      if (this.chooser !== null || this.picker !== null) {
        this.cancelOverlay();
        return true;
      }
      if (this.menuOpen) {
        this.toggleMenu(false);
        return true;
      }
      if (this.contextEvent !== null) {
        this.closeContextMenu();
        return true;
      }
      if (this.findOpen) {
        this.closeFind();
        return true;
      }
      return false;
    }
    if (this.chooser !== null || this.picker !== null) return false;
    if (event.altKey && (key === "arrowleft" || code === "ArrowLeft")) {
      this.view()?.goBack?.();
      return true;
    }
    if (event.altKey && (key === "arrowright" || code === "ArrowRight")) {
      this.view()?.goForward?.();
      return true;
    }
    if (event.key === "F5") {
      this.view()?.reload?.();
      return true;
    }
    if (!command) return false;
    const is = (...codes: string[]): boolean => codes.includes(code);
    if (event.shiftKey) {
      if (is("Equal", "NumpadAdd")) {
        this.zoomBy(0.1);
        return true;
      }
      if (is("Minus", "NumpadSubtract")) {
        this.zoomBy(-0.1);
        return true;
      }
      if (is("KeyN")) {
        this.openPrivateTab();
        return true;
      }
      if (is("KeyT")) {
        this.reopenClosedTab();
        return true;
      }
      if (is("KeyI")) {
        this.view()?.inspect?.();
        return true;
      }
      if (is("Tab")) {
        this.cycleTab(-1);
        return true;
      }
      return false;
    }
    if (is("KeyL")) {
      this.address.focus();
      this.address.select();
      return true;
    }
    if (is("KeyT")) {
      this.showNewtab();
      return true;
    }
    if (is("KeyW")) {
      if (this.activeId !== "") this.closeTab(this.activeId);
      return true;
    }
    if (is("KeyR") || event.key === "F5") {
      this.view()?.reload?.();
      return true;
    }
    if (is("KeyF")) {
      this.toggleFind(true);
      return true;
    }
    if (is("KeyD")) {
      this.toggleBookmark();
      return true;
    }
    if (is("KeyP")) {
      this.safely(() => this.view()?.print?.());
      return true;
    }
    if (is("Tab")) {
      this.cycleTab(1);
      return true;
    }
    if (is("Equal", "NumpadAdd")) {
      this.zoomBy(0.1);
      return true;
    }
    if (is("Minus", "NumpadSubtract")) {
      this.zoomBy(-0.1);
      return true;
    }
    if (is("Digit0", "Numpad0")) {
      this.setZoom(1);
      return true;
    }
    if (/^Digit[1-9]$/.test(code)) {
      const index = Number(code.slice(5)) - 1;
      const ids = [...this.tabs.keys()];
      const id = index === 8 ? ids[ids.length - 1] : ids[index];
      if (id !== undefined) this.activate(id);
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  private view(): BrowserView | undefined {
    return this.activeId === "" ? undefined : this.views.get(this.activeId);
  }

  private activeTab(): Tab | undefined {
    return this.activeId === "" ? undefined : this.tabs.get(this.activeId);
  }

  private renderAll(): void {
    this.renderSidebar();
    this.renderToolbar();
    this.renderNewtab();
    this.renderMenu();
  }

  private renderSidebar(): void {
    const collapsed = this.root.classList.contains("sidebar-collapsed");
    replace(
      this.sidebarHead,
      h("span", { class: "browser-logo", html: icon("infinity", 20) }),
      h("span", { class: "browser-brand", text: "Infinity" }),
      h("button", {
        class: "browser-layout-toggle",
        attrs: {
          type: "button",
          title: this.layout === "sidebar"
            ? this.text("Классический вид", "Classic layout")
            : this.text("Вид с боковой панелью", "Sidebar layout"),
          "aria-label": this.layout === "sidebar"
            ? this.text("Классический вид", "Classic layout")
            : this.text("Вид с боковой панелью", "Sidebar layout"),
        },
        html: icon(this.layout === "sidebar" ? "columns" : "panelLeft", 16),
        on: {
          click: () => this.setLayout(this.layout === "sidebar" ? "classic" : "sidebar"),
        },
      }),
      h("button", {
        class: "browser-layout-toggle browser-sidebar-collapse",
        attrs: {
          type: "button",
          title: this.text("Свернуть боковую панель", "Collapse sidebar"),
          "aria-label": this.text("Свернуть боковую панель", "Collapse sidebar"),
        },
        html: icon("chevronLeft", 16),
        on: {
          click: () => this.setSidebarCollapsed(true),
          contextmenu: (event) => this.openSidebarModeMenu(event as MouseEvent),
        },
      }),
      h("button", {
        class: "browser-sidebar-new",
        attrs: { type: "button", title: this.text("Новая вкладка", "New tab") },
        html: icon("plus", 15),
        on: { click: () => this.showNewtab() },
      }),
    );
    const content = h("div", { class: "browser-sidebar-content" });
    if (this.sidebarContentHeight > 0) {
      const height = Math.min(
        this.sidebarContentHeight,
        Math.max(140, window.innerHeight - 180),
      );
      content.style.height = `${height}px`;
      content.style.flex = "0 0 auto";
    }
    let resizingSidebar = false;
    content.addEventListener("pointerdown", (event) => {
      const rect = content.getBoundingClientRect();
      resizingSidebar = event.clientX >= rect.right - 18 && event.clientY >= rect.bottom - 18;
    });
    const rememberHeight = (): void => {
      if (!resizingSidebar) return;
      resizingSidebar = false;
      this.rememberSidebarHeight(content);
    };
    content.addEventListener("pointerup", rememberHeight);
    content.addEventListener("mouseup", rememberHeight);
    if (this.panel === "tabs") {
      content.append(
        h(
          "div",
          { class: "browser-side-label" },
          h("span", { text: this.text("Вкладки", "Tabs") }),
          h("span", { text: String(this.tabs.size) }),
        ),
        this.tabList(),
      );
    } else {
      content.append(this.renderPanel());
    }
    const groups = h("div", { class: "browser-sidebar-groups" });
    for (const group of ["library", "tools", "assistant"] as const) {
      const meta = this.sidebarGroupMeta(group);
      const expanded = this.expandedSidebarGroups.has(group);
      const head = h(
        "button",
        {
          class: `browser-sidebar-group-head ${expanded ? "expanded" : ""}`.trim(),
          attrs: {
            type: "button",
            title: meta.label,
            "aria-expanded": expanded,
          },
          dataset: { group },
          on: { click: () => this.toggleSidebarGroup(group) },
        },
        h("span", { class: "browser-tool-icon", html: icon(meta.icon, 16) }),
        h("span", { text: meta.label }),
        h("span", {
          class: "browser-group-chevron",
          html: icon(expanded ? "chevronDown" : "chevronRight", 13),
        }),
      );
      const children = h(
        "div",
        {
          class: `browser-sidebar-group-children ${expanded ? "" : "collapsed"}`.trim(),
        },
        ...SIDEBAR_GROUP_PANELS[group].map((panel) =>
          this.toolButton(
            panel,
            this.sidebarPanelMeta(panel).icon,
            this.sidebarPanelMeta(panel).label,
          ),
        ),
      );
      groups.append(h("div", { class: "browser-sidebar-group-wrap" }, head, children));
    }

    const tools = h(
      "div",
      { class: "browser-sidebar-tools" },
      this.toolButton("tabs", "layers", this.text("Вкладки", "Tabs")),
      groups,
      this.toolAction("globe", this.text("Перевести страницу", "Translate page"), () => this.translatePage()),
    );
    const foot = this.profileFoot();
    replace(this.sidebarBody, content, tools, foot);
    if (collapsed) this.sidebar.setAttribute("aria-hidden", "true");
    this.applyLayoutMode();
    this.tabSignature = this.tabListSignature();
  }

  private toolAction(iconKey: string, label: string, run: () => void): HTMLElement {
    return h(
      "button",
      {
        class: "browser-tool-link",
        attrs: { type: "button", title: label },
        on: { click: run },
      },
      h("span", { class: "browser-tool-icon", html: icon(iconKey, 16) }),
      h("span", { text: label }),
    );
  }

  private sidebarGroupMeta(group: SidebarGroup): { icon: string; label: string } {
    if (group === "library") {
      return { icon: "layers", label: this.text("Библиотека", "Library") };
    }
    if (group === "tools") {
      return { icon: "grid", label: this.text("Инструменты", "Tools") };
    }
    return { icon: "spark", label: this.text("Помощник", "Assistant") };
  }

  private sidebarPanelMeta(panel: Panel): { icon: string; label: string } {
    switch (panel) {
      case "bookmarks":
        return { icon: "star", label: this.text("Закладки", "Bookmarks") };
      case "history":
        return { icon: "clock", label: this.text("История", "History") };
      case "downloads":
        return { icon: "download", label: this.text("Загрузки", "Downloads") };
      case "passwords":
        return { icon: "lock", label: this.text("Пароли", "Passwords") };
      case "extensions":
        return { icon: "grid", label: this.text("Расширения", "Extensions") };
      case "permissions":
        return { icon: "bell", label: this.text("Уведомления сайтов", "Site notifications") };
      case "agent":
        return { icon: "spark", label: "Infinity AI" };
      case "site":
        return { icon: "shield", label: this.text("Настройки сайта", "Site settings") };
      default:
        return { icon: "layers", label: this.text("Вкладки", "Tabs") };
    }
  }

  private rememberSidebarHeight(content: HTMLElement): void {
    const measured = Math.round(content.getBoundingClientRect().height);
    const height = Math.max(140, Math.min(measured, Math.max(140, window.innerHeight - 180)));
    if (measured < 140) return;
    if (height === this.sidebarContentHeight) return;
    this.sidebarContentHeight = height;
    content.style.height = `${height}px`;
    content.style.flex = "0 0 auto";
    try {
      localStorage.setItem(SIDEBAR_HEIGHT_KEY, String(height));
    } catch {
      // Private mode: the height still holds for this session.
    }
  }

  private toggleSidebarGroup(group: SidebarGroup): void {
    if (this.expandedSidebarGroups.has(group)) this.expandedSidebarGroups.delete(group);
    else this.expandedSidebarGroups.add(group);
    this.persistSidebarGroups();
    this.renderSidebar();
  }

  private ensureSidebarGroupForPanel(panel: Panel): void {
    for (const group of Object.keys(SIDEBAR_GROUP_PANELS) as SidebarGroup[]) {
      if (!SIDEBAR_GROUP_PANELS[group].includes(panel)) continue;
      if (this.expandedSidebarGroups.has(group)) return;
      this.expandedSidebarGroups.add(group);
      this.persistSidebarGroups();
      return;
    }
  }

  private persistSidebarGroups(): void {
    try {
      localStorage.setItem(
        SIDEBAR_GROUPS_KEY,
        JSON.stringify([...this.expandedSidebarGroups]),
      );
    } catch {
      // Private mode: the groups still work for this session.
    }
  }

  private toolButton(panel: Panel, iconName: string, label: string): HTMLElement {
    return h(
      "button",
      {
        class: `browser-tool-link ${this.panel === panel ? "active" : ""}`.trim(),
        attrs: { type: "button", title: label },
        dataset: { panel },
        on: {
          click: () => {
            this.panel = panel;
            this.ensureSidebarGroupForPanel(panel);
            if (panel === "passwords") void this.loadVault();
            if (panel === "extensions") {
              this.options.domicile.extensions?.setProfile(this.activeProfile().id);
            }
            this.renderSidebar();
          },
        },
      },
      h("span", { class: "browser-tool-icon", html: icon(iconName, 16) }),
      h("span", { text: label }),
      panel === "passwords" && this.vaultUnlocked && this.vaultEntries.length > 0
        ? h("span", { class: "browser-tool-count", text: String(this.vaultEntries.length) })
        : null,
    );
  }

  private activeProfile(): BrowserProfileLike {
    const id = this.activeTab()?.profile ?? "";
    const profiles = this.options.domicile.browser.profiles ?? [];
    return (
      profiles.find((profile) => profile.id === id) ??
      profiles.find((profile) => profile.isDefault) ??
      profiles[0] ?? {
        id: "",
        name: this.text("Личный профиль", "Personal profile"),
        color: "#7aa2ff",
        isPrivate: false,
        isDefault: true,
        isDefaultPrivate: false,
      }
    );
  }

  private profileFoot(): HTMLElement {
    const profile = this.activeProfile();
    return h(
      "button",
      {
        class: "browser-sidebar-foot browser-profile-button",
        attrs: {
          type: "button",
          title: this.text("Профиль браузера", "Browser profile"),
        },
        on: { click: () => this.toggleProfileMenu() },
      },
      h("span", {
        class: "browser-avatar",
        style: { background: profile.color },
        text: (profile.name || "I").slice(0, 1).toUpperCase(),
      }),
      h(
        "span",
        { class: "browser-profile-copy" },
        h("span", { class: "browser-profile-name", text: profile.name }),
        h("span", {
          class: "browser-profile-state",
          text:
            this.lang === "ru"
              ? `${this.tabs.size} вкл. · ${this.bookmarks.length} закл.`
              : `${this.tabs.size} tabs · ${this.bookmarks.length} bookmarks`,
        }),
      ),
      h("span", { class: "browser-profile-chevron", html: icon("chevronRight", 14) }),
    );
  }

  private toggleProfileMenu(): void {
    if (this.profilePopover !== null) {
      this.closeProfileMenu();
      return;
    }
    this.renderProfileMenu();
  }

  private closeProfileMenu(): void {
    this.profilePopover?.remove();
    this.profileBackdrop?.remove();
    this.profilePopover = null;
    this.profileBackdrop = null;
  }

  private renderProfileMenu(): void {
    this.closeProfileMenu();
    const anchor = this.sidebar.querySelector(".browser-profile-button");
    if (anchor === null || this.root.classList.contains("sidebar-collapsed")) return;
    const rect = anchor.getBoundingClientRect();
    const backdrop = h("div", {
      class: "browser-shield-backdrop",
      on: { click: () => this.closeProfileMenu() },
    });
    const popover = h("div", {
      class: "browser-profile-popover",
      attrs: { role: "dialog", "aria-label": this.text("Профили браузера", "Browser profiles") },
    });
    popover.style.left = `${Math.max(12, rect?.left ?? 12)}px`;
    popover.style.bottom = `${Math.max(12, window.innerHeight - (rect?.top ?? window.innerHeight - 64) + 8)}px`;

    const profiles = this.options.domicile.browser.profiles ?? [];
    const active = this.activeProfile();
    popover.append(
      h(
        "div",
        { class: "browser-shield-head" },
        h("span", { class: "browser-shield-icon", html: icon("user", 16) }),
        h(
          "div",
          {},
          h("b", { text: this.text("Профили браузера", "Browser profiles") }),
          h("small", {
            text:
              profiles.length === 0
                ? this.text("Движок ещё не прислал профили", "The engine has not listed profiles yet")
                : this.text(
                    "У каждого профиля свои входы, данные сайтов и расширения",
                    "Each profile has its own sign-ins, site data and extensions",
                  ),
          }),
        ),
      ),
    );
    for (const profile of profiles) {
      popover.append(
        h(
          "button",
          {
            class: `browser-profile-row ${profile.id === active.id ? "active" : ""}`.trim(),
            attrs: { type: "button" },
            on: {
              click: () => {
                const id = this.activeId;
                if (id !== "") {
                  this.options.domicile.browser.reopen?.(id, profile.id);
                } else {
                  this.options.domicile.browser.open("about:blank", { profile: profile.id });
                }
                this.options.domicile.extensions?.setProfile(profile.id);
                this.closeProfileMenu();
                window.setTimeout(() => this.renderSidebar(), 60);
              },
            },
          },
          h("span", { class: "browser-profile-dot", style: { background: profile.color } }),
          h(
            "span",
            { class: "browser-profile-row-copy" },
            h("b", { text: profile.name }),
            h("small", {
              text: profile.isPrivate
                ? this.text("Приватный · данные не сохраняются", "Private · nothing is kept")
                : profile.isDefault
                  ? this.text("По умолчанию", "Default")
                  : this.text("Профиль", "Profile"),
            }),
          ),
          profile.id === active.id
            ? h("span", { class: "browser-profile-check", html: icon("check", 14) })
            : null,
        ),
      );
    }
    const site = browserHost(this.activeTab()?.url ?? "");
    if (site !== "" && active.id !== "" && this.options.domicile.browser.pin !== undefined) {
      popover.append(
        h(
          "div",
          { class: "browser-shield-scope" },
          h("span", { text: this.text(`Сайт ${site}`, `Site ${site}`) }),
          h("button", {
            class: "browser-shield-scope-button",
            attrs: { type: "button" },
            text: this.text("Закрепить за профилем", "Pin to this profile"),
            on: {
              click: () => {
                void this.options.domicile.browser
                  .pin?.(site, active.id)
                  .then(() =>
                    this.options.notify(
                      this.text(
                        `${site} теперь открывается в профиле «${active.name}»`,
                        `${site} now opens in the “${active.name}” profile`,
                      ),
                    ),
                  )
                  .catch((error: unknown) =>
                    this.options.notify(error instanceof Error ? error.message : String(error)),
                  );
                this.closeProfileMenu();
              },
            },
          }),
        ),
      );
    }
    popover.append(
      h(
        "div",
        { class: "browser-shield-actions" },
        h("button", {
          class: "browser-panel-action",
          attrs: {
            type: "button",
            ...(this.options.domicile.browser.openPrivate === undefined
              ? { disabled: "disabled" }
              : {}),
          },
          text: this.text("Приватное окно", "Private window"),
          on: {
            click: () => {
              this.safely(() => this.options.domicile.browser.openPrivate?.("about:blank"));
              this.closeProfileMenu();
            },
          },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Закрыть", "Close"),
          on: { click: () => this.closeProfileMenu() },
        }),
      ),
    );

    this.overlayHost.append(backdrop, popover);
    this.profileBackdrop = backdrop;
    this.profilePopover = popover;
  }

  private faviconNode(tab: Tab, className: string): HTMLElement {
    const wrap = h("span", { class: className });
    const url = tab.favicon ?? "";
    if (url !== "" && (url.startsWith("http") || url.startsWith("data:image/"))) {
      const img = h("img", { attrs: { src: url, alt: "", draggable: "false" } });
      img.addEventListener("error", () => {
        img.remove();
        wrap.append(h("span", { text: (tab.title || "I").slice(0, 1).toUpperCase() }));
      });
      wrap.append(img);
    } else {
      wrap.append(h("span", { text: (tab.title || "I").slice(0, 1).toUpperCase() }));
    }
    return wrap;
  }

  private tabList(): HTMLElement {
    const list = h("div", { class: "browser-tab-list" });
    // A new-tab page is not an engine window, so the strip has to draw its
    // entry itself.  Without this row `showNewtab()` clears activeId and no
    // tab is marked active, even though the new-tab page owns the viewport.
    if (this.newtabActive) {
      const close = this.tabs.size === 0
        ? null
        : h("button", {
            class: "browser-tab-close",
            attrs: { type: "button", "aria-label": this.text("Закрыть", "Close") },
            html: icon("close", 13),
            on: {
              click: (event) => {
                event.stopPropagation();
                this.closeNewtab();
              },
            },
          });
      list.append(
        h(
          "div",
          {
            class: "browser-tab browser-newtab-tab active",
            dataset: { newtab: "true" },
            attrs: { role: "button", tabindex: "0" },
            on: {
              click: () => this.focusNewtabSearch(),
              keydown: (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  this.focusNewtabSearch();
                }
              },
            },
          },
          h("span", { class: "browser-tab-icon", html: icon("plus", 13) }),
          h(
            "span",
            { class: "browser-tab-copy" },
            h("b", { text: this.text("Новая вкладка", "New tab") }),
            h("small", { text: "infinityos://newtab" }),
          ),
          close,
        ),
      );
    }
    for (const tab of this.tabs.values()) {
      const row = h(
        "div",
        {
          class: `browser-tab ${tab.id === this.activeId ? "active" : ""} ${tab.isPrivate ? "private" : ""}`.trim(),
          dataset: { tab: tab.id },
          attrs: { role: "button", tabindex: "0" },
          on: {
            click: () => this.activate(tab.id),
            auxclick: (event) => {
              if (event.button !== 1) return;
              event.preventDefault();
              this.closeTab(tab.id);
            },
            contextmenu: (event) => {
              event.preventDefault();
              event.stopPropagation();
              this.openTabMenu(tab, event);
            },
            keydown: (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                this.activate(tab.id);
              }
            },
          },
        },
        this.faviconNode(tab, `browser-tab-icon ${tab.isPrivate ? "private" : ""}`.trim()),
        h(
          "span",
          { class: "browser-tab-copy" },
          h("b", { text: tab.title || tab.url || this.text("Новая вкладка", "New tab") }),
          h("small", {
            text: browserHost(tab.url) || (tab.isPrivate ? this.text("Приватно", "Private") : ""),
          }),
        ),
        tab.isPrivate ? h("span", { class: "browser-tab-private", html: icon("lock", 10) }) : null,
        h("button", {
          class: "browser-tab-close",
          attrs: { type: "button", "aria-label": this.text("Закрыть", "Close") },
          html: icon("close", 13),
          on: {
            click: (event) => {
              event.stopPropagation();
              this.closeTab(tab.id);
            },
          },
        }),
      );
      list.append(row);
    }
    if (this.tabs.size === 0) {
      list.append(h("p", { class: "browser-empty", text: this.text("Нет открытых вкладок.", "No open tabs.") }));
    }
    list.append(
      h("button", {
        class: "browser-new-tab-row",
        attrs: { type: "button" },
        on: { click: () => this.showNewtab() },
      }, h("span", { html: icon("plus", 13) }), h("span", { text: this.text("Новая вкладка", "New tab") })),
    );
    return list;
  }

  private renderPanel(): HTMLElement {
    const panel = h("div", { class: "browser-panel" });
    const title = {
      bookmarks: this.text("Закладки", "Bookmarks"),
      history: this.text("История", "History"),
      downloads: this.text("Загрузки", "Downloads"),
      passwords: this.text("Пароли", "Passwords"),
      extensions: this.text("Расширения", "Extensions"),
      permissions: this.text("Уведомления сайтов", "Site notifications"),
      agent: "Infinity AI",
      site: this.text("Настройки сайта", "Site settings"),
      tabs: "",
    }[this.panel];
    panel.append(
      h(
        "div",
        { class: "browser-panel-head" },
        h("button", {
          class: "browser-panel-back",
          attrs: { type: "button" },
          html: icon("chevronLeft", 15),
          on: { click: () => { this.panel = "tabs"; this.renderSidebar(); } },
        }),
        h("b", { text: title }),
        this.panel === "site"
          ? h("span", { class: "browser-panel-host", text: browserHost(this.activeTab()?.url ?? "") })
          : null,
      ),
    );
    if (this.panel === "bookmarks") panel.append(this.bookmarksPanel());
    else if (this.panel === "history") panel.append(this.historyPanel());
    else if (this.panel === "downloads") panel.append(this.downloadsPanel());
    else if (this.panel === "passwords") panel.append(this.passwordsPanel());
    else if (this.panel === "extensions") panel.append(this.extensionsPanel());
    else if (this.panel === "permissions") panel.append(this.permissionsPanel());
    else if (this.panel === "agent") panel.append(this.agentPanel());
    else if (this.panel === "site") panel.append(this.sitePanel());
    return panel;
  }

  private bookmarksPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body" });
    const active = this.activeTab();
    root.append(
      h("button", {
        class: "browser-panel-action",
        attrs: { type: "button", text: this.text("Добавить текущую страницу", "Bookmark current page") },
        text: this.text("Добавить текущую страницу", "Bookmark current page"),
        on: { click: () => this.toggleBookmark() },
      }),
    );
    if (active !== undefined && this.isBookmarked(active.url)) {
      root.append(
        h("button", {
          class: "browser-panel-action danger",
          attrs: { type: "button" },
          text: this.text("Убрать текущую из закладок", "Remove current bookmark"),
          on: { click: () => this.toggleBookmark() },
        }),
      );
    }
    if (this.bookmarks.length === 0) {
      root.append(h("p", { class: "browser-empty", text: this.text("Пока нет закладок.", "No bookmarks yet.") }));
    }
    for (const bookmark of this.bookmarks) {
      root.append(
        h(
          "div",
          { class: "browser-row-wrap" },
          h(
            "button",
            {
              class: "browser-list-row",
              attrs: { type: "button" },
              on: { click: () => this.openTab(bookmark.url) },
            },
            h("span", { class: "browser-list-icon", html: icon("star", 14) }),
            h(
              "span",
              { class: "browser-list-copy" },
              h("b", { text: bookmark.title }),
              h("small", { text: browserHost(bookmark.url) }),
            ),
          ),
          h("button", {
            class: "browser-row-delete",
            attrs: { type: "button", title: this.text("Удалить", "Delete"), "aria-label": this.text("Удалить", "Delete") },
            html: icon("trash", 13),
            on: {
              click: (event) => {
                event.stopPropagation();
                this.bookmarks = this.bookmarks.filter((item) => item.url !== bookmark.url);
                writeList(BOOKMARKS_KEY, this.bookmarks, 500);
                this.renderSidebar();
              },
            },
          }),
        ),
      );
    }
    return root;
  }

  private historyPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body" });
    if (this.history.length === 0) {
      root.append(h("p", { class: "browser-empty", text: this.text("История пуста.", "History is empty.") }));
    }
    for (const row of this.history.slice(0, 50)) {
      root.append(
        h(
          "button",
          {
            class: "browser-list-row",
            attrs: { type: "button" },
            on: { click: () => this.openTab(row.url) },
          },
          h("span", { class: "browser-list-icon", html: icon("clock", 14) }),
          h(
            "span",
            { class: "browser-list-copy" },
            h("b", { text: row.title }),
            h("small", { text: browserHost(row.url) }),
          ),
          h("span", { class: "browser-list-time", text: browserRelativeTime(row.at, this.lang) }),
        ),
      );
    }
    if (this.history.length > 0) {
      root.append(
        h("button", {
          class: "browser-panel-action danger",
          attrs: { type: "button" },
          text: this.text("Очистить историю", "Clear history"),
          on: {
            click: () => {
              void this.options
                .confirm({
                  title: this.text("Очистить историю?", "Clear history?"),
                  message: this.text(
                    "Все записи истории в этом браузере будут удалены.",
                    "Every history entry in this browser will be removed.",
                  ),
                  confirmText: this.text("Очистить", "Clear"),
                  cancelText: this.text("Отмена", "Cancel"),
                  danger: true,
                })
                .then((ok) => {
                  if (!ok) return;
                  this.history = [];
                  writeList(HISTORY_KEY, []);
                  this.renderSidebar();
                });
            },
          },
        }),
      );
    }
    return root;
  }

  private downloadAction(
    iconName: string,
    ru: string,
    en: string,
    run: () => void,
  ): HTMLElement {
    return h("button", {
      class: "browser-mini-button",
      attrs: { type: "button", title: this.text(ru, en), "aria-label": this.text(ru, en) },
      html: icon(iconName, 13),
      on: { click: run },
    });
  }

  private downloadFolder(download: DownloadLike): string {
    const folder = browserParentFolder(download.path.replace(/\\/g, "/"));
    return folder === "" ? "/" : folder;
  }

  private async openFolderInFiles(path: string): Promise<void> {
    if (path === "") return;
    // The browser already lives in the shell; call the Files window directly.
    // Going through infinity-open adds a D-Bus round-trip that can silently
    // time out (the folder icon then did nothing at all).
    if (this.options.openFiles !== undefined) {
      try {
        this.options.openFiles(path);
        return;
      } catch {
        // Fall through to the external launcher.
      }
    }
    try {
      await this.options.run(["infinity-open", "--app", "files", path]);
    } catch {
      try {
        await this.options.run(["xdg-open", path]);
      } catch (error) {
        this.options.notify(error instanceof Error ? error.message : String(error));
      }
    }
  }

  private async openDownloadsFolder(): Promise<void> {
    const list = this.options.domicile.downloads?.list ?? [];
    // Always prefer the configured Downloads folder.  The old code used
    // list[0], but the panel renders the list newest-first by reversing it,
    // so list[0] is the *oldest* download and opened the wrong folder.
    let folder = "";
    try {
      folder = (await this.options.run([
        "sh",
        "-c",
        'xdg-user-dir DOWNLOAD 2>/dev/null || printf "%s/Downloads" "$HOME"',
      ])).trim();
    } catch {
      folder = "";
    }
    if (folder === "") {
      const recent = list[list.length - 1];
      if (recent !== undefined && recent.path !== "") folder = this.downloadFolder(recent);
    }
    await this.openFolderInFiles(folder);
  }

  private async openDownloadedFile(path: string): Promise<void> {
    if (path === "") return;
    if (this.options.openFile !== undefined) {
      try {
        this.options.openFile(path);
        return;
      } catch {
        // Fall through to the external launcher.
      }
    }
    try {
      await this.options.run(["infinity-open", "--open-file", path]);
    } catch {
      try {
        await this.options.run(["xdg-open", path]);
      } catch (error) {
        this.options.notify(error instanceof Error ? error.message : String(error));
      }
    }
  }

  private openFileInBrowser(path: string): void {
    if (path === "") return;
    const encoded = path.split("/").map((part) => encodeURIComponent(part)).join("/");
    this.openTab(`file://${encoded}`);
  }

  private downloadsPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body" });
    const downloads = this.options.domicile.downloads;
    const list = downloads?.list ?? [];
    if (downloads !== undefined) {
      root.append(
        h(
          "div",
          { class: "browser-download-head" },
          h("button", {
            class: "browser-panel-action",
            attrs: { type: "button" },
            text: this.text("Открыть папку загрузок", "Open downloads folder"),
            on: { click: () => void this.openDownloadsFolder() },
          }),
        ),
      );
    }
    if (list.length === 0) {
      root.append(h("p", {
        class: "browser-empty",
        text: downloads === undefined
          ? this.text("Менеджер загрузок недоступен в этой версии движка.", "Downloads are unavailable in this engine version.")
          : this.text("Загрузок пока нет. Скачайте файл на любой странице.", "No downloads yet. Download a file from any page."),
      }));
      return root;
    }
    for (const download of [...list].reverse()) {
      const state = this.downloadState(download);
      const name = download.path.split(/[\\/]/).pop() || download.id;
      const received = formatSize(download.receivedBytes);
      const total = download.totalBytes > 0 ? formatSize(download.totalBytes) : "";
      const percent = download.totalBytes > 0
        ? Math.min(100, Math.round((download.receivedBytes / download.totalBytes) * 100))
        : 0;
      root.append(
        h("div", {
          class: `browser-download-row ${state === 0 ? "active" : state === 1 ? "complete" : "failed"}`,
          attrs: {
            title: download.path === ""
              ? ""
              : this.text("Двойной щелчок — открыть в браузере", "Double-click to open in the browser"),
          },
          on: {
            dblclick: (event) => {
              if (
                event.target instanceof Element &&
                event.target.closest(".browser-download-actions") !== null
              ) {
                return;
              }
              if (state === 1) this.openFileInBrowser(download.path);
            },
          },
        },
          h("span", { class: "browser-download-icon", html: icon(state === 0 ? "download" : state === 1 ? "check" : "warning", 14) }),
          h("div", { class: "browser-download-copy" },
            h("b", { text: name, attrs: { title: download.path } }),
            h("small", {
              text: `${browserHost(download.page)} · ${received}${total === "" ? "" : ` / ${total}`}`,
            }),
            state === 0
              ? h("span", { class: "browser-download-bar" }, h("i", { attrs: { style: `width:${percent}%` } }))
              : null,
            state === 2
              ? h("small", { class: "browser-download-error", text: this.text("Загрузка прервана", "Download failed") })
              : null,
          ),
          h("div", { class: "browser-download-actions" },
            state === 0
              ? this.downloadAction("close", "Отменить", "Cancel", () => downloads?.cancel(download.id))
              : null,
            state === 1
              ? this.downloadAction("check", "Открыть файл в приложении", "Open file in its app", () => {
                  void this.openDownloadedFile(download.path);
                })
              : null,
            state === 1
              ? this.downloadAction("globe", "Открыть в браузере", "Open in browser", () => {
                  this.openFileInBrowser(download.path);
                })
              : null,
            state === 2
              ? this.downloadAction("refresh", "Открыть страницу", "Open page", () => this.openTab(download.page))
              : null,
            download.path !== ""
              ? this.downloadAction("folder", "Открыть папку с файлом", "Open containing folder", () => {
                  void this.openFolderInFiles(this.downloadFolder(download));
                })
              : null,
            state !== 0
              ? this.downloadAction("trash", "Убрать из списка", "Remove from list", () => downloads?.remove(download.id))
              : null,
          ),
        ),
      );
    }
    if (list.some((download) => this.downloadState(download) !== 0)) {
      root.append(h("button", {
        class: "browser-panel-action",
        attrs: { type: "button" },
        text: this.text("Очистить завершённые", "Clear finished"),
        on: { click: () => downloads?.clear() },
      }));
    }
    return root;
  }

  private passwordsPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body" });
    const bitwarden = this.installedBitwarden();
    root.append(
      h("p", {
        class: "browser-panel-note",
        text: this.text(
          "Автозаполнение и сохранение паролей на страницах делает расширение Bitwarden. " +
          "Хранилище Infinity ниже остаётся для HTTP-входа и ручного копирования; пароли в нём зашифрованы.",
          "Bitwarden provides form autofill and save prompts. The Infinity vault below stays for " +
          "HTTP authentication and manual copy; its passwords are encrypted at rest.",
        ),
      }),
      h("div", { class: "browser-extension-install" },
        h("button", {
          class: "browser-panel-action browser-panel-action-primary",
          attrs: { type: "button" },
          text: bitwarden === undefined
            ? this.text("Установить Bitwarden", "Install Bitwarden")
            : this.text("Открыть Bitwarden", "Open Bitwarden"),
          on: {
            click: () => {
              if (bitwarden === undefined) {
                this.openTab(BITWARDEN_STORE_URL);
                return;
              }
              this.options.domicile.extensions?.activate(bitwarden.id);
            },
          },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Расширения", "Extensions"),
          on: { click: () => this.showPanel("extensions") },
        }),
      ),
      h("p", {
        class: "browser-panel-note",
        text: bitwarden === undefined
          ? this.text(
              `Если установка из магазина недоступна, добавьте «${BITWARDEN_ID}» в extensions.web_store в конфиге Domicile и перезапустите сеанс.`,
              `If the store install is unavailable, add “${BITWARDEN_ID}” to extensions.web_store in the Domicile config and restart the session.`,
            )
          : this.text(
              "Если Bitwarden выключен в профиле, включите его в разделе «Расширения».",
              "If Bitwarden is switched off in this profile, enable it in Extensions.",
            ),
      }),
    );
    if (this.vaultBusy) {
      root.append(h("p", { class: "browser-empty", text: this.text("Загружаю хранилище…", "Loading vault…") }));
      return root;
    }
    if (!this.vaultUnlocked) {
      root.append(
        h("p", {
          class: "browser-panel-note",
          text: this.text(
            "Хранилище закрыто. Откройте Пароли, чтобы разблокировать его.",
            "The vault is locked. Open Passwords to unlock it.",
          ),
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Открыть Пароли", "Open Passwords"),
          on: { click: () => this.options.openVault() },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Проверить снова", "Check again"),
          on: { click: () => void this.loadVault() },
        }),
      );
      if (this.vaultError !== "") root.append(h("p", { class: "browser-error", text: this.vaultError }));
      return root;
    }
    const site = browserHost(this.activeTab()?.url ?? "");
    const matching = site === "" ? this.vaultEntries : browserVaultEntriesFor(this.vaultEntries, this.activeTab()?.url ?? "");
    const rows = site === "" ? this.vaultEntries : matching;
    root.append(
      h("p", {
        class: "browser-panel-note",
        text:
          site === ""
            ? this.text("Все сохранённые входы.", "All saved logins.")
            : this.text(`Для ${site}: ${rows.length}`, `For ${site}: ${rows.length}`),
      }),
    );
    if (rows.length === 0) {
      root.append(h("p", { class: "browser-empty", text: this.text("Нет сохранённых входов для этого сайта.", "No saved logins for this site.") }));
    }
    for (const entry of rows) {
      root.append(
        h(
          "div",
          { class: "browser-vault-row" },
          h(
            "div",
            { class: "browser-vault-copy" },
            h("b", { text: entry.title }),
            h("small", { text: entry.username || browserHost(entry.url) }),
          ),
          h("button", {
            class: "browser-mini-button",
            attrs: { type: "button", title: this.text("Копировать логин", "Copy username") },
            html: icon("user", 13),
            on: { click: () => void this.copyVault(entry.id, "username") },
          }),
          h("button", {
            class: "browser-mini-button",
            attrs: { type: "button", title: this.text("Копировать пароль", "Copy password") },
            html: icon("lock", 13),
            on: { click: () => void this.copyVault(entry.id, "password") },
          }),
          entry.url !== ""
            ? h("button", {
                class: "browser-mini-button",
                attrs: { type: "button", title: this.text("Открыть сайт", "Open site") },
                html: icon("globe", 13),
                on: { click: () => this.openTab(entry.url) },
              })
            : null,
        ),
      );
    }
    root.append(
      h("button", {
        class: "browser-panel-action",
        attrs: { type: "button" },
        text: this.text("Обновить", "Refresh"),
        on: { click: () => void this.loadVault() },
      }),
      h("button", {
        class: "browser-panel-action",
        attrs: { type: "button" },
        text: this.text("Открыть Пароли", "Open Passwords"),
        on: { click: () => this.options.openVault() },
      }),
    );
    return root;
  }

  private agentPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body browser-agent" });
    const context = this.activeTab();
    root.append(
      h("p", {
        class: "browser-panel-note",
        text:
          context === undefined
            ? this.text("Спросите Infinity о чём угодно.", "Ask Infinity anything.")
            : this.text(
                `Контекст: ${context.title || browserHost(context.url)}`,
                `Context: ${context.title || browserHost(context.url)}`,
              ),
      }),
    );
    const messages = h("div", { class: "browser-agent-messages" });
    for (const message of this.agentMessages) {
      messages.append(
        h(
          "div",
          { class: `browser-agent-message ${message.role}` },
          h("b", { text: message.role === "user" ? this.text("Вы", "You") : "Infinity" }),
          h("p", { text: message.text }),
        ),
      );
    }
    if (this.agentBusy) {
      messages.append(h("p", { class: "browser-empty", text: this.text("Infinity думает…", "Infinity is thinking…") }));
    }
    const input = h("input", {
      class: "browser-agent-input",
      attrs: {
        type: "text",
        placeholder: this.text("Спросить о странице…", "Ask about this page…"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.askAgent(input);
      }
    });
    const quick = h(
      "div",
      { class: "browser-agent-quick" },
      this.agentChip(this.text("О чём эта страница?", "What is this page about?"), input),
      this.agentChip(this.text("Кратко перескажи", "Summarize it"), input),
    );
    root.append(
      messages,
      quick,
      h(
        "div",
        { class: "browser-agent-compose" },
        input,
        h("button", {
          class: "browser-mini-button",
          attrs: { type: "button", title: this.text("Отправить", "Send") },
          html: icon("chevronRight", 14),
          on: { click: () => void this.askAgent(input) },
        }),
      ),
      h("button", {
        class: "browser-panel-action",
        attrs: { type: "button" },
        text: this.text("Открыть AI Assistant", "Open AI Assistant"),
        on: { click: () => this.options.openAi() },
      }),
    );
    return root;
  }

  private agentChip(label: string, input: HTMLInputElement): HTMLElement {
    return h("button", {
      class: "browser-agent-chip",
      attrs: { type: "button" },
      text: label,
      on: {
        click: () => {
          input.value = label;
          void this.askAgent(input);
        },
      },
    });
  }

  private extensionsPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body" });
    const extensions = this.options.domicile.extensions;
    if (extensions === undefined) {
      root.append(
        h("p", {
          class: "browser-empty",
          text: this.text(
            "Движок ещё не прислал расширения.",
            "The engine has not listed extensions yet.",
          ),
        }),
      );
      return root;
    }
    const profile = this.activeProfile();
    if (profile.id !== "" && this.extensionProfile !== profile.id) {
      this.extensionProfile = profile.id;
      extensions.setProfile(profile.id);
    }
    const installed = extensions.installed ?? [];
    const actions = extensions.list ?? [];
    root.append(
      h("p", {
        class: "browser-panel-note",
        text: this.text(
          `Расширения профиля «${profile.name}». Включение хранится в профиле.`,
          `Extensions in the “${profile.name}” profile. Switches are kept in the profile.`,
        ),
      }),
    );

    const ublock = installed.find((extension) => UBLOCK_IDS.has(extension.id));
    if (ublock !== undefined) {
      const dashboard = this.extensionDashboardUrl(ublock);
      root.append(
        h("div", { class: "browser-extension-install" },
          h("button", {
            class: "browser-panel-action browser-panel-action-primary",
            attrs: { type: "button" },
            text: this.text("Открыть настройки uBlock", "Open uBlock dashboard"),
            on: {
              click: () => {
                if (dashboard === "") return;
                this.options.domicile.browser.open(dashboard, { profile: profile.id });
              },
            },
          }),
        ),
        h("p", {
          class: "browser-panel-note",
          text: this.text(
            "Если всплывающее окно uBlock не работает, настройки открываются этой кнопкой. " +
            "Фильтрация по сайту — в попапе uBlock (ползунок режима)." +
            (/lite/i.test(ublock.name)
              ? ""
              : " Полный uBlock Origin использует MV2 и движком не поддерживается; установите uBlock Origin Lite."),
            "If the uBlock popup is not working, use this button. " +
            "Per-site filtering is the mode slider in the uBlock popup." +
            (/lite/i.test(ublock.name)
              ? ""
              : " Full uBlock Origin is MV2 and is not supported by the engine; install uBlock Origin Lite."),
          ),
        }),
      );
    }

    if (actions.length > 0) {
      const strip = h("div", { class: "browser-extension-actions" });
      for (const action of actions) {
        const button = h(
          "button",
          {
            class: "browser-extension-action",
            attrs: { type: "button", title: action.title || action.name },
            dataset: { extensionId: action.id },
            on: { click: () => extensions.activate(action.id) },
          },
          this.extensionIcon(action.icon, action.name),
          action.badgeText === ""
            ? null
            : h("span", {
                class: "browser-extension-badge",
                style: { background: action.badgeColor || "#7aa2ff" },
                text: action.badgeText,
              }),
        );
        strip.append(button);
      }
      root.append(
        h("div", { class: "browser-panel-label", text: this.text("На панели", "On the toolbar") }),
        strip,
      );
    }

    root.append(
      h("div", { class: "browser-extension-install" },
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Загрузить распакованное", "Load unpacked"),
          on: { click: () => void this.loadUnpackedExtension() },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Chrome Web Store", "Chrome Web Store"),
          on: { click: () => this.openTab("https://chromewebstore.google.com/") },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Bitwarden", "Bitwarden"),
          on: { click: () => this.openTab(BITWARDEN_STORE_URL) },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Обновить", "Refresh"),
          on: {
            click: () => {
              this.options.domicile.extensions?.setProfile(profile.id);
              this.renderSidebar();
            },
          },
        }),
      ),
      h("p", {
        class: "browser-panel-note",
        text: this.text(
          "MV3-расширения Chromium. Установка из Chrome Web Store в один клик пока требует поддержки движка; распакованные ставятся через domicile load-extension.",
          "Chromium MV3 extensions. One-click Chrome Web Store install still needs engine support; unpacked builds use domicile load-extension.",
        ),
      }),
    );

    if (installed.length === 0) {
      root.append(
        h("p", {
          class: "browser-empty",
          text: this.text(
            "Расширений пока нет. Установите их в профиле браузера или загрузите распакованное через domicile load-extension.",
            "No extensions yet. Install them in the browser profile or load an unpacked one with domicile load-extension.",
          ),
        }),
      );
      return root;
    }

    for (const extension of installed) {
      const dashboard = this.extensionDashboardUrl(extension);
      const toggle = h(
        "button",
        {
          class: `switch ${extension.enabled ? "on" : ""}`.trim(),
          attrs: { type: "button", role: "switch", "aria-checked": extension.enabled },
          on: {
            click: () => {
              const browser = this.options.domicile.browser;
              if (profile.id === "" || browser.setExtensionEnabled === undefined) {
                this.options.notify(
                  this.text(
                    "Движок ещё не прислал профиль для расширений.",
                    "The engine has not listed a profile for extensions yet.",
                  ),
                );
                return;
              }
              void browser
                .setExtensionEnabled(profile.id, extension.id, !extension.enabled)
                .then(() => this.renderSidebar())
                .catch((error: unknown) =>
                  this.options.notify(error instanceof Error ? error.message : String(error)),
                );
            },
          },
        },
        h("span", { class: "switch-knob" }),
      );
      root.append(
        h(
          "div",
          { class: "browser-extension-row" },
          this.extensionIcon(extension.icon, extension.name),
          h(
            "div",
            { class: "browser-extension-copy" },
            h("b", { text: extension.name }),
            h("small", {
              text:
                (extension.fromConfig ? this.text("Из конфигурации · ", "From config · ") : "") +
                (extension.siteAccess === "all_sites"
                  ? this.text("все сайты", "all sites")
                  : extension.siteAccess === "specific_sites"
                    ? this.text("выбранные сайты", "specific sites")
                    : this.text("по клику", "on click")),
            }),
          ),
          dashboard === ""
            ? null
            : h("button", {
                class: "browser-extension-icon-button",
                attrs: { type: "button", title: this.text("Настройки", "Dashboard") },
                html: icon("settings", 14),
                on: {
                  click: () => {
                    this.options.domicile.browser.open(dashboard, {
                      profile: profile.id,
                    });
                  },
                },
              }),
          h("button", {
            class: "browser-extension-icon-button danger",
            attrs: {
              type: "button",
              title: this.text("Удалить", "Remove"),
              ...(extension.fromConfig ? { disabled: "disabled" } : {}),
            },
            html: icon("trash", 14),
            on: {
              click: () => {
                void this.options
                  .confirm({
                    title: this.text("Удалить расширение?", "Remove the extension?"),
                    message: extension.name,
                    confirmText: this.text("Удалить", "Remove"),
                    danger: true,
                  })
                  .then((yes) => {
                    if (!yes) return;
                    return extensions.uninstall(extension.id).then(() => this.renderSidebar());
                  })
                  .catch((error: unknown) =>
                    this.options.notify(error instanceof Error ? error.message : String(error)),
                  );
              },
            },
          }),
          toggle,
        ),
      );
    }
    return root;
  }

  private async loadUnpackedExtension(): Promise<void> {
    const path = await this.options.prompt({
      title: this.text("Загрузить распакованное расширение", "Load an unpacked extension"),
      message: this.text(
        "Путь к папке с manifest.json. Расширение установится во все профили.",
        "The folder with manifest.json. It is installed in every profile.",
      ),
      placeholder: "/home/infinity/extensions/my-extension",
      confirmText: this.text("Загрузить", "Load"),
    });
    if (path === null || path.trim() === "") return;
    try {
      const extensions = this.options.domicile.extensions;
      const before = new Set((extensions?.installed ?? []).map((item) => item.id));
      const output = await this.options.run(["domicile", "load-extension", path.trim()]);
      const match = /[a-p]{32}/.exec(output);
      const profile = this.activeProfile();
      const installed = extensions?.installed ?? [];
      const added = installed.find((item) => !before.has(item.id));
      const id = match?.[0] ?? added?.id ?? "";
      if (id !== "" && profile.id !== "" && this.options.domicile.browser.setExtensionEnabled !== undefined) {
        await this.options.domicile.browser.setExtensionEnabled(profile.id, id, true);
      }
      this.options.notify(output.trim() || this.text("Расширение загружено и включено", "Extension loaded and enabled"));
      this.renderSidebar();
    } catch (error) {
      this.options.notify(error instanceof Error ? error.message : String(error));
    }
  }

  private extensionIcon(source: string, name: string): HTMLElement {
    const wrap = h("span", { class: "browser-extension-icon" });
    if (/^(https?:|data:image\/)/i.test(source)) {
      const image = h("img", { attrs: { src: source, alt: "" } });
      image.addEventListener("error", () => image.remove());
      wrap.append(image);
    }
    wrap.append(h("span", { text: (name || "E").slice(0, 1).toUpperCase() }));
    return wrap;
  }

  private permissionStateLabel(state: SitePermissionState): string {
    if (state === "allow") return this.text("Разрешено", "Allowed");
    if (state === "block") return this.text("Заблокировано", "Blocked");
    return this.text("Спрашивать", "Default");
  }

  private permissionProfileIds(): string[] {
    const ids = new Set<string>();
    for (const profile of this.options.domicile.browser.profiles ?? []) ids.add(profile.id);
    for (const record of this.sitePermissionRecords.values()) ids.add(record.profile);
    return [...ids];
  }

  private permissionRows(profileFilter: string): HTMLElement[] {
    const needle = this.permissionFilter.trim().toLowerCase();
    const records = [...this.sitePermissionRecords.values()]
      .filter((record) => {
        if (profileFilter !== "all" && record.profile !== profileFilter) return false;
        if (needle === "") return true;
        return record.origin.toLowerCase().includes(needle);
      })
      .sort((left, right) =>
        left.profile.localeCompare(right.profile) || left.origin.localeCompare(right.origin),
      );
    if (records.length === 0) {
      return [
        h("p", {
          class: "browser-empty",
          text: this.permissionFilter === ""
            ? this.text(
                "Пока нет сохранённых разрешений на уведомления. Разрешите уведомления на сайте или добавьте текущую страницу.",
                "No site notification permissions yet. Allow notifications on a site or add the current page.",
              )
            : this.text("Ничего не найдено.", "Nothing matches the filter."),
        }),
      ];
    }
    const groups = new Map<string, SitePermissionRecord[]>();
    for (const record of records) {
      const rows = groups.get(record.profile) ?? [];
      rows.push(record);
      groups.set(record.profile, rows);
    }
    const result: HTMLElement[] = [];
    for (const [profile, rows] of groups) {
      const head = h(
        "div",
        { class: "browser-permission-profile" },
        h("b", { text: this.profileLabel(profile) }),
        h("small", {
          text: this.profileIsPrivate(profile)
            ? this.text("приватный профиль", "private profile")
            : this.text("профиль браузера", "browser profile"),
        }),
        h("button", {
          class: "browser-mini-button",
          attrs: {
            type: "button",
            title: this.text("Очистить все для профиля", "Clear all for profile"),
            disabled: this.permissionBusy,
          },
          html: icon("trash", 13),
          on: { click: () => void this.clearProfileNotifications(profile) },
        }),
      );
      result.push(head);
      for (const record of rows) {
        result.push(
          h(
            "div",
            { class: "browser-permission-row" },
            h(
              "div",
              { class: "browser-permission-copy" },
              h("b", { text: record.origin }),
              h("small", {
                text: `${this.permissionStateLabel(record.notifications)} · ${
                  record.updatedAt > 0
                    ? browserRelativeTime(record.updatedAt, this.lang)
                    : this.text("последнее известное", "last known")
                }`,
              }),
            ),
            h(
              "div",
              { class: "browser-permission-actions" },
              h("button", {
                class: `browser-permission-state allow ${record.notifications === "allow" ? "active" : ""}`.trim(),
                attrs: { type: "button", disabled: this.permissionBusy },
                text: this.text("Разрешить", "Allow"),
                on: {
                  click: () => {
                    void this.updateNotificationPermission(record, "allow");
                  },
                },
              }),
              h("button", {
                class: `browser-permission-state block ${record.notifications === "block" ? "active" : ""}`.trim(),
                attrs: { type: "button", disabled: this.permissionBusy },
                text: this.text("Блокировать", "Block"),
                on: {
                  click: () => {
                    void this.updateNotificationPermission(record, "block");
                  },
                },
              }),
              h("button", {
                class: `browser-permission-state reset ${record.notifications === "ask" ? "active" : ""}`.trim(),
                attrs: { type: "button", disabled: this.permissionBusy },
                text: this.text("Сбросить", "Reset"),
                on: {
                  click: () => {
                    void this.updateNotificationPermission(record, "ask");
                  },
                },
              }),
            ),
          ),
        );
      }
    }
    return result;
  }

  private permissionsPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body browser-permissions" });
    const enabled = this.siteNotificationsEnabled;
    const globalSwitch = h("button", {
      class: `switch ${enabled ? "on" : ""}`.trim(),
      attrs: {
        type: "button",
        role: "switch",
        "aria-checked": enabled,
        "aria-label": this.text("Уведомления сайтов", "Site notifications"),
        disabled: this.permissionBusy,
      },
      on: { click: () => this.setSiteNotificationsEnabled(!this.siteNotificationsEnabled) },
    }, h("span", { class: "switch-knob" }));
    const search = h("input", {
      class: "browser-permission-search",
      attrs: {
        type: "search",
        placeholder: this.text("Фильтр по сайту", "Filter by site"),
        "aria-label": this.text("Фильтр по сайту", "Filter by site"),
      },
    }) as HTMLInputElement;
    search.value = this.permissionFilter;
    const profile = h("select", {
      class: "browser-permission-profile-filter",
      attrs: { "aria-label": this.text("Профиль", "Profile") },
    }) as HTMLSelectElement;
    const all = document.createElement("option");
    all.value = "all";
    all.textContent = this.text("Все профили", "All profiles");
    profile.append(all);
    for (const id of this.permissionProfileIds()) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = this.profileLabel(id);
      option.selected = id === this.permissionProfileFilter;
      profile.append(option);
    }
    if (this.permissionProfileFilter !== "all" &&
        !this.permissionProfileIds().includes(this.permissionProfileFilter)) {
      this.permissionProfileFilter = "all";
      profile.value = "all";
    }
    const list = h("div", { class: "browser-permission-list" });
    const paint = (): void => {
      replace(list, ...this.permissionRows(profile.value));
    };
    search.addEventListener("input", () => {
      this.permissionFilter = search.value;
      paint();
    });
    profile.addEventListener("change", () => {
      this.permissionProfileFilter = profile.value;
      paint();
    });
    root.append(
      h(
        "div",
        { class: "browser-permission-global" },
        h("div", {},
          h("b", { text: this.text("Уведомления сайтов", "Site notifications") }),
          h("small", {
            text: enabled
              ? this.text(
                  "Сайты могут показывать уведомления по разрешению.",
                  "Sites may show notifications when allowed.",
                )
              : this.text(
                  "Все страницы заблокированы. Выбор ниже применится после включения.",
                  "All pages are blocked. Choices below apply after you turn this on.",
                ),
          }),
        ),
        globalSwitch,
      ),
      h("p", {
        class: "browser-panel-note",
        text: this.text(
          "Разрешения хранятся отдельно для каждого профиля. Движок отдаёт их только для открытой страницы; чтобы изменить закрытый сайт, браузер ненадолго загрузит его корень. В приватном профиле изменения действуют до закрытия последней приватной страницы.",
          "Permissions are stored per browser profile. The engine exposes them only for an open page; to change a closed site the browser briefly loads its root. In a private profile the change lasts until its last private page closes.",
        ),
      }),
      h("p", {
        class: "browser-panel-note",
        text: this.text(
          "Выключение переключателя блокирует уведомления на всех открытых страницах и на страницах, открытых пока он выключен; при включении прежний выбор сайтов восстанавливается. Список ведёт сам браузер: движок не умеет перечислять сайты с разрешениями.",
          "Turning the switch off blocks notifications on every open page and on pages opened while it is off; turning it on restores each site's previous choice. The list is kept by this browser because the engine cannot enumerate sites with permissions.",
        ),
      }),
      h("div", { class: "browser-permission-controls" }, search, profile),
      h(
        "div",
        { class: "browser-permission-toolbar" },
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Добавить текущий сайт", "Add current site"),
          on: { click: () => this.addCurrentSitePermission() },
        }),
        h("span", { class: "browser-permission-status", text: this.permissionStatus }),
      ),
      list,
    );
    paint();
    return root;
  }

  private sitePanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body" });
    const view = this.view();
    if (view === undefined) {
      root.append(h("p", { class: "browser-empty", text: this.text("Откройте страницу, чтобы настроить её разрешения.", "Open a page to configure its permissions.") }));
      return root;
    }
    let values: Record<string, string> = {};
    try {
      values = view.sitePermissions?.() ?? {};
    } catch {
      values = {};
    }
    root.append(
      h("p", {
        class: "browser-panel-note",
        text: this.text(
          "Нажмите на разрешение, чтобы переключить: спрашивать → разрешить → блокировать.",
          "Click a permission to cycle: ask → allow → block.",
        ),
      }),
    );
    const currentProfile = this.profileIdForView(this.activeId);
    const currentOrigin = this.siteOrigin(view.url ?? "");
    const currentKey =
      currentOrigin === "" ? "" : this.permissionKey(currentProfile, currentOrigin);
    for (const permission of PERMISSIONS) {
      const setting =
        permission === "notifications" && currentKey !== "" && !this.siteNotificationsEnabled
          ? (this.siteNotificationPolicy.get(currentKey) ?? values[permission] ?? "ask")
          : values[permission] ?? "ask";
      root.append(
        h(
          "button",
          {
            class: "browser-permission-row",
            attrs: { type: "button" },
            on: { click: () => this.cycleSitePermission(permission) },
          },
          h("span", {
            class: "browser-permission-icon",
            html: icon(setting === "allow" ? "check" : setting === "block" ? "close" : "shield", 14),
          }),
          h("b", { text: this.permissionLabel(permission) }),
          h("small", { text: this.settingLabel(setting) }),
        ),
      );
    }
    root.append(
      h("button", {
        class: "browser-panel-action",
        attrs: { type: "button" },
        text: this.text("Сбросить все разрешения сайта", "Reset all site permissions"),
        // The per-site panel is where a grant is made; the permission center
        // lists every remembered site notification choice across profiles.
        on: {
          click: () => {
            for (const permission of PERMISSIONS) {
              if (permission === "notifications" && currentKey !== "") {
                if (!this.siteNotificationsEnabled) {
                  this.siteNotificationPolicy.set(currentKey, "ask");
                  this.persistSiteNotificationPolicy();
                  this.recordSitePermission(currentProfile, currentOrigin, "ask", true);
                  try {
                    view.setSitePermission?.("notifications", "block");
                  } catch {
                    // The page may have navigated.
                  }
                  continue;
                }
                if (this.siteNotificationPolicy.delete(currentKey)) {
                  this.persistSiteNotificationPolicy();
                }
                this.recordSitePermission(currentProfile, currentOrigin, "ask", true);
              }
              try {
                view.setSitePermission?.(permission, "ask");
              } catch {
                // The page may have navigated.
              }
            }
            this.renderSidebar();
          },
        },
      }),
      h("button", {
        class: "browser-panel-action",
        attrs: { type: "button" },
        text: this.text("Все уведомления сайтов", "All site notifications"),
        on: { click: () => this.showPanel("permissions") },
      }),
      h("button", {
        class: "browser-panel-action",
        attrs: { type: "button" },
        text: this.text("Инструменты разработчика", "Developer tools"),
        on: { click: () => this.safely(() => view.inspect?.()) },
      }),
    );
    return root;
  }

  private permissionLabel(permission: string): string {
    const labels: Record<string, [string, string]> = {
      camera: ["Камера", "Camera"],
      microphone: ["Микрофон", "Microphone"],
      location: ["Геолокация", "Location"],
      notifications: ["Уведомления", "Notifications"],
      clipboard: ["Буфер обмена", "Clipboard"],
      midi: ["MIDI", "MIDI"],
      "window-management": ["Управление окнами", "Window management"],
      "local-fonts": ["Локальные шрифты", "Local fonts"],
      "idle-detection": ["Определение простоя", "Idle detection"],
      "automatic-downloads": ["Автозагрузки", "Automatic downloads"],
    };
    const label = labels[permission];
    return label === undefined ? permission : this.text(label[0], label[1]);
  }

  private settingLabel(setting: string): string {
    if (setting === "allow") return this.text("Разрешено", "Allowed");
    if (setting === "block") return this.text("Заблокировано", "Blocked");
    return this.text("Спрашивать", "Ask");
  }

  private cycleSitePermission(permission: string): void {
    const view = this.view();
    if (view === undefined) return;
    const origin = this.siteOrigin(view.url ?? "");
    const profile = this.profileIdForView(this.activeId);
    const key = origin === "" ? "" : this.permissionKey(profile, origin);
    const underPolicy =
      permission === "notifications" && key !== "" && !this.siteNotificationsEnabled;
    let current = "ask";
    try {
      current = view.sitePermissions?.()[permission] ?? "ask";
    } catch {
      current = "ask";
    }
    if (underPolicy) current = this.siteNotificationPolicy.get(key) ?? current;
    const next = current === "ask" ? "allow" : current === "allow" ? "block" : "ask";
    if (underPolicy) {
      // The page stays blocked until the global switch is turned on again.
      this.siteNotificationPolicy.set(key, next as SitePermissionState);
      this.persistSiteNotificationPolicy();
      this.recordSitePermission(profile, origin, next as SitePermissionState, true);
      try {
        view.setSitePermission?.("notifications", "block");
      } catch {
        // The page may have navigated.
      }
      this.renderSidebar();
      return;
    }
    try {
      view.setSitePermission?.(permission, next);
      if (permission === "notifications" && origin !== "") {
        if (this.siteNotificationPolicy.delete(key)) this.persistSiteNotificationPolicy();
        this.recordSitePermission(profile, origin, next as SitePermissionState);
      }
    } catch (error) {
      this.options.notify(error instanceof Error ? error.message : String(error));
    }
    this.renderSidebar();
  }

  private renderTabs(): void {
    // Rebuilding the sidebar on every title or favicon update would steal focus
    // from the agent input, so only the tab list's own panel is redrawn here.
    if (this.panel !== "tabs") return;
    if (this.tabListSignature() === this.tabSignature) return;
    this.renderSidebar();
  }

  /** What the tab list actually shows; unchanged data skips a DOM rebuild. */
  private tabListSignature(): string {
    return [
      this.activeId,
      this.newtabActive ? "new" : "tab",
      this.tabs.size,
      this.bookmarks.length,
      [...this.tabs.values()]
        .map((tab) =>
          [tab.id, tab.title, tab.url, tab.favicon ?? "", tab.isPrivate === true ? "p" : ""].join(":"),
        )
        .join("|"),
    ].join(";");
  }

  private renderToolbar(): void {
    const view = this.view();
    const tab = this.activeTab();
    if (document.activeElement !== this.address) {
      this.address.value = this.newtabActive ? "" : this.pendingAddress || tab?.url || "";
    }
    this.backButton.disabled = view?.canGoBack !== true;
    this.forwardButton.disabled = view?.canGoForward !== true;
    this.reloadButton.classList.toggle("loading", view?.loading === true);
    replace(this.reloadButton, icon(view?.loading === true ? "close" : "refresh", 17));
    this.renderSecurity(view);
    this.updateShield();
    const translated = this.translatedTabs.has(this.activeId);
    this.translateButton.classList.toggle("active", translated);
    this.translateButton.title = translated
      ? this.text("Показать оригинал", "Show original")
      : this.text("Перевести страницу", "Translate page");
    this.updateDownloadButton();
    const bookmarked = tab !== undefined && tab.url !== "" && this.isBookmarked(tab.url);
    this.bookmarkButton.classList.toggle("active", bookmarked);
    replace(this.bookmarkButton, icon("star", 15));
    this.renderVaultButton(tab);
    const zoom = view?.zoom ?? 1;
    this.zoomButton.hidden = Math.abs(zoom - 1) < 0.01;
    this.zoomButton.textContent = `${Math.round(zoom * 100)}%`;
    this.renderFindCount();
    this.renderProgress();
  }

  private renderSecurity(view: BrowserView | undefined): void {
    const security = view?.security ?? "";
    const tone =
      security === "secure"
        ? "secure"
        : security === "warning"
          ? "warning"
          : security === "dangerous"
            ? "dangerous"
            : "neutral";
    this.security.className = `browser-security ${tone}`.trim();
    const title =
      tone === "secure"
        ? this.text("Защищённое соединение", "Secure connection")
        : tone === "warning"
          ? this.text("Соединение с предупреждением", "Connection warning")
          : tone === "dangerous"
            ? this.text("Небезопасное соединение", "Insecure connection")
            : this.text("Адрес сайта", "Site address");
    this.security.title = title;
    replace(this.security, icon(tone === "neutral" ? "globe" : "lock", 13));
  }

  private renderVaultButton(tab: Tab | undefined): void {
    const matches =
      this.vaultUnlocked && tab !== undefined
        ? browserVaultEntriesFor(this.vaultEntries, tab.url)
        : [];
    this.vaultButton.hidden = matches.length === 0;
    if (matches.length > 0) {
      this.vaultButton.title =
        this.lang === "ru"
          ? `Сохранённые входы для ${browserHost(tab?.url ?? "")}: ${matches.length}`
          : `Saved logins for ${browserHost(tab?.url ?? "")}: ${matches.length}`;
    }
  }

  /** The shield's badge: how many requests this page blocked. */
  private updateShield(): void {
    const view = this.view();
    const mode = view?.blockAdsAndTrackers ?? "";
    const count = view?.blockedCount ?? 0;
    const active = mode !== "" && mode !== "off";
    this.shieldButton.classList.toggle("active", active);
    this.shieldButton.classList.toggle("disabled", mode === "off");
    this.shieldButton.dataset.count = active && count > 0 ? String(count) : "";
    this.shieldButton.title =
      mode === ""
        ? this.text("Защита от рекламы и трекеров", "Ad and tracker protection")
        : mode === "off"
          ? this.text("Защита выключена", "Protection is off")
          : count > 0
            ? this.text(
                `Заблокировано запросов: ${count}`,
                `Blocked requests: ${count}`,
              )
            : this.text("Защита включена", "Protection is on");
  }

  private downloadState(download: DownloadLike): number {
    if (download.state === "in-progress") return 0;
    if (download.state === "complete") return 1;
    if (download.state === "failed") return 2;
    const value = Number(download.state);
    return Number.isFinite(value) ? value : 0;
  }

  private updateDownloadButton(): void {
    const list = this.options.domicile.downloads?.list ?? [];
    const running = list.filter((item) => this.downloadState(item) === 0).length;
    this.downloadButton.classList.toggle("active", list.length > 0);
    this.downloadButton.classList.toggle("busy", running > 0);
    const badge = this.downloadButton.querySelector<HTMLElement>(".browser-download-badge");
    if (badge !== null) badge.textContent = list.length > 0 ? String(list.length) : "";
    this.downloadButton.title =
      list.length === 0
        ? this.text("Загрузки", "Downloads")
        : this.text(
            `Загрузки: ${list.length}${running > 0 ? `, активных ${running}` : ""}`,
            `Downloads: ${list.length}${running > 0 ? `, ${running} active` : ""}`,
          );
  }

  private toggleShield(): void {
    if (this.shieldPopover !== null) {
      this.closeShield();
      return;
    }
    this.renderShield();
  }

  private closeShield(): void {
    this.shieldPopover?.remove();
    this.shieldBackdrop?.remove();
    this.shieldPopover = null;
    this.shieldBackdrop = null;
  }

  private renderShield(): void {
    this.closeShield();
    const view = this.view();
    const rect = this.shieldButton.getBoundingClientRect();
    const backdrop = h("div", {
      class: "browser-shield-backdrop",
      on: { click: () => this.closeShield() },
    });
    const popover = h("div", {
      class: "browser-shield-popover",
      attrs: { role: "dialog", "aria-label": this.text("Защита сайта", "Site protection") },
    });
    // Right-align under the button in classic layout; in sidebar layout the
    // button sits on the left, so open the popover to its right instead of
    // pinning it to the far edge of the window.
    const width = Math.min(340, window.innerWidth - 24);
    const preferred = this.layout === "sidebar" ? rect.right + 8 : rect.right - width;
    const left = Math.min(Math.max(12, preferred), Math.max(12, window.innerWidth - width - 12));
    popover.style.left = `${left}px`;
    popover.style.right = "auto";
    popover.style.top = `${rect.bottom + 8}px`;

    const site = view?.privacySite ?? "";
    const mode = view?.blockAdsAndTrackers ?? "";
    const count = view?.blockedCount ?? 0;
    const setFor = view?.blockAdsAndTrackersSetFor ?? "";
    const sourceLabel =
      setFor === "site"
        ? this.text("Для этого сайта", "For this site")
        : setFor === "window"
          ? this.text("Только это окно", "This window only")
          : setFor === ""
            ? this.text("По умолчанию профиля", "Profile default")
            : setFor;
    const values = (() => {
      try {
        return view?.privacyProtections?.() ?? {};
      } catch {
        return {};
      }
    })();

    popover.append(
      h(
        "div",
        { class: "browser-shield-head" },
        h("span", { class: "browser-shield-icon", html: icon("shield", 16) }),
        h(
          "div",
          {},
          h("b", { text: this.text("Защита сайта", "Site protection") }),
          h("small", { text: site === "" ? this.text("Недоступно для этой страницы", "Not available for this page") : site }),
        ),
      ),
      h("p", {
        class: "browser-shield-count",
        text:
          count > 0
            ? this.text(
                `Заблокировано запросов: ${count}`,
                `Blocked requests: ${count}`,
              )
            : this.text("Запросы не блокировались", "No requests blocked"),
      }),
      h("p", {
        class: "browser-shield-source",
        text: `${this.text("Источник режима", "Mode source")}: ${sourceLabel}`,
      }),
      h(
        "div",
        { class: "browser-shield-modes" },
        ...(
          [
            ["standard", this.text("Стандартно", "Standard")],
            ["strict", this.text("Строго", "Strict")],
            ["off", this.text("Выкл.", "Off")],
          ] as const
        ).map(([value, label]) =>
          h("button", {
            class: `browser-shield-mode ${mode === value ? "active" : ""}`.trim(),
            attrs: {
              type: "button",
              ...(view === undefined || site === "" ? { disabled: "disabled" } : {}),
            },
            text: label,
            on: {
              click: () => {
                try {
                  view?.setBlockAdsAndTrackers?.(value, this.shieldScope);
                } catch (error) {
                  this.options.notify(error instanceof Error ? error.message : String(error));
                }
                this.renderShield();
                this.updateShield();
              },
            },
          }),
        ),
      ),
      h(
        "div",
        { class: "browser-shield-scope" },
        h("span", { text: this.text("Применять", "Apply to") }),
        h("button", {
          class: "browser-shield-scope-button",
          attrs: { type: "button" },
          text:
            this.shieldScope === "site"
              ? this.text("Для сайта", "For this site")
              : this.text("Только это окно", "This window only"),
          on: {
            click: () => {
              this.shieldScope = this.shieldScope === "site" ? "window" : "site";
              this.renderShield();
            },
          },
        }),
      ),
    );

    const protections: [string, string, string][] = [
      ["hideDeviceDetails", "Скрывать данные устройства", "Hide device details"],
      ["removeTrackingFromLinks", "Убирать трекинг из ссылок", "Remove tracking from links"],
      ["hideCookieBanners", "Скрывать cookie-баннеры", "Hide cookie banners"],
    ];
    for (const [key, ru, en] of protections) {
      const on = values[key] === "on" || (values[key] === undefined && mode !== "off");
      const button = h(
        "button",
        {
          class: `switch ${on ? "on" : ""}`.trim(),
          attrs: {
            type: "button",
            role: "switch",
            "aria-checked": on,
            ...(view === undefined || site === "" || mode === "off"
              ? { disabled: "disabled" }
              : {}),
          },
          on: {
            click: () => {
              try {
                view?.setPrivacyProtection?.(key, !on, this.shieldScope);
              } catch (error) {
                this.options.notify(error instanceof Error ? error.message : String(error));
              }
              this.renderShield();
            },
          },
        },
        h("span", { class: "switch-knob" }),
      );
      popover.append(
        h(
          "div",
          { class: "browser-shield-row" },
          h("span", { text: this.text(ru, en) }),
          button,
        ),
      );
    }

    popover.append(
      h(
        "div",
        { class: "browser-shield-quick" },
        h("button", {
          class: "browser-panel-action",
          attrs: {
            type: "button",
            ...(view === undefined || site === "" ? { disabled: "disabled" } : {}),
          },
          text: this.text(
            "Выключить защиту Infinity для сайта",
            "Turn off Infinity shield for this site",
          ),
          on: {
            click: () => {
              try {
                view?.setBlockAdsAndTrackers?.("off", "site");
              } catch (error) {
                this.options.notify(error instanceof Error ? error.message : String(error));
              }
              this.closeShield();
              this.updateShield();
            },
          },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: {
            type: "button",
            ...(view === undefined || site === "" ? { disabled: "disabled" } : {}),
          },
          text: this.text("Сбросить к профилю", "Reset to profile"),
          on: {
            click: () => {
              try {
                view?.setBlockAdsAndTrackers?.(null, "site");
              } catch (error) {
                this.options.notify(error instanceof Error ? error.message : String(error));
              }
              this.closeShield();
              this.updateShield();
            },
          },
        }),
      ),
      h("p", {
        class: "browser-shield-note",
        text: this.text(
          "Изменения применятся со следующей загрузки страницы.",
          "Changes apply from the next page load.",
        ),
      }),
      h(
        "div",
        { class: "browser-shield-actions" },
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button", ...(view === undefined ? { disabled: "disabled" } : {}) },
          text: this.text("Перезагрузить", "Reload"),
          on: {
            click: () => {
              this.safely(() => view?.reload?.());
              this.closeShield();
            },
          },
        }),
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Закрыть", "Close"),
          on: { click: () => this.closeShield() },
        }),
      ),
    );

    this.overlayHost.append(backdrop, popover);
    this.shieldBackdrop = backdrop;
    this.shieldPopover = popover;
  }

  private renderProgress(): void {
    const view = this.view();
    const loading = view?.loading === true;
    const progress = loading ? Math.max(0.05, Math.min(1, view?.loadProgress ?? 0)) : 0;
    this.progress.style.transform = `scaleX(${progress})`;
    this.progress.classList.toggle("active", loading);
  }

  /**
   * The engine draws no error page. Show the failure, its Chromium error and
   * the actions the engine offers instead of leaving a blank view.
   */
  private renderFailure(): void {
    const view = this.view();
    const failure = view?.pageFailure ?? "";
    const gone = view?.renderProcessGone ?? "";
    if (this.newtabActive || (failure === "" && gone === "")) {
      this.failure.hidden = true;
      replace(this.failure);
      return;
    }
    const url = view?.pageFailureUrl || this.pendingAddress || this.activeTab()?.url || "";
    const error = view?.pageFailureError ?? "";
    const status = view?.pageFailureHttpStatus ?? 0;
    const hint =
      gone !== ""
        ? this.text(
            `Процесс страницы завершился (${gone}). Перезагрузите вкладку.`,
            `The page's renderer went away (${gone}). Reload the tab.`,
          )
        : error.includes("ERR_BLOCKED_BY_CLIENT")
          ? this.text(
              "Заблокировано расширением или блокировщиком. Отключите uBlock и повторите.",
              "Blocked by an extension or ad blocker. Disable uBlock and retry.",
            )
          : error.includes("ERR_NAME_NOT_RESOLVED")
            ? this.text(
                "Ошибка DNS. Проверьте сеть и /etc/resolv.conf.",
                "DNS failure. Check the network and /etc/resolv.conf.",
              )
            : error.startsWith("ERR_PROXY") || error.startsWith("ERR_TUNNEL")
              ? this.text(
                  "Прокси недоступен. Проверьте настройки и перезапустите сеанс.",
                  "Proxy failed. Check Settings and restart the session.",
                )
              : error.startsWith("ERR_QUIC")
                ? this.text(
                    "Ошибка QUIC; сеанс должен запускаться с --disable-quic.",
                    "QUIC failed; the session should start with --disable-quic.",
                  )
                : "";
    const reason =
      gone !== ""
        ? this.text("Страница аварийно завершилась.", "The page crashed.")
        : failure === "network"
        ? this.text(
            "Сайт недоступен. Проверьте подключение и адрес.",
            "The site could not be reached. Check the connection and the address.",
          )
        : failure === "http"
          ? this.text(
              `Сервер ответил HTTP ${status || "?"}.`,
              `The server answered HTTP ${status || "?"}.`,
            )
          : failure === "certificate"
            ? this.text(
                "Сертификат сайта не вызывает доверия.",
                "The site's certificate is not trusted.",
              )
            : this.text(
                "Браузер предупредил об этом сайте.",
                "The browser warned about this site.",
              );
    const detail = [
      url,
      error,
      gone === "" ? "" : `renderer ${gone} (${view?.renderProcessExitCode ?? 0})`,
      status > 0 ? `HTTP ${status}` : "",
    ].filter(Boolean).join("  ·  ");
    const ublock = this.installedUblock();
    const actions = h(
      "div",
      { class: "browser-failure-actions" },
      h("button", {
        class: "browser-overlay-button primary",
        attrs: { type: "button" },
        text: this.text("Повторить", "Try again"),
        on: { click: () => this.safely(() => view?.reload?.()) },
      }),
      view?.setBlockAdsAndTrackers !== undefined && (failure === "network" || failure === "http")
        ? h("button", {
            class: "browser-overlay-button",
            attrs: { type: "button" },
            text: this.text(
              "Выключить защиту Infinity для сайта",
              "Turn off Infinity shield for this site",
            ),
            on: {
              click: () => {
                view?.setBlockAdsAndTrackers?.("off", "site");
                this.safely(() => view?.reload?.());
              },
            },
          })
        : null,
      ublock?.enabled === true && (failure === "network" || failure === "http")
        ? h("button", {
            class: "browser-overlay-button",
            attrs: { type: "button" },
            text: this.text("Отключить uBlock и повторить", "Disable uBlock and retry"),
            on: {
              click: () => {
                if (view !== undefined) void this.disableUblockAndReload(view);
              },
            },
          })
        : null,
      (view?.pageFailureCanProceed ?? false)
        ? h("button", {
            class: "browser-overlay-button",
            attrs: { type: "button" },
            text: this.text("Всё равно открыть", "Proceed anyway"),
            on: {
              click: () => {
                this.failure.hidden = true;
                this.safely(() => view?.proceedPastWarning?.());
              },
            },
          })
        : null,
      (view?.canGoBack ?? false)
        ? h("button", {
            class: "browser-overlay-button",
            attrs: { type: "button" },
            text: this.text("Назад", "Back"),
            on: { click: () => this.safely(() => view?.goBack?.()) },
          })
        : null,
    );
    this.failure.hidden = false;
    replace(
      this.failure,
      h(
        "div",
        { class: "browser-failure-card", attrs: { role: "alert" } },
        h("span", { class: "browser-failure-icon", html: icon("warning", 26) }),
        h("h2", { text: this.text("Не удалось открыть страницу", "This page could not be opened") }),
        h("p", { text: reason }),
        hint === "" ? null : h("p", { class: "browser-failure-hint", text: hint }),
        detail === "" ? null : h("code", { class: "browser-failure-detail", text: detail }),
        actions,
      ),
    );
  }

  private renderNewtab(): void {
    if (!this.newtabActive) {
      this.newtab.hidden = true;
      return;
    }
    this.newtab.hidden = false;
    replace(this.newtab);
    const search = h("input", {
      class: "browser-newtab-search",
      attrs: {
        type: "text",
        spellcheck: "false",
        placeholder: this.text("Поиск в интернете или адрес", "Search the web or enter an address"),
        "aria-label": this.text("Поиск", "Search"),
      },
    }) as HTMLInputElement;
    search.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.openTab(search.value);
    });
    const quick: { label: string; icon: string; tone: string; url?: string; action?: () => void }[] = [
      { label: "GitHub", icon: "code", tone: "qi-slate", url: "https://github.com" },
      { label: "YouTube", icon: "play", tone: "qi-red", url: "https://youtube.com" },
      { label: "Wikipedia", icon: "globe", tone: "qi-slate", url: "https://wikipedia.org" },
      { label: "DuckDuckGo", icon: "search", tone: "qi-orange", url: "https://duckduckgo.com" },
      { label: "Reddit", icon: "layers", tone: "qi-orange", url: "https://reddit.com" },
      { label: "Hacker News", icon: "terminal", tone: "qi-cyan", url: "https://news.ycombinator.com" },
      { label: "ChatGPT", icon: "spark", tone: "qi-green", url: "https://chatgpt.com" },
      {
        label: "Infinity AI",
        icon: "infinity",
        tone: "qi-violet",
        action: () => {
          this.panel = "agent";
          this.renderSidebar();
        },
      },
    ];
    const quickGrid = h("div", { class: "browser-newtab-quick" });
    for (const item of quick) {
      quickGrid.append(
        h(
          "button",
          {
            class: "browser-quick",
            attrs: { type: "button" },
            on: {
              click: () => {
                if (item.action !== undefined) item.action();
                else if (item.url !== undefined) this.openTab(item.url);
              },
            },
          },
          h("span", { class: `browser-quick-icon ${item.tone}`.trim(), html: icon(item.icon, 18) }),
          h("span", { text: item.label }),
        ),
      );
    }
    const recent = this.history.slice(0, 4);
    const recentList = h("div", { class: "browser-newtab-recent" });
    if (recent.length === 0) {
      recentList.append(h("p", { class: "browser-empty", text: this.text("История появится здесь.", "History will appear here.") }));
    }
    for (const row of recent) {
      recentList.append(
        h(
          "button",
          {
            class: "browser-recent-row",
            attrs: { type: "button" },
            on: { click: () => this.openTab(row.url) },
          },
          h("span", { class: "browser-recent-thumb" }),
          h(
            "span",
            { class: "browser-recent-copy" },
            h("b", { text: row.title }),
            h("small", { text: browserHost(row.url) }),
          ),
          h("span", { class: "browser-list-time", text: browserRelativeTime(row.at, this.lang) }),
        ),
      );
    }
    const bookmarkList = h("div", { class: "browser-newtab-bookmarks" });
    if (this.bookmarks.length === 0) {
      bookmarkList.append(h("p", { class: "browser-empty", text: this.text("Закладок пока нет.", "No bookmarks yet.") }));
    }
    for (const bookmark of this.bookmarks.slice(0, 4)) {
      bookmarkList.append(
        h(
          "button",
          {
            class: "browser-list-row",
            attrs: { type: "button" },
            on: { click: () => this.openTab(bookmark.url) },
          },
          h("span", { class: "browser-list-icon", html: icon("star", 13) }),
          h(
            "span",
            { class: "browser-list-copy" },
            h("b", { text: bookmark.title }),
            h("small", { text: browserHost(bookmark.url) }),
          ),
        ),
      );
    }
    const hour = new Date().getHours();
    this.newtab.append(
      h(
        "div",
        { class: "browser-newtab-inner" },
        h(
          "div",
          { class: "browser-newtab-brand" },
          h("span", { class: "browser-newtab-mark", html: icon("infinity", 28) }),
          h(
            "div",
            {},
            h("span", { class: "browser-newtab-kicker", text: "Infinity Browser" }),
            h("h1", { text: `${browserGreeting(this.lang, hour)}, Infinity.` }),
            h("p", {
              text: this.text(
                "Ваш рабочий стол, вкладки и агент — в одном окне.",
                "Your desktop, tabs and agent in one window.",
              ),
            }),
          ),
        ),
        h(
          "label",
          { class: "browser-search-shell" },
          h("span", { html: icon("search", 19) }),
          search,
        ),
        h("div", { class: "browser-section-head" }, h("h2", { text: this.text("Быстрый доступ", "Quick access") })),
        quickGrid,
        h(
          "div",
          { class: "browser-newtab-lower" },
          h(
            "section",
            { class: "browser-newtab-card" },
            h(
              "div",
              { class: "browser-card-head" },
              h("h3", { text: this.text("Продолжить", "Continue") }),
              h("span", { text: String(recent.length) }),
            ),
            recentList,
          ),
          h(
            "section",
            { class: "browser-newtab-card" },
            h(
              "div",
              { class: "browser-card-head" },
              h("h3", { text: this.text("Закладки", "Bookmarks") }),
              h("span", { text: String(this.bookmarks.length) }),
            ),
            bookmarkList,
          ),
        ),
      ),
    );
  }

  private renderMenu(): void {
    replace(this.menu);
    const view = this.view();
    const zoom = Math.round((view?.zoom ?? 1) * 100);
    const item = (
      label: string,
      iconName: string,
      action: () => void,
      hint = "",
      disabled = false,
    ): HTMLElement =>
      h(
        "button",
        {
          class: "browser-menu-item",
          attrs: { type: "button", role: "menuitem", disabled },
          on: {
            click: () => {
              this.toggleMenu(false);
              action();
            },
          },
        },
        h("span", { class: "browser-menu-icon", html: icon(iconName, 15) }),
        h("span", { text: label }),
        h("span", { class: "browser-menu-hint", text: hint }),
      );
    this.menu.append(
      item(this.text("Новая вкладка", "New tab"), "plus", () => this.showNewtab(), "Ctrl+T"),
      item(this.text("Приватная вкладка", "Private tab"), "lock", () => this.openPrivateTab(), "Ctrl+Shift+N"),
      item(this.text("Восстановить вкладку", "Reopen tab"), "restore", () => this.reopenClosedTab(), "Ctrl+Shift+T", this.closedTabs.length === 0),
      h("hr", {}),
      item(this.text("Найти на странице", "Find in page"), "search", () => this.toggleFind(true), "Ctrl+F"),
      item(
        this.translatedTabs.has(this.activeId)
          ? this.text("Показать оригинал", "Show original")
          : this.text("Перевести страницу…", "Translate page…"),
        "globe",
        () => this.translatedTabs.has(this.activeId)
          ? this.restoreTranslatedPage()
          : this.toggleTranslate(),
        "",
        view === undefined,
      ),
      item(this.text("Масштаб", "Zoom"), "maximize", () => this.setZoom(1), `${zoom}% · ${this.text("сброс", "reset")}`, view === undefined),
      item(this.text("Увеличить", "Zoom in"), "plus", () => this.zoomBy(0.1), "Ctrl++", view === undefined),
      item(this.text("Уменьшить", "Zoom out"), "minus", () => this.zoomBy(-0.1), "Ctrl+−", view === undefined),
      item(this.text("Печать", "Print"), "printer", () => this.safely(() => view?.print?.()), "Ctrl+P", view === undefined),
      item(
        this.text("Инструменты разработчика", "Developer tools"),
        "code",
        () => this.safely(() => view?.inspect?.()),
        "Ctrl+Shift+I",
        view === undefined,
      ),
      item(this.text("Настройки сайта", "Site settings"), "shield", () => {
          this.showPanel("site");
        },
        browserHost(this.activeTab()?.url ?? ""),
        this.activeTab() === undefined,
      ),
      item(
        this.text("Установить как приложение", "Install as app"),
        "plus",
        () => {
          const tab = this.activeTab();
          if (tab === undefined || tab.url === "") return;
          if (this.options.installWebApp === undefined) {
            this.options.notify(this.text("Менеджер веб-приложений недоступен", "Web app manager is unavailable"));
            return;
          }
          this.options.installWebApp(tab.url, tab.title || browserHost(tab.url));
        },
        "",
        this.activeTab() === undefined,
      ),
      h("hr", {}),
      item(this.text("Закладки", "Bookmarks"), "star", () => this.showPanel("bookmarks")),
      item(this.text("История", "History"), "clock", () => this.showPanel("history")),
      item(this.text("Загрузки", "Downloads"), "download", () => this.showPanel("downloads"),
        String(this.options.domicile.downloads?.list?.length ?? 0)),
      item(this.text("Пароли", "Passwords"), "lock", () => { void this.loadVault(); this.showPanel("passwords"); }),
      item(
        this.text("Уведомления сайтов", "Site notifications"),
        "bell",
        () => this.showPanel("permissions"),
        this.text("разрешения", "permissions"),
      ),
      item("Infinity AI", "spark", () => this.showPanel("agent")),
      h("hr", {}),
      item(this.text("Закрыть вкладку", "Close tab"), "close", () => { if (this.activeId !== "") this.closeTab(this.activeId); }, "Ctrl+W", this.activeId === ""),
    );
    this.menu.classList.toggle("open", this.menuOpen);
  }

  /* ------------------------------------------------------------------ */
  /* Menus                                                               */
  /* ------------------------------------------------------------------ */

  private toggleMenu(force?: boolean): void {
    const next = force ?? !this.menuOpen;
    if (next) this.renderMenu();
    this.menuOpen = next;
    this.menu.classList.toggle("open", this.menuOpen);
    if (next) this.positionBrowserMenu();
  }

  /**
   * Anchor the main menu to the button and the current layout.  The button
   * lives in the top toolbar in classic layout and inside the sidebar in
   * sidebar layout, so a fixed "top right" position opened at the opposite
   * side of the window after the address bar was moved.
   */
  private positionBrowserMenu(): void {
    const anchor = this.toolbar.querySelector<HTMLElement>(".browser-menu-button");
    const mainRect = this.main.getBoundingClientRect();
    const menuRect = this.menu.getBoundingClientRect();
    const pad = 10;
    const left =
      this.layout === "sidebar"
        ? pad
        : Math.max(pad, mainRect.width - menuRect.width - pad);
    const top =
      anchor === null
        ? 50
        : Math.max(6, Math.min(anchor.getBoundingClientRect().bottom - mainRect.top + 6, mainRect.height - menuRect.height - 6));
    this.menu.style.left = `${left}px`;
    this.menu.style.top = `${top}px`;
    this.menu.style.right = "auto";
  }

  private showContextMenu(x: number, y: number, items: MenuItem[]): void {
    replace(this.contextMenu);
    for (const item of items) {
      if (item.separator === true) {
        this.contextMenu.append(h("hr", {}));
        continue;
      }
      this.contextMenu.append(
        h(
          "button",
          {
            class: `browser-menu-item ${item.danger === true ? "danger" : ""}`.trim(),
            attrs: { type: "button", role: "menuitem", disabled: item.disabled === true },
            on: {
              click: () => {
                this.closeContextMenu();
                this.safely(item.action);
              },
            },
          },
          item.icon === undefined
            ? h("span", { class: "browser-menu-icon" })
            : h("span", { class: "browser-menu-icon", html: icon(item.icon, 15) }),
          h("span", { text: item.label }),
          item.hint === undefined ? null : h("span", { class: "browser-menu-hint", text: item.hint }),
        ),
      );
    }
    const rootRect = this.root.getBoundingClientRect();
    this.contextMenu.style.left = `${Math.max(4, x)}px`;
    this.contextMenu.style.top = `${Math.max(4, y)}px`;
    this.contextMenu.classList.add("open");
    const rect = this.contextMenu.getBoundingClientRect();
    if (rect.right > rootRect.right - 6) {
      this.contextMenu.style.left = `${Math.max(4, x - rect.width)}px`;
    }
    if (rect.bottom > rootRect.bottom - 6) {
      this.contextMenu.style.top = `${Math.max(4, y - rect.height)}px`;
    }
    this.contextMenu.focus();
  }

  private closeContextMenu(): void {
    this.contextEvent = null;
    this.contextMenu.classList.remove("open");
    replace(this.contextMenu);
  }

  private onContextMenu(event: ContextMenuEvent): void {
    event.preventDefault();
    this.contextEvent = event;
    if (this.menuOpen) this.toggleMenu(false);
    const items: MenuItem[] = [];
    const run = (action: string): void => {
      this.safely(() => event.run(action));
    };
    if (event.linkUrl !== "") {
      items.push(
        {
          label: this.text("Открыть в новой вкладке", "Open link in new tab"),
          icon: "plus",
          action: () => this.openExternalLink(event.linkUrl),
        },
        {
          label: this.text("Копировать адрес ссылки", "Copy link address"),
          icon: "clipboard",
          action: () => run("copy-link-address"),
        },
        {
          label: this.text("Скачать по ссылке", "Download link"),
          icon: "download",
          action: () => run("save-link-as"),
        },
        {
          label: this.text("Сохранить ссылку как…", "Save link as…"),
          icon: "download",
          action: () => run("save-link-as"),
        },
        { separator: true },
      );
    }
    if (event.srcUrl !== "") {
      items.push(
        {
          label:
            event.mediaType === "image"
              ? this.text("Открыть изображение в новой вкладке", "Open image in new tab")
              : this.text("Открыть медиа в новой вкладке", "Open media in new tab"),
          icon: "globe",
          action: () => this.openExternalLink(event.srcUrl),
        },
        {
          label:
            event.mediaType === "image"
              ? this.text("Копировать изображение", "Copy image")
              : this.text("Копировать адрес медиа", "Copy media address"),
          icon: "clipboard",
          action: () => run(event.mediaType === "image" && event.hasImageContents ? "copy-image" : "copy-media-address"),
        },
        {
          label:
            event.mediaType === "image"
              ? this.text("Копировать адрес изображения", "Copy image address")
              : this.text("Копировать адрес медиа", "Copy media address"),
          icon: "clipboard",
          action: () => run("copy-media-address"),
        },
        {
          label:
            event.mediaType === "image"
              ? this.text("Скачать изображение", "Download image")
              : this.text("Скачать медиа", "Download media"),
          icon: "download",
          action: () => run("save-media-as"),
        },
        {
          label: this.text("Сохранить как…", "Save as…"),
          icon: "download",
          action: () => run("save-media-as"),
        },
        { separator: true },
      );
    }
    if (event.isEditable) {
      items.push(
        { label: this.text("Отменить", "Undo"), icon: "restore", disabled: !event.canUndo, action: () => run("undo") },
        { label: this.text("Повторить", "Redo"), icon: "refresh", disabled: !event.canRedo, action: () => run("redo") },
        { separator: true },
        { label: this.text("Вырезать", "Cut"), icon: "minus", disabled: !event.canCut, action: () => run("cut") },
        { label: this.text("Копировать", "Copy"), icon: "clipboard", disabled: !event.canCopy, action: () => run("copy") },
        { label: this.text("Вставить", "Paste"), icon: "paste", disabled: !event.canPaste, action: () => run("paste") },
        { label: this.text("Удалить", "Delete"), icon: "trash", disabled: !event.canDelete, action: () => run("delete") },
        { label: this.text("Выделить всё", "Select all"), icon: "grid", disabled: !event.canSelectAll, action: () => run("select-all") },
        { separator: true },
      );
    } else if (event.selectionText !== "") {
      items.push(
        {
          label: this.text("Копировать", "Copy"),
          icon: "clipboard",
          action: () => run("copy"),
        },
        {
          label: this.text("Найти выделенное", "Search selected text"),
          icon: "search",
          action: () => this.openTab(browserSearchUrl(event.selectionText)),
        },
        {
          label: this.text("Перевести выделенное", "Translate selection"),
          icon: "globe",
          action: () => void this.translateSelection(event.selectionText),
        },
        { separator: true },
      );
    }
    if (!event.isEditable && event.selectionText === "" && event.canSelectAll) {
      items.push(
        {
          label: this.text("Выделить всё", "Select all"),
          icon: "grid",
          action: () => run("select-all"),
        },
        { separator: true },
      );
    }
    items.push(
      {
        label: this.translatedTabs.has(this.activeId)
          ? this.text("Показать оригинал", "Show original")
          : this.text("Перевести страницу…", "Translate page…"),
        icon: "globe",
        disabled: this.view() === undefined,
        action: () => this.translatedTabs.has(this.activeId)
          ? this.restoreTranslatedPage()
          : this.toggleTranslate(),
      },
      { separator: true },
      {
        label: this.text("Назад", "Back"),
        icon: "chevronLeft",
        disabled: this.view()?.canGoBack !== true,
        action: () => this.view()?.goBack?.(),
      },
      {
        label: this.text("Вперёд", "Forward"),
        icon: "chevronRight",
        disabled: this.view()?.canGoForward !== true,
        action: () => this.view()?.goForward?.(),
      },
      {
        label: this.text("Обновить", "Reload"),
        icon: "refresh",
        action: () => this.view()?.reload?.(),
      },
      { separator: true },
      {
        label: this.text("Инструменты разработчика", "Inspect"),
        icon: "code",
        action: () => run("inspect"),
      },
    );
    const hostRect = this.viewHost.getBoundingClientRect();
    const rootRect = this.root.getBoundingClientRect();
    const x = hostRect.left - rootRect.left + event.x;
    const y = hostRect.top - rootRect.top + event.y;
    this.showContextMenu(x, y, items);
  }

  private openTabMenu(tab: Tab, event: MouseEvent): void {
    this.contextEvent = null;
    if (this.menuOpen) this.toggleMenu(false);
    const bookmarked = tab.url !== "" && this.isBookmarked(tab.url);
    const items: MenuItem[] = [
      { label: this.text("Открыть", "Open"), icon: "chevronRight", action: () => this.activate(tab.id) },
      { label: this.text("Обновить", "Reload"), icon: "refresh", action: () => { this.activate(tab.id); this.view()?.reload?.(); } },
      { label: this.text("Дублировать", "Duplicate"), icon: "plus", action: () => this.openTab(tab.url, tab.isPrivate === true) },
      {
        label: this.text("Копировать адрес", "Copy address"),
        icon: "clipboard",
        disabled: tab.url === "",
        action: () =>
          void this.copyText(tab.url).then((copied) => {
            if (copied) this.options.notify(this.text("Адрес скопирован", "Address copied"));
          }),
      },
      {
        label: bookmarked ? this.text("Убрать из закладок", "Remove bookmark") : this.text("Добавить в закладки", "Bookmark"),
        icon: "star",
        action: () => this.toggleBookmarkFor(tab),
      },
      { separator: true },
      {
        label: this.text("Закрыть", "Close"),
        icon: "close",
        action: () => this.closeTab(tab.id),
      },
      {
        label: this.text("Закрыть другие", "Close other tabs"),
        icon: "close",
        disabled: this.tabs.size <= 1,
        action: () => {
          for (const id of [...this.tabs.keys()]) {
            if (id !== tab.id) this.closeTab(id);
          }
        },
      },
    ];
    const rootRect = this.root.getBoundingClientRect();
    this.showContextMenu(event.clientX - rootRect.left, event.clientY - rootRect.top, items);
  }

  /* ------------------------------------------------------------------ */
  /* Overlays: file chooser and value picker                            */
  /* ------------------------------------------------------------------ */

  private beginOverlay(dialog: HTMLElement, cancel: () => void, className: string): void {
    const backdrop = h("div", { class: `browser-overlay ${className}`.trim(), attrs: { tabindex: "-1" } });
    backdrop.append(dialog);
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) cancel();
    });
    backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    });
    this.overlayHost.replaceChildren(backdrop);
    queueMicrotask(() => {
      const focusable = dialog.querySelector<HTMLElement>(
        "input:not([disabled]), select:not([disabled]), button.primary",
      );
      focusable?.focus();
    });
  }

  private closeOverlay(): void {
    this.chooser = null;
    this.picker = null;
    this.overlayHost.replaceChildren();
  }

  private cancelOverlay(): void {
    const chooser = this.chooser;
    const picker = this.picker;
    this.closeOverlay();
    if (chooser !== null) this.safely(() => chooser.event.cancel());
    if (picker !== null) this.safely(() => picker.event.cancel());
  }

  private closeOverlays(): void {
    this.closeShield();
    this.closeProfileMenu();
    this.closeTranslate();
    this.closeExtensionPopup();
    const chooser = this.chooser;
    const picker = this.picker;
    this.closeOverlay();
    if (chooser !== null) this.safely(() => chooser.event.cancel());
    if (picker !== null) this.safely(() => picker.event.cancel());
  }

  private overlayTitle(text: string, subtitle = ""): HTMLElement {
    return h(
      "div",
      { class: "browser-overlay-head" },
      h("div", {}, h("h2", { text }), subtitle === "" ? null : h("p", { text: subtitle })),
    );
  }

  private overlayButton(label: string, primary: boolean, action: () => void): HTMLButtonElement {
    return h("button", {
      class: primary ? "browser-overlay-button primary" : "browser-overlay-button",
      attrs: { type: "button" },
      text: label,
      on: { click: action },
    }) as HTMLButtonElement;
  }

  /* File chooser ------------------------------------------------------- */

  private onFileChooser(event: FileChooserEvent, viewId: string): void {
    event.preventDefault();
    const mode =
      event.mode === "open-multiple" || event.mode === "open-folder" || event.mode === "save"
        ? event.mode
        : "open";
    if (this.chooser !== null || this.picker !== null) this.cancelOverlay();
    const folder = event.currentFolder !== undefined && event.currentFolder !== "" ? event.currentFolder : event.home;
    // A page controls suggestedName; never let it prefill an absolute path
    // outside the download folder.
    const suggested = event.suggestedName.replace(/^.*[\\/]/, "");
    this.chooser = {
      viewId,
      event,
      mode,
      accept: [...event.accept],
      folder,
      fileName: suggested,
      selected: new Set(),
      entries: [],
      busy: false,
      status: "",
    };
    this.renderChooser();
    void this.loadChooserFolder(folder);
  }

  private renderChooser(): void {
    const state = this.chooser;
    if (state === null) return;
    const title =
      state.mode === "save"
        ? this.text("Сохранить файл", "Save file")
        : state.mode === "open-folder"
          ? this.text("Выбрать папку", "Choose folder")
          : state.mode === "open-multiple"
            ? this.text("Выбрать файлы", "Choose files")
            : this.text("Открыть файл", "Open file");
    const dialog = h("div", { class: "browser-overlay-dialog browser-chooser" });
    const crumbs = h("div", { class: "browser-chooser-crumbs" });
    const rootButton = h("button", {
      class: "browser-chooser-crumb",
      attrs: { type: "button" },
      text: "/",
      on: { click: () => void this.loadChooserFolder("/") },
    });
    crumbs.append(rootButton);
    let path = "";
    for (const part of state.folder.split("/").filter(Boolean)) {
      path += `/${part}`;
      const target = path;
      crumbs.append(
        h("span", { class: "browser-chooser-sep", text: "›" }),
        h("button", {
          class: "browser-chooser-crumb",
          attrs: { type: "button" },
          text: part,
          on: { click: () => void this.loadChooserFolder(target) },
        }),
      );
    }
    const up = h("button", {
      class: "browser-mini-button",
      attrs: { type: "button", title: this.text("Вверх", "Up") },
      html: icon("arrowUp", 13),
      on: { click: () => void this.loadChooserFolder(browserParentFolder(state.folder)) },
    });
    const home = h("button", {
      class: "browser-mini-button",
      attrs: { type: "button", title: this.text("Домашняя папка", "Home folder") },
      html: icon("home", 13),
      on: { click: () => void this.loadChooserFolder(state.event.home) },
    });
    const refresh = h("button", {
      class: "browser-mini-button",
      attrs: { type: "button", title: this.text("Обновить", "Refresh") },
      html: icon("refresh", 13),
      on: { click: () => void this.loadChooserFolder(state.folder) },
    });
    const list = h("div", { class: "browser-chooser-list" });
    if (state.busy) {
      list.append(h("p", { class: "browser-empty", text: this.text("Загрузка…", "Loading…") }));
    } else {
      if (state.status !== "") {
        list.append(h("p", { class: "browser-error", text: state.status }));
      }
      if (state.entries.length === 0 && state.status === "") {
        list.append(h("p", { class: "browser-empty", text: this.text("Здесь ничего нет.", "Nothing here.") }));
      }
    }
    for (const entry of state.entries) {
      if (!entry.directory && !browserFileAccepted(entry.name, state.accept)) continue;
      const selected = state.selected.has(entry.path);
      const row = h(
        "button",
        {
          class: `browser-chooser-row ${selected ? "selected" : ""} ${entry.directory ? "directory" : ""}`.trim(),
          attrs: { type: "button" },
          dataset: { path: entry.path },
          on: {
            click: () => this.selectChooserEntry(entry),
            dblclick: () => {
              if (entry.directory) void this.loadChooserFolder(entry.path);
              else this.chooseEntry(entry);
            },
          },
        },
        h("span", { class: "browser-chooser-icon" }, icon(entry.directory ? "folder" : "file", 15)),
        h("span", { class: "browser-chooser-name", text: entry.name }),
        h("span", { class: "browser-chooser-size", text: entry.directory ? "" : formatSize(entry.size) }),
        h("span", { class: "browser-chooser-date", text: entry.directory ? "" : formatDate(entry.modifiedMs, this.lang) }),
      );
      list.append(row);
    }
    const nameInput = h("input", {
      class: "browser-chooser-name-input",
      attrs: {
        type: "text",
        spellcheck: "false",
        value: state.fileName,
        placeholder: this.text("Имя файла", "File name"),
        "aria-label": this.text("Имя файла", "File name"),
      },
    }) as HTMLInputElement;
    nameInput.addEventListener("input", () => {
      state.fileName = nameInput.value;
    });
    nameInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.acceptChooser();
      }
    });
    const foot = h(
      "div",
      { class: "browser-chooser-foot" },
      state.mode === "save"
        ? h("label", { class: "browser-chooser-name-field" }, h("span", { text: this.text("Имя", "Name") }), nameInput)
        : h("span", {
            class: "browser-chooser-status",
            text: this.chooserStatusText(state),
          }),
      h(
        "div",
        { class: "browser-overlay-actions" },
        this.overlayButton(this.text("Отмена", "Cancel"), false, () => this.cancelChooser()),
        this.overlayButton(
          state.mode === "save" ? this.text("Сохранить", "Save") : this.text("Выбрать", "Choose"),
          true,
          () => this.acceptChooser(),
        ),
      ),
    );
    dialog.append(
      this.overlayTitle(title, state.folder),
      h("div", { class: "browser-chooser-nav" }, crumbs, up, home, refresh),
      list,
      foot,
    );
    this.beginOverlay(dialog, () => this.cancelChooser(), "browser-chooser-overlay");
    queueMicrotask(() => {
      if (state.mode === "save") nameInput.focus();
    });
  }

  private async loadChooserFolder(folder: string): Promise<void> {
    const state = this.chooser;
    if (state === null) return;
    state.busy = true;
    state.status = "";
    state.folder = folder;
    state.selected.clear();
    state.entries = [];
    this.renderChooser();
    try {
      const raw = resultOr<DirEntry[]>(await this.options.domicile.files.readDir(folder), []);
      const entries = await Promise.all(
        raw.map(async (entry) => {
          const path = browserJoinPath(folder, entry.name);
          let stat: { fileType?: number; size?: number; modifiedMs?: number } = {};
          try {
            stat = resultOr<{ fileType?: number; size?: number; modifiedMs?: number }>(
              await this.options.domicile.files.stat(path),
              {},
            );
          } catch {
            // The entry may vanish between readDir and stat.
          }
          return {
            name: entry.name,
            path,
            directory: entry.fileType === 1 || stat.fileType === 1,
            size: typeof stat.size === "number" ? stat.size : 0,
            modifiedMs: typeof stat.modifiedMs === "number" ? stat.modifiedMs : undefined,
          };
        }),
      );
      entries.sort((a, b) => {
        if (a.directory !== b.directory) return a.directory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      if (this.chooser !== state) return;
      state.entries = entries;
      state.busy = false;
      this.renderChooser();
    } catch (error) {
      if (this.chooser !== state) return;
      state.busy = false;
      state.status = error instanceof Error ? error.message : String(error);
      this.renderChooser();
    }
  }

  private chooserStatusText(state: ChooserState): string {
    if (state.mode === "open-folder") {
      return [...state.selected][0] ?? state.folder;
    }
    if (state.selected.size > 0) {
      return state.selected.size === 1
        ? [...state.selected][0] ?? ""
        : this.lang === "ru"
          ? `Выбрано: ${state.selected.size}`
          : `Selected: ${state.selected.size}`;
    }
    if (state.accept.length > 0) {
      return `${this.text("Типы", "Types")}: ${state.accept.join(", ")}`;
    }
    return this.text("Любые файлы", "Any files");
  }

  /**
   * Repaint selection in place. Rebuilding the list on every click would
   * replace the row under the pointer and make double-click navigation (and
   * double-click to open) impossible.
   */
  private paintChooserSelection(): void {
    const state = this.chooser;
    if (state === null) return;
    for (const error of this.overlayHost.querySelectorAll<HTMLElement>(".browser-chooser-list .browser-error")) {
      error.remove();
    }
    for (const row of this.overlayHost.querySelectorAll<HTMLElement>(".browser-chooser-row")) {
      row.classList.toggle("selected", state.selected.has(row.dataset.path ?? ""));
    }
    const status = this.overlayHost.querySelector<HTMLElement>(".browser-chooser-status");
    if (status !== null) status.textContent = this.chooserStatusText(state);
    const name = this.overlayHost.querySelector<HTMLInputElement>(".browser-chooser-name-input");
    if (name !== null && state.mode === "save" && name.value !== state.fileName) {
      name.value = state.fileName;
    }
  }

  private selectChooserEntry(entry: FileEntry): void {
    const state = this.chooser;
    if (state === null) return;
    state.status = "";
    if (entry.directory) {
      if (state.mode === "open-folder") {
        state.selected.clear();
        state.selected.add(entry.path);
      } else if (state.mode === "save") {
        void this.loadChooserFolder(entry.path);
        return;
      } else {
        // Open modes enter a folder on double-click; a single click selects
        // nothing, so a folder can never be returned as an uploaded file.
        return;
      }
    } else if (state.mode === "open-multiple") {
      if (state.selected.has(entry.path)) state.selected.delete(entry.path);
      else state.selected.add(entry.path);
    } else {
      state.selected.clear();
      state.selected.add(entry.path);
      state.fileName = entry.name;
    }
    this.paintChooserSelection();
  }

  private chooseEntry(entry: FileEntry): void {
    const state = this.chooser;
    if (state === null) return;
    state.status = "";
    if (entry.directory) {
      if (state.mode === "open-folder") {
        state.selected.clear();
        state.selected.add(entry.path);
        this.acceptChooser();
      } else {
        void this.loadChooserFolder(entry.path);
      }
      return;
    }
    state.selected.clear();
    state.selected.add(entry.path);
    state.fileName = entry.name;
    this.acceptChooser();
  }

  private acceptChooser(): void {
    const state = this.chooser;
    if (state === null) return;
    let paths: string[] = [];
    if (state.mode === "save") {
      const name = state.fileName.trim();
      if (name === "" || name === "." || name === "..") {
        state.status = this.text("Введите имя файла.", "Enter a file name.");
        this.renderChooser();
        return;
      }
      paths = [browserJoinPath(state.folder, name)];
    } else if (state.mode === "open-folder") {
      paths = [state.selected.size > 0 ? [...state.selected][0] ?? state.folder : state.folder];
    } else {
      paths = [...state.selected];
      if (paths.length === 0) {
        state.status = this.text("Выберите файл.", "Select a file.");
        this.renderChooser();
        return;
      }
      if (state.mode === "open" && paths.length > 1) paths = paths.slice(0, 1);
    }
    this.closeOverlay();
    this.safely(() => state.event.choose(paths));
  }

  private cancelChooser(): void {
    const state = this.chooser;
    this.closeOverlay();
    if (state !== null) this.safely(() => state.event.cancel());
  }

  /* Value picker ------------------------------------------------------- */

  private onPicker(event: PickerEvent, viewId: string): void {
    event.preventDefault();
    if (this.chooser !== null || this.picker !== null) this.cancelOverlay();
    this.picker = { viewId, event };
    this.renderPicker();
  }

  private renderPicker(): void {
    const state = this.picker;
    if (state === null) return;
    const event = state.event;
    const dialog = h("div", { class: "browser-overlay-dialog browser-picker" });
    const title =
      event.kind === "color"
        ? this.text("Выбрать цвет", "Choose a color")
        : event.kind === "list"
          ? this.text("Выбрать значение", "Choose a value")
          : this.text("Выбрать дату и время", "Choose a date or time");
    let control: HTMLInputElement | HTMLSelectElement;
    if (event.kind === "list" && event.options.length > 0) {
      control = h("select", { class: "browser-picker-input" }) as HTMLSelectElement;
      for (const [index, option] of event.options.entries()) {
        (control as HTMLSelectElement).append(
          h("option", {
            text: event.labels[index] || option,
            attrs: { value: option },
          }),
        );
      }
      (control as HTMLSelectElement).value = event.options.includes(event.value)
        ? event.value
        : event.options[0] ?? "";
    } else if (event.kind === "color") {
      control = h("input", {
        class: "browser-picker-input",
        attrs: { type: "text", spellcheck: "false", value: event.value || "#7aa2ff", placeholder: "#rrggbb" },
      }) as HTMLInputElement;
    } else {
      const type =
        event.kind === "date" ||
        event.kind === "time" ||
        event.kind === "datetime-local" ||
        event.kind === "month" ||
        event.kind === "week"
          ? event.kind
          : "text";
      control = h("input", {
        class: "browser-picker-input",
        attrs: {
          type,
          value: event.value,
          min: event.min,
          max: event.max,
          step: event.step,
        },
      }) as HTMLInputElement;
    }
    const hint = h("p", { class: "browser-error", text: "" });
    hint.hidden = true;
    const body = h("div", { class: "browser-picker-body" }, control, hint);
    if (event.kind === "color" && event.options.length > 0) {
      const swatches = h("div", { class: "browser-picker-swatches" });
      for (const option of event.options) {
        swatches.append(
          h("button", {
            class: "browser-picker-swatch",
            attrs: { type: "button", title: option, style: `--swatch:${option}` },
            on: {
              click: () => {
                (control as HTMLInputElement).value = option;
              },
            },
          }),
        );
      }
      body.append(swatches);
    }
    const accept = (): void => {
      const value = control.value.trim();
      if (value === "") {
        control.focus();
        return;
      }
      if (event.kind === "color" && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) {
        hint.hidden = false;
        hint.textContent = this.text("Введите цвет вида #rrggbb.", "Enter a color such as #rrggbb.");
        control.focus();
        return;
      }
      this.closeOverlay();
      this.safely(() => event.choose(value));
    };
    control.addEventListener("keydown", (keyboard) => {
      const key = keyboard as KeyboardEvent;
      if (key.key === "Enter") {
        key.preventDefault();
        accept();
      }
    });
    dialog.append(
      this.overlayTitle(title),
      body,
      h(
        "div",
        { class: "browser-overlay-actions" },
        this.overlayButton(this.text("Отмена", "Cancel"), false, () => {
          this.closeOverlay();
          this.safely(() => event.cancel());
        }),
        this.overlayButton(this.text("Выбрать", "Choose"), true, accept),
      ),
    );
    this.beginOverlay(
      dialog,
      () => {
        this.closeOverlay();
        this.safely(() => event.cancel());
      },
      "browser-picker-overlay",
    );
  }

  /* Engine prompts ----------------------------------------------------- */

  private onDialog(event: DialogEvent, _viewId: string): void {
    event.preventDefault();
    const origin = event.origin ?? "";
    const title = origin === "" ? this.text("Страница", "Page") : origin;
    void (async () => {
      try {
        if (event.dialogType === "alert") {
          await this.options.confirm({
            title,
            message: event.message,
            confirmText: "OK",
            cancelText: "OK",
          });
          event.accept();
          return;
        }
        if (event.dialogType === "prompt") {
          const value = await this.options.prompt({
            title,
            message: event.message,
            value: event.defaultValue,
            confirmText: this.text("ОК", "OK"),
            cancelText: this.text("Отмена", "Cancel"),
          });
          if (value === null) event.dismiss();
          else event.accept(value);
          return;
        }
        if (event.dialogType === "beforeunload") {
          const leave = await this.options.confirm({
            title: this.text("Уйти со страницы?", "Leave this page?"),
            message: this.text(
              "Страница просит подтвердить уход. Несохранённые изменения могут быть потеряны.",
              "The page asks you to confirm leaving. Unsaved changes may be lost.",
            ),
            detail: origin,
            confirmText: this.text("Уйти", "Leave"),
            cancelText: this.text("Остаться", "Stay"),
            danger: true,
          });
          if (leave) event.accept();
          else event.dismiss();
          return;
        }
        const ok = await this.options.confirm({
          title,
          message: event.message,
          confirmText: this.text("ОК", "OK"),
          cancelText: this.text("Отмена", "Cancel"),
        });
        if (ok) event.accept();
        else event.dismiss();
      } catch (error) {
        console.warn("infinity-browser: dialog answer failed", error);
      }
    })();
  }

  private onSignIn(event: SignInEvent, _viewId: string): void {
    event.preventDefault();
    void (async () => {
      try {
        if (!this.vaultUnlocked) await this.loadVault(true);
        const entry = browserBestVaultEntry(this.vaultEntries, event.url);
        if (entry === undefined) {
          this.options.notify(
            this.text(
              `Нет сохранённого входа для ${browserHost(event.url) || event.url}`,
              `No saved login for ${browserHost(event.url) || event.url}`,
            ),
          );
          this.panel = "passwords";
          this.renderSidebar();
          event.dismiss();
          return;
        }
        const ok = await this.options.confirm({
          title: this.text("Требуется вход", "Sign in required"),
          message: this.text(
            `Отправить логин «${entry.username || entry.title}» для ${browserHost(event.url) || event.url}?`,
            `Send the login “${entry.username || entry.title}” for ${browserHost(event.url) || event.url}?`,
          ),
          detail: [
            event.realm === "" ? "" : this.text(`Область: ${event.realm}`, `Realm: ${event.realm}`),
            event.secure
              ? this.text("Соединение защищено.", "The connection is secure.")
              : this.text("Внимание: пароль пойдёт без шифрования.", "Warning: the password will cross the network unencrypted."),
          ]
            .filter(Boolean)
            .join("\n"),
          confirmText: this.text("Войти", "Sign in"),
          cancelText: this.text("Отмена", "Cancel"),
          danger: !event.secure,
        });
        if (!ok) {
          event.dismiss();
          return;
        }
        const secret = await this.vaultSecret(entry.id);
        if (secret === null) {
          event.dismiss();
          return;
        }
        event.signIn(secret.username || entry.username, secret.password);
      } catch (error) {
        console.warn("infinity-browser: sign-in answer failed", error);
      }
    })();
  }

  private onPermission(event: PermissionRequestEvent, viewId: string): void {
    event.preventDefault();
    const wantsNotifications = event.permissions.includes("notifications");
    if (wantsNotifications && !this.siteNotificationsEnabled) {
      this.options.notify(this.text(
        "Уведомления сайтов выключены в настройках браузера.",
        "Site notifications are disabled in the browser settings.",
      ));
      event.dismiss();
      return;
    }
    const names = event.permissions.map((permission) => this.permissionLabel(permission)).join(", ");
    void (async () => {
      try {
        const allow = await this.options.confirm({
          title: this.text("Разрешение сайта", "Site permission"),
          message: this.text(
            `${browserHost(event.origin) || event.origin} запрашивает: ${names}`,
            `${browserHost(event.origin) || event.origin} requests: ${names}`,
          ),
          detail: event.origin,
          confirmText: this.text("Разрешить", "Allow"),
          cancelText: this.text("Заблокировать", "Block"),
        });
        if (allow) {
          event.allow();
          if (wantsNotifications) {
            this.recordSitePermission(
              this.profileIdForView(viewId),
              event.origin,
              "allow",
            );
          }
        } else {
          event.deny();
          if (wantsNotifications) {
            this.recordSitePermission(
              this.profileIdForView(viewId),
              event.origin,
              "block",
            );
          }
        }
      } catch (error) {
        console.warn("infinity-browser: permission answer failed", error);
      }
    })();
  }

  private onExternalApp(event: ExternalAppEvent, _viewId: string): void {
    event.preventDefault();
    if (isDangerousScheme(event.url) || browserScheme(event.url) === "file") {
      this.safely(() => event.dismiss());
      return;
    }
    void (async () => {
      try {
        const open = await this.options.confirm({
          title: this.text("Открыть внешнее приложение?", "Open an external application?"),
          message: event.url,
          detail: event.origin,
          confirmText: this.text("Открыть", "Open"),
          cancelText: this.text("Отмена", "Cancel"),
        });
        if (open) event.open();
        else event.dismiss();
      } catch (error) {
        console.warn("infinity-browser: external app answer failed", error);
      }
    })();
  }

  private onPrompt(event: PromptEvent, _viewId: string): void {
    event.preventDefault();
    void (async () => {
      try {
        if (event.kind === "unresponsive") {
          const stop = await this.options.confirm({
            title: this.text("Страница не отвечает", "Page unresponsive"),
            message: this.text(
              `Завершить страницу «${event.subject || browserHost(event.origin)}»?`,
              `Stop the page “${event.subject || browserHost(event.origin)}”?`,
            ),
            confirmText: this.text("Завершить", "Stop"),
            cancelText: this.text("Подождать", "Wait"),
            danger: true,
          });
          if (stop) event.accept();
          else event.dismiss();
          return;
        }
        if (event.kind === "resend-form") {
          const resend = await this.options.confirm({
            title: this.text("Повторить отправку формы?", "Resend the form?"),
            message: this.text(
              `Перезагрузка «${event.subject || event.origin}» отправит форму ещё раз.`,
              `Reloading “${event.subject || event.origin}” sends its form again.`,
            ),
            confirmText: this.text("Отправить", "Resend"),
            cancelText: this.text("Отмена", "Cancel"),
          });
          if (resend) event.accept();
          else event.dismiss();
          return;
        }
        if (event.kind === "file-dangerous") {
          const save = await this.options.confirm({
            title: this.text("Сохранить файл?", "Save this file?"),
            message: this.text(
              `Файл «${event.subject}» может быть опасным.`,
              `The file “${event.subject}” may be harmful.`,
            ),
            confirmText: this.text("Сохранить", "Save"),
            cancelText: this.text("Отмена", "Cancel"),
            danger: true,
          });
          if (save) event.accept();
          else event.dismiss();
          return;
        }
        if (event.kind === "file-view" || event.kind === "file-edit") {
          const ok = await this.options.confirm({
            title: this.text("Доступ к файлу", "File access"),
            message: this.text(
              `Сайт просит ${event.kind === "file-edit" ? "изменить" : "просмотреть"} файл «${event.subject}».`,
              `The site asks to ${event.kind === "file-edit" ? "edit" : "view"} “${event.subject}”.`,
            ),
            detail: event.details[0] ?? "",
            confirmText: this.text("Разрешить", "Allow"),
            cancelText: this.text("Отмена", "Cancel"),
          });
          if (ok) event.accept();
          else event.dismiss();
          return;
        }
        if (event.kind === "bluetooth-confirm") {
          const pair = await this.options.confirm({
            title: this.text("Подключить Bluetooth?", "Pair over Bluetooth?"),
            message: event.subject,
            detail: event.pin === "" ? "" : this.text(`PIN: ${event.pin}`, `PIN: ${event.pin}`),
            confirmText: this.text("Подключить", "Pair"),
            cancelText: this.text("Отмена", "Cancel"),
          });
          if (pair) event.accept();
          else event.dismiss();
          return;
        }
        if (event.kind === "bluetooth-pin") {
          const pin = await this.options.prompt({
            title: this.text("PIN Bluetooth", "Bluetooth PIN"),
            message: this.text(`Введите PIN для «${event.subject}».`, `Enter the PIN for “${event.subject}”.`),
            password: true,
            confirmText: this.text("Отправить", "Send"),
            cancelText: this.text("Отмена", "Cancel"),
          });
          if (pin === null) event.dismiss();
          else event.accept(undefined, pin);
          return;
        }
        if (
          event.kind === "extension-permissions" ||
          event.kind === "extension-install" ||
          event.kind === "extension-re-enable"
        ) {
          const allow = await this.options.confirm({
            title:
              event.kind === "extension-install"
                ? this.text("Установить расширение?", "Install the extension?")
                : event.kind === "extension-re-enable"
                  ? this.text("Включить расширение?", "Enable the extension?")
                  : this.text("Разрешение расширения", "Extension permission"),
            message: this.text(
              `«${event.subject}» запрашивает доступ.`,
              `“${event.subject}” asks for access.`,
            ),
            detail: event.details.join("\n"),
            confirmText: this.text("Разрешить", "Allow"),
            cancelText: this.text("Запретить", "Deny"),
          });
          if (allow) event.accept();
          else event.dismiss();
          return;
        }
        event.dismiss();
      } catch (error) {
        console.warn("infinity-browser: prompt answer failed", error);
      }
    })();
  }

  /* ------------------------------------------------------------------ */
  /* History, bookmarks, vault and agent                                */
  /* ------------------------------------------------------------------ */

  private toggleFind(force?: boolean): void {
    this.findOpen = force ?? !this.findOpen;
    this.findBar.classList.toggle("open", this.findOpen);
    if (this.findOpen) {
      this.findInput.focus();
      this.findInput.select();
    } else {
      this.closeFind();
    }
  }

  private closeFind(): void {
    this.findOpen = false;
    this.findBar.classList.remove("open");
    this.view()?.stopFinding?.();
    this.findInput.value = "";
    this.findCount.textContent = "";
  }

  private find(forward: boolean): void {
    const view = this.view();
    const query = this.findInput.value;
    if (view === undefined || query === "") return;
    view.find?.(query, !forward);
    this.renderFindCount();
  }

  private renderFindCount(): void {
    const view = this.view();
    const count = view?.findMatches ?? 0;
    this.findCount.textContent = this.findOpen && count > 0 ? `${view?.findActiveMatch ?? 0}/${count}` : "";
  }

  private setZoom(value: number): void {
    const view = this.view();
    if (view === undefined) return;
    try {
      view.setZoom?.(browserClampZoom(value));
    } catch (error) {
      this.options.notify(error instanceof Error ? error.message : String(error));
    }
    this.renderToolbar();
  }

  private zoomBy(delta: number): void {
    const view = this.view();
    const current = view?.zoom ?? 1;
    const next = browserClampZoom(current + delta);
    if (Math.abs(next - current) < 0.001) return;
    this.setZoom(next);
  }

  private toggleBookmark(): void {
    const tab = this.activeTab();
    if (tab === undefined) return;
    this.toggleBookmarkFor(tab);
  }

  private toggleBookmarkFor(tab: Tab): void {
    if (tab.url === "") return;
    const index = this.bookmarks.findIndex((bookmark) => bookmark.url === tab.url);
    if (index >= 0) {
      this.bookmarks.splice(index, 1);
      this.options.notify(this.text("Закладка удалена", "Bookmark removed"));
    } else {
      this.bookmarks.unshift({ url: tab.url, title: tab.title || tab.url, at: Date.now() });
      this.options.notify(this.text("Добавлено в закладки", "Bookmarked"));
    }
    writeList(BOOKMARKS_KEY, this.bookmarks, 500);
    this.renderToolbar();
    if (this.panel !== "agent") this.renderSidebar();
  }

  private isBookmarked(url: string): boolean {
    return this.bookmarks.some((bookmark) => bookmark.url === url);
  }

  private recordVisit(url: string, title: string): void {
    if (url === "" || url.startsWith("about:") || url.startsWith("chrome")) return;
    const entry = { url, title: title || url, at: Date.now() };
    this.history = [entry, ...this.history.filter((item) => item.url !== url)].slice(0, MAX_HISTORY);
    writeList(HISTORY_KEY, this.history);
  }

  private async translateSelection(text: string): Promise<void> {
    const trimmed = text.trim();
    if (trimmed === "") return;
    const target = this.lang === "ru" ? "ru" : "en";
    const source = target === "ru" ? "en" : "ru";
    const result = await this.options.api.post<Record<string, unknown>>(
      "/api/translator/translate",
      { text: trimmed.slice(0, 4000), source, target, online: false },
      { timeoutSeconds: 30 },
    );
    if (!result.ok) {
      this.options.notify(result.error);
      return;
    }
    const payload = result.value !== null && typeof result.value === "object"
      ? (result.value as Record<string, unknown>)
      : {};
    const translated = typeof payload.text === "string" ? payload.text : "";
    if (payload.ok !== true || translated === "") {
      this.options.notify(this.text("Перевод не удался", "Translation failed"));
      return;
    }
    this.showTranslation(trimmed, translated, typeof payload.coverage === "number" ? payload.coverage : 0);
  }

  private showTranslation(original: string, translated: string, coverage: number): void {
    const close = (): void => {
      backdrop.remove();
      card.remove();
    };
    const copy = h("button", {
      class: "browser-panel-action",
      attrs: { type: "button" },
      text: this.text("Копировать", "Copy"),
      on: {
        click: () => {
          void navigator.clipboard?.writeText(translated).then(() => {
            this.options.notify(this.text("Перевод скопирован", "Translation copied"));
            close();
          }).catch(() => this.options.notify(this.text("Буфер обмена недоступен", "Clipboard unavailable")));
        },
      },
    });
    const card = h("div", { class: "browser-translation-card", attrs: { role: "dialog", "aria-label": this.text("Перевод", "Translation") } },
      h("div", { class: "browser-translation-head" },
        h("span", { html: icon("globe", 16) }),
        h("div", {}, h("b", { text: this.text("Перевод выделенного", "Selection translation") }), h("small", { text: `${Math.round(coverage)}% ${this.text("покрытия", "coverage")}` }))),
      h("p", { class: "browser-translation-original", text: original.slice(0, 1200) }),
      h("p", { class: "browser-translation-result", text: translated }),
      h("div", { class: "browser-translation-actions" }, copy,
        h("button", { class: "browser-panel-action", attrs: { type: "button" }, text: this.text("Закрыть", "Close"), on: { click: close } })));
    const backdrop = h("div", { class: "browser-translation-backdrop", on: { click: close } });
    this.overlayHost.append(backdrop, card);
  }

  private toggleTranslate(): void {
    if (this.translatePopover !== null) {
      this.closeTranslate();
      return;
    }
    this.renderTranslate();
  }

  private closeTranslate(): void {
    this.translatePopover?.remove();
    this.translateBackdrop?.remove();
    this.translatePopover = null;
    this.translateBackdrop = null;
  }

  private renderTranslate(): void {
    this.closeTranslate();
    const view = this.view();
    const translated = this.translatedTabs.has(this.activeId);
    const rect = this.translateButton.getBoundingClientRect();
    const width = Math.min(330, window.innerWidth - 24);
    const backdrop = h("div", {
      class: "browser-shield-backdrop",
      on: { click: () => this.closeTranslate() },
    });
    const popover = h("div", {
      class: "browser-translate-popover",
      attrs: { role: "dialog", "aria-label": this.text("Перевод страницы", "Translate page") },
    });
    const left = Math.min(
      Math.max(12, this.layout === "sidebar" ? rect.right + 8 : rect.right - width),
      Math.max(12, window.innerWidth - width - 12),
    );
    popover.style.left = `${left}px`;
    popover.style.top = `${rect.bottom + 8}px`;

    const select = h("select", {
      class: "browser-translate-select",
      attrs: { "aria-label": this.text("Язык перевода", "Target language") },
    }) as HTMLSelectElement;
    for (const [code, label] of TRANSLATE_LANGUAGES) {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = label;
      option.selected = code === this.translateTarget;
      select.append(option);
    }
    select.addEventListener("change", () => {
      this.translateTarget = select.value;
      try {
        localStorage.setItem(TRANSLATE_TARGET_KEY, select.value);
      } catch {
        // Private mode: the choice still applies for this session.
      }
    });

    popover.append(
      h("div", { class: "browser-shield-head" },
        h("span", { class: "browser-shield-icon", html: icon("globe", 16) }),
        h("div", {},
          h("b", { text: this.text("Перевод страницы", "Translate page") }),
          h("small", {
            text: view === undefined
              ? this.text("Сначала откройте страницу", "Open a page first")
              : browserHost(view.url ?? ""),
          }),
        ),
      ),
      h("label", { class: "browser-translate-row" },
        h("span", { text: this.text("Перевести на", "Translate to") }),
        select,
      ),
      h("p", { class: "browser-shield-note" },
        h("span", {
          text: this.text(
            "Google Translate получает URL страницы и загружает её содержимое. Страницы с входом и приватные вкладки не переводятся.",
            "Google Translate receives the page URL and fetches its content. Authenticated pages and private tabs are not translated.",
          ),
        }),
      ),
      h("div", { class: "browser-shield-actions" },
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button", ...(view === undefined ? { disabled: "disabled" } : {}) },
          text: this.text("Перевести", "Translate"),
          on: {
            click: () => {
              this.closeTranslate();
              void this.translatePage();
            },
          },
        }),
        translated
          ? h("button", {
              class: "browser-panel-action",
              attrs: { type: "button" },
              text: this.text("Показать оригинал", "Show original"),
              on: {
                click: () => {
                  this.closeTranslate();
                  this.restoreTranslatedPage();
                },
              },
            })
          : null,
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Закрыть", "Close"),
          on: { click: () => this.closeTranslate() },
        }),
      ),
    );
    this.overlayHost.append(backdrop, popover);
    this.translateBackdrop = backdrop;
    this.translatePopover = popover;
  }

  private async translatePage(): Promise<void> {
    const view = this.view();
    const tab = this.activeTab();
    const url = view?.url ?? "";
    if (tab === undefined || url === "") {
      this.options.notify(this.text("Сначала откройте страницу", "Open a page first"));
      return;
    }
    if (!/^https?:/i.test(url)) {
      this.options.notify(this.text(
        "Перевод доступен только для http(s)-страниц",
        "Translation is only available for http(s) pages",
      ));
      return;
    }
    if (tab.isPrivate === true) {
      this.options.notify(this.text(
        "Приватные вкладки не отправляются в Google",
        "Private tabs are not sent to Google",
      ));
      return;
    }
    let consent = false;
    try {
      consent = localStorage.getItem(TRANSLATE_CONSENT_KEY) === "yes";
    } catch {
      // Private mode: ask each time.
    }
    if (!consent) {
      const confirmed = await this.options.confirm({
        title: this.text("Перевести страницу?", "Translate the page?"),
        message: this.text(
          "Google получит URL страницы и загрузит её содержимое. Не используйте для страниц с входом и приватных данных.",
          "Google will receive the page URL and fetch its content. Do not use it for authenticated or private pages.",
        ),
        detail: url,
        confirmText: this.text("Перевести", "Translate"),
        cancelText: this.text("Отмена", "Cancel"),
      });
      if (!confirmed) return;
      try {
        localStorage.setItem(TRANSLATE_CONSENT_KEY, "yes");
      } catch {
        // Private mode: consent lasts for this session.
      }
    }
    const external = new URL("https://translate.google.com/translate");
    external.searchParams.set("sl", "auto");
    external.searchParams.set("tl", this.translateTarget);
    external.searchParams.set("u", url);
    this.pendingTranslate = {
      originalId: this.activeId,
      originalUrl: url,
      target: this.translateTarget,
    };
    this.openTab(external.toString());
  }

  private restoreTranslatedPage(): void {
    const translated = this.activeId;
    const original = this.translatedTabs.get(translated);
    if (original === undefined) {
      this.options.notify(this.text(
        "Это вкладка не является переводом",
        "This tab is not a translated page",
      ));
      return;
    }
    this.translatedTabs.delete(translated);
    if (original.originalId !== "" && this.tabs.has(original.originalId)) {
      this.closeTab(translated);
      this.activate(original.originalId);
      return;
    }
    this.navigate(original.originalUrl);
  }

  private async loadVault(silent = false): Promise<void> {
    if (this.vaultPromise !== null) return this.vaultPromise;
    let task: Promise<void>;
    task = this.doLoadVault(silent).finally(() => {
      if (this.vaultPromise === task) this.vaultPromise = null;
    });
    this.vaultPromise = task;
    return task;
  }

  private async doLoadVault(silent: boolean): Promise<void> {
    this.vaultBusy = true;
    this.vaultError = "";
    if (!silent) this.renderSidebar();
    try {
      const status = await this.options.api.get<Record<string, unknown>>("/api/vault/status");
      const value = asRecord(status.value);
      this.vaultUnlocked = status.ok && value.unlocked === true;
      if (!status.ok) this.vaultError = status.error;
      if (!this.vaultUnlocked) {
        this.vaultEntries = [];
        return;
      }
      const list = await this.options.api.get<Record<string, unknown>>("/api/vault/entries");
      if (!list.ok) {
        this.vaultUnlocked = false;
        this.vaultEntries = [];
        this.vaultError = list.error;
        return;
      }
      this.vaultEntries = asArray(asRecord(list.value).entries)
        .map((item) => {
          const row = asRecord(item);
          return {
            id: asText(row.id),
            title: asText(row.title) || asText(row.username) || "Login",
            username: asText(row.username),
            url: asText(row.url),
            has_password: row.has_password === true,
          };
        })
        .filter((entry) => entry.id !== "");
    } catch (error) {
      this.vaultUnlocked = false;
      this.vaultEntries = [];
      this.vaultError = error instanceof Error ? error.message : String(error);
    } finally {
      this.vaultBusy = false;
      if (!silent || this.panel === "passwords") this.renderSidebar();
      this.renderToolbar();
    }
  }

  private async vaultSecret(id: string): Promise<{ username: string; password: string } | null> {
    try {
      const result = await this.options.api.get<Record<string, unknown>>(
        `/api/vault/entry?id=${encodeURIComponent(id)}`,
      );
      if (!result.ok) {
        this.options.notify(result.error || this.text("Не удалось прочитать вход", "Could not read the login"));
        return null;
      }
      const entry = asRecord(asRecord(result.value).entry);
      const password = asText(entry.password);
      if (password === "") {
        this.options.notify(this.text("В этом входе нет пароля", "This login has no password"));
        return null;
      }
      return { username: asText(entry.username), password };
    } catch (error) {
      this.options.notify(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  private async copyVault(id: string, field: "username" | "password"): Promise<void> {
    const secret = await this.vaultSecret(id);
    if (secret === null) return;
    const value = field === "username" ? secret.username : secret.password;
    if (value === "") {
      this.options.notify(this.text("Поле пустое", "Field is empty"));
      return;
    }
    await this.copyText(value).then((copied) => {
      if (!copied) return;
      this.options.notify(
        field === "username"
          ? this.text("Логин скопирован", "Username copied")
          : this.text("Пароль скопирован", "Password copied"),
      );
    });
  }

  private async copyText(value: string): Promise<boolean> {
    if (value === "") return false;
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // The shell usually has no Clipboard API permission; fall back to wl-copy.
    }
    // Keep the secret out of argv.  A 0600 file under XDG_RUNTIME_DIR is
    // readable only by this user and lives in tmpfs on a normal session.
    const suffix = typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const name = `infinityos-clipboard-${suffix}.txt`;
    let path = "";
    try {
      const runtime = (await this.options.run([
        "sh",
        "-c",
        'printf %s "${XDG_RUNTIME_DIR:-/tmp}"',
      ])).trim() || "/tmp";
      path = `${runtime.replace(/\/+$/, "")}/${name}`;
      await this.options.run([
        "sh",
        "-c",
        'umask 077; : > "$1"; chmod 600 "$1"',
        "_",
        path,
      ]);
      await this.options.domicile.files.write(path, value);
      await this.options.run([
        "sh",
        "-c",
        'wl-copy < "$1"; rm -f "$1"',
        "_",
        path,
      ]);
      return true;
    } catch (error) {
      if (path !== "") {
        try {
          await this.options.run(["sh", "-c", 'rm -f "$1"', "_", path]);
        } catch {
          // Best effort.
        }
      }
      this.options.notify(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  private async askAgent(input: HTMLInputElement): Promise<void> {
    const question = input.value.trim();
    if (question === "" || this.agentBusy) return;
    input.value = "";
    this.agentMessages.push({ role: "user", text: question });
    this.agentBusy = true;
    if (this.panel === "agent") this.renderSidebar();
    try {
      const ready = await this.options.agent.ensureGateway();
      if (!ready.ok) throw new Error(ready.error);
      let stored = "";
      try {
        stored = localStorage.getItem(AGENT_SESSION_KEY) ?? "";
      } catch {
        // A blocked store only means no session from a previous run.
      }
      let session = this.agentSessionId || stored;
      if (session === "") {
        const created = await this.options.agent.createSession(
          `${this.text("Браузер", "Browser")} — ${new Date().toLocaleString(this.lang === "ru" ? "ru-RU" : "en-US")}`,
        );
        if (!created.ok) throw new Error(created.error);
        session = created.value.id;
        this.agentSessionId = session;
        try {
          localStorage.setItem(AGENT_SESSION_KEY, session);
        } catch {
          // The session still works for this run.
        }
      } else {
        this.agentSessionId = session;
      }
      const tab = this.activeTab();
      const description = tab?.description ?? "";
      const context =
        tab === undefined
          ? ""
          : [
              `${this.text("Страница", "Page")}: ${tab.title || ""}`,
              `URL: ${tab.url || ""}`,
              description === "" ? "" : `${this.text("Описание", "Description")}: ${description}`,
              "",
            ]
              .filter((line, index) => line !== "" || index === 3)
              .join("\n");
      let result = await this.options.agent.chat(session, `${context}${question}`);
      if (!result.ok && result.status === 404) {
        this.agentSessionId = "";
        try {
          localStorage.removeItem(AGENT_SESSION_KEY);
        } catch {
          // Ignore a blocked store.
        }
        const created = await this.options.agent.createSession(
          `${this.text("Браузер", "Browser")} — ${new Date().toLocaleString(this.lang === "ru" ? "ru-RU" : "en-US")}`,
        );
        if (!created.ok) throw new Error(created.error);
        session = created.value.id;
        this.agentSessionId = session;
        try {
          localStorage.setItem(AGENT_SESSION_KEY, session);
        } catch {
          // Ignore a blocked store.
        }
        result = await this.options.agent.chat(session, `${context}${question}`);
      }
      if (!result.ok) throw new Error(result.error);
      this.agentMessages.push({ role: "assistant", text: result.value });
    } catch (error) {
      this.agentMessages.push({
        role: "assistant",
        text: `${this.text("Не удалось получить ответ", "Could not get an answer")}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    } finally {
      this.agentBusy = false;
      if (this.panel === "agent") this.renderSidebar();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  private openExternalLink(url: string): void {
    const scheme = browserScheme(url);
    if (scheme !== "http" && scheme !== "https") {
      this.options.notify(this.text("Ссылка не поддерживается", "Unsupported link"));
      return;
    }
    this.openTab(url);
  }

  private applyPageFullscreen(): void {
    const fullscreen = this.view()?.pageFullscreen === true && !this.newtabActive;
    this.root.classList.toggle("page-fullscreen", fullscreen);
  }

  private safely(action: () => void): void {
    try {
      action();
    } catch (error) {
      console.warn("infinity-browser: action failed", error);
    }
  }
}
