import { h, icon, replace } from "./dom";
import { releaseFor } from "./listener-registry";
import { resultOr, type BrowserProfileLike, type BrowserWindowLike, type DirEntry, type DomicileLike, type DownloadLike, type SettingsStore } from "./core";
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

type Panel = "tabs" | "bookmarks" | "history" | "downloads" | "passwords" | "extensions" | "agent" | "site";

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
};

const HOST_KEY = "shell:browser";
const BOOKMARKS_KEY = "infinityos.browser.bookmarks";
const HISTORY_KEY = "infinityos.browser.history";
const AGENT_SESSION_KEY = "infinityos.browser.agentSession";
const LAYOUT_KEY = "infinityos.browser.layout";
const SIDEBAR_MODE_KEY = "infinityos.browser.sidebarMode";
const MAX_HISTORY = 80;
const MAX_CLOSED_TABS = 10;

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
  private sidebarHideTimer: number | undefined;
  private hostOpen = false;
  private opening = false;
  private browserUnsubscribe: (() => void) | null = null;
  private profilesUnsubscribe: (() => void) | null = null;
  private downloadsUnsubscribe: (() => void) | null = null;
  private extensionCleanups: (() => void)[] = [];
  private extensionProfile = "";
  private panel: Panel = "tabs";
  private pendingBefore: Set<string> | null = null;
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
    if (this.hostOpen) {
      this.wm.focus(HOST_KEY);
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
            const target = /^(https?|chrome-extension):/i.test(request.popup)
              ? request.popup
              : `chrome-extension://${request.id}/${request.popup.replace(/^\/+/, "")}`;
            this.options.domicile.browser.open(target, { profile: request.profile });
          }) as never),
        );
      }
    }
    this.syncTabs();
    this.opening = false;
    if (this.tabs.size > 0) {
      const first = this.tabs.keys().next().value;
      if (first !== undefined && this.activeId === "") this.activate(first);
    } else {
      this.showNewtab();
    }
    this.renderAll();
    void this.loadVault(true);
    if (this.activeId !== "") this.focusView();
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
    this.root.append(this.contextMenu, this.overlayHost);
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
    const before = this.pendingBefore;
    const previousCount = this.tabs.size;
    let newest = "";
    let removed = false;
    for (const source of windows) {
      const id = asText(source.id);
      if (id === "") continue;
      // App windows belong to the desktop, not to the browser's tab strip.
      if ((source as Tab).isApp === true) continue;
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
      if (before !== null && !before.has(id)) newest = id;
    }
    for (const [id, view] of [...this.views]) {
      if (seen.has(id)) continue;
      const tab = this.tabs.get(id);
      if (tab !== undefined) this.rememberClosed(tab);
      view.remove();
      releaseFor(view);
      this.views.delete(id);
      this.tabs.delete(id);
      removed = true;
      if (this.activeId === id) this.activeId = "";
    }
    if (before !== null && newest !== "") {
      this.pendingBefore = null;
      this.activate(newest);
    } else if (!this.opening && this.newtabActive && this.tabs.size > previousCount) {
      const last = [...this.tabs.keys()].pop();
      if (last !== undefined) this.activate(last);
    }
    if (this.activeId !== "" && !seen.has(this.activeId)) this.activeId = "";
    if (this.activeId === "" && this.tabs.size > 0 && !this.newtabActive) {
      const last = [...this.tabs.keys()].pop();
      if (last !== undefined) this.activate(last);
    }
    if (this.tabs.size === 0 && this.hostOpen && !this.newtabActive) {
      this.showNewtab();
    } else if (removed && this.activeId === "") {
      this.showNewtab();
    }
    this.renderTabs();
    this.renderToolbar();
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
    view.addEventListener("domicile-zoom-change", () => {
      if (id === this.activeId) this.renderToolbar();
    });
    view.addEventListener("domicile-find-change", () => {
      if (id === this.activeId) this.renderFindCount();
    });
    view.addEventListener("domicile-page-fullscreen-change", () => {
      if (id === this.activeId) this.applyPageFullscreen();
    });
    view.addEventListener("domicile-site-permissions-change", () => {
      if (id === this.activeId && this.panel === "site") this.renderSidebar();
    });
    view.addEventListener("domicile-site-privacy-change", () => {
      if (id !== this.activeId) return;
      this.updateShield();
      if (this.shieldPopover !== null) this.renderShield();
    });
    view.addEventListener("domicile-guest-focus", () => {
      this.wm.focus(HOST_KEY);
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
    this.activeId = id;
    this.newtabActive = false;
    this.pendingAddress = "";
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
    this.activeId = "";
    this.newtabActive = true;
    this.pendingAddress = "";
    for (const view of this.views.values()) view.style.display = "none";
    this.newtab.hidden = false;
    this.address.value = "";
    this.renderAll();
    this.applyPageFullscreen();
    this.renderFailure();
    this.newtab.querySelector<HTMLInputElement>(".browser-newtab-search")?.focus();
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
    if (scheme !== "" && scheme !== "http" && scheme !== "https" && scheme !== "about" && scheme !== "file") {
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
    const tools = h(
      "div",
      { class: "browser-sidebar-tools" },
      this.toolButton("tabs", "layers", this.text("Вкладки", "Tabs")),
      this.toolButton("bookmarks", "star", this.text("Закладки", "Bookmarks")),
      this.toolButton("history", "clock", this.text("История", "History")),
      this.toolButton("downloads", "download", this.text("Загрузки", "Downloads")),
      this.toolButton("passwords", "lock", this.text("Пароли", "Passwords")),
      this.toolButton("extensions", "grid", this.text("Расширения", "Extensions")),
      this.toolAction("globe", this.text("Перевести страницу", "Translate page"), () => this.translatePage()),
      this.toolButton("agent", "spark", "Infinity AI"),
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

  private toolButton(panel: Panel, iconName: string, label: string): HTMLElement {
    return h(
      "button",
      {
        class: `browser-tool-link ${this.panel === panel ? "active" : ""}`.trim(),
        attrs: { type: "button", title: label },
        on: {
          click: () => {
            this.panel = panel;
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

  private downloadsPanel(): HTMLElement {
    const root = h("div", { class: "browser-panel-body" });
    const downloads = this.options.domicile.downloads;
    const list = downloads?.list ?? [];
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
              ? this.downloadAction("folder", "Открыть файл", "Open file", () => {
                  void this.options.run(["xdg-open", download.path]);
                })
              : null,
            state === 2
              ? this.downloadAction("refresh", "Открыть страницу", "Open page", () => this.openTab(download.page))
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

    if (actions.length > 0) {
      const strip = h("div", { class: "browser-extension-actions" });
      for (const action of actions) {
        const button = h(
          "button",
          {
            class: "browser-extension-action",
            attrs: { type: "button", title: action.title || action.name },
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
          extension.optionsUrl === undefined
            ? null
            : h("button", {
                class: "browser-extension-icon-button",
                attrs: { type: "button", title: this.text("Настройки", "Options") },
                html: icon("settings", 14),
                on: {
                  click: () => {
                    if (extension.optionsUrl === undefined) return;
                    this.options.domicile.browser.open(extension.optionsUrl, {
                      profile: profile.id,
                    });
                    this.closeProfileMenu();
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
    for (const permission of PERMISSIONS) {
      const setting = values[permission] ?? "ask";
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
        on: {
          click: () => {
            for (const permission of PERMISSIONS) {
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
    let current = "ask";
    try {
      current = view.sitePermissions?.()[permission] ?? "ask";
    } catch {
      current = "ask";
    }
    const next = current === "ask" ? "allow" : current === "allow" ? "block" : "ask";
    try {
      view.setSitePermission?.(permission, next);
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
          text: this.text("Выключить для сайта", "Turn off for this site"),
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
    if (this.newtabActive || failure === "") {
      this.failure.hidden = true;
      replace(this.failure);
      return;
    }
    const url = view?.pageFailureUrl || this.pendingAddress || this.activeTab()?.url || "";
    const error = view?.pageFailureError ?? "";
    const status = view?.pageFailureHttpStatus ?? 0;
    const reason =
      failure === "network"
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
    const detail = [url, error, status > 0 ? `HTTP ${status}` : ""].filter(Boolean).join("  ·  ");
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
            text: this.text("Без защиты", "Without protection"),
            on: {
              click: () => {
                view?.setBlockAdsAndTrackers?.("off", "site");
                this.safely(() => view?.reload?.());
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
          label: this.text("Перевести выделенное", "Translate selection"),
          icon: "globe",
          action: () => void this.translateSelection(event.selectionText),
        },
        { separator: true },
      );
    }
    items.push(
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
        action: () => this.safely(() => this.view()?.inspect?.()),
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

  private onPermission(event: PermissionRequestEvent, _viewId: string): void {
    event.preventDefault();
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
        if (allow) event.allow();
        else event.deny();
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
    this.findCount.textContent = this.findOpen && count > 0 ? `${(view?.findActiveMatch ?? 0) + 1}/${count}` : "";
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

  private async translatePage(): Promise<void> {
    const view = this.view();
    const url = view?.url ?? "";
    if (url === "") {
      this.options.notify(this.text("Сначала откройте страницу", "Open a page first"));
      return;
    }
    const target = this.lang === "ru" ? "ru" : "en";
    const confirmed = await this.options.confirm({
      title: this.text("Перевести страницу?", "Translate the page?"),
      message: this.text(
        "Встроенный движок пока не умеет переводить DOM страницы. Открыть внешний перевод Google? URL страницы будет отправлен в Google.",
        "The engine cannot translate the page DOM yet. Open Google Translate externally? The page URL will be sent to Google.",
      ),
      confirmText: this.text("Открыть перевод", "Open translation"),
      cancelText: this.text("Отмена", "Cancel"),
    });
    if (!confirmed) return;
    const external = new URL("https://translate.google.com/translate");
    external.searchParams.set("sl", "auto");
    external.searchParams.set("tl", target);
    external.searchParams.set("u", url);
    this.openTab(external.toString());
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
    try {
      const encoded = btoa(unescape(encodeURIComponent(value)));
      await this.options.run(["sh", "-c", `printf %s '${encoded}' | base64 -d | wl-copy`]);
      return true;
    } catch (error) {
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
