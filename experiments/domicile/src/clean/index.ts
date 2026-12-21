/**
 * InfinityOS Clean Shell v2.
 *
 * A deliberately small, self-contained shell written from scratch for
 * isolating native cursor behaviour.  It does not import the v1 shell, the
 * design packs, the inspector, the extension system, Companion, or any of the
 * backend API clients.  The only runtime dependencies are the Domicile SDK's
 * desktop-entry helpers for listing installed applications.
 *
 * Cursor policy: this file never assigns `documentElement.style.cursor`, never
 * uses custom cursor images and never hides the native cursor.  Interactive
 * surfaces only use ordinary CSS cursor keywords so Domicile can drive the
 * native XCursor theme.
 */

import "./clean.css";

import type { Domicile } from "@domicile-desktop/sdk/shell";
import { appIcons } from "@domicile-desktop/system-apps/app-icons";
import { dataDirs } from "@domicile-desktop/system-apps/data-dirs";
import type { DesktopEntry } from "@domicile-desktop/system-apps/desktop-entry";
import { installedApps } from "@domicile-desktop/system-apps/installed";

type ClientWindow = NonNullable<Domicile["windows"]["list"]>[number];
type BrowserWindow = NonNullable<Domicile["browser"]["windows"]>[number];
type Display = NonNullable<Domicile["displays"]["list"]>[number];
type ThemeName = "light" | "dark";

const TITLEBAR_HEIGHT = 42;
const MENU_HEIGHT = 30;
const DOCK_CLEARANCE = 96;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 220;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const resultOr = <T>(result: unknown, fallback: T): T => {
  try {
    if (isRecord(result)) {
      const unwrapOr = result.unwrapOr;
      if (typeof unwrapOr === "function") {
        const value = (unwrapOr as (fallback: T) => T).call(result, fallback);
        return value ?? fallback;
      }
      const isOk = result.isOk;
      const unwrap = result.unwrap;
      if (
        typeof isOk === "function" &&
        (isOk as () => boolean).call(result) === true &&
        typeof unwrap === "function"
      ) {
        return ((unwrap as () => T).call(result) ?? fallback) as T;
      }
    }
  } catch {
    return fallback;
  }
  return fallback;
};

type DomProps = {
  class?: string;
  text?: string;
  html?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  dataset?: Record<string, string>;
  style?: string;
  on?: Partial<{
    [K in keyof HTMLElementEventMap]: (event: HTMLElementEventMap[K]) => void;
  }>;
};

type DomChild = Node | string | number | null | undefined | false;

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: DomProps = {},
  ...children: DomChild[]
): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  if (props.class !== undefined) element.className = props.class;
  if (props.text !== undefined) element.textContent = props.text;
  if (props.html !== undefined) element.innerHTML = props.html;
  if (props.style !== undefined) element.style.cssText = props.style;
  for (const [key, value] of Object.entries(props.attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    element.setAttribute(key, value === true ? "" : String(value));
  }
  for (const [key, value] of Object.entries(props.dataset ?? {})) {
    element.dataset[key] = value;
  }
  for (const [key, listener] of Object.entries(props.on ?? {})) {
    element.addEventListener(key, listener as EventListener);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
};

const SVG = {
  logo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M6.5 8.5c-2 0-3.5 1.6-3.5 3.5s1.5 3.5 3.5 3.5c1.3 0 2.3-.7 3.2-1.7l1.8-1.8 1.8 1.8c.9 1 1.9 1.7 3.2 1.7 2 0 3.5-1.6 3.5-3.5S18.5 8.5 16.5 8.5c-1.3 0-2.3.7-3.2 1.7L12 11.4l-1.3-1.2c-.9-1-1.9-1.7-3.2-1.7Z"/></svg>',
  search:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  wifi:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.5a3 3 0 0 1 4 0"/><circle cx="12" cy="19.5" r="0.9" fill="currentColor" stroke="none"/></svg>',
  battery:
    '<svg viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="7" width="19" height="10" rx="2.5"/><rect x="5.5" y="9.5" width="13" height="5" rx="1" fill="currentColor" stroke="none"/><path d="M24.5 10.5v3" stroke-linecap="round"/></svg>',
  control:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M5 17h14"/><circle cx="10" cy="7" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="17" r="2" fill="currentColor" stroke="none"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4 10-9"/></svg>',
  cursor:
    '<svg viewBox="0 0 48 48" fill="none"><path d="M14 9.5v27l6.2-5.8 4.3 9.6 4.7-2.1-4.3-9.5h8.6L14 9.5Z" fill="#fff" stroke="#16325c" stroke-width="2.2" stroke-linejoin="round"/></svg>',
  notes:
    '<svg viewBox="0 0 48 48" fill="none"><rect x="10" y="7" width="28" height="34" rx="4" fill="#fff9db" stroke="#d6b64a" stroke-width="2"/><path d="M16 17h16M16 23h16M16 29h10" stroke="#c89a2a" stroke-width="2.4" stroke-linecap="round"/></svg>',
  trash:
    '<svg viewBox="0 0 48 48" fill="none"><path d="M15 16h18l-1.7 21.5a3 3 0 0 1-3 2.7h-8.6a3 3 0 0 1-3-2.7L15 16Z" fill="rgba(225,235,248,.82)" stroke="#607089" stroke-width="2"/><path d="M12 13.5h24M20 10h8M21 21v12M27 21v12" stroke="#607089" stroke-width="2.4" stroke-linecap="round"/></svg>',
  launcher:
    '<svg viewBox="0 0 48 48" fill="none"><rect x="9" y="9" width="12" height="12" rx="3.4" fill="#fff" fill-opacity=".92"/><rect x="27" y="9" width="12" height="12" rx="3.4" fill="#fff" fill-opacity=".72"/><rect x="9" y="27" width="12" height="12" rx="3.4" fill="#fff" fill-opacity=".72"/><rect x="27" y="27" width="12" height="12" rx="3.4" fill="#fff" fill-opacity=".5"/></svg>',
  disk:
    '<svg viewBox="0 0 48 48" fill="none"><rect x="7" y="13" width="34" height="22" rx="6" fill="rgba(236,243,252,.85)" stroke="#53657d" stroke-width="2"/><circle cx="16" cy="24" r="4" fill="#8d9bb0"/><path d="M25 21h10M25 27h7" stroke="#53657d" stroke-width="2.2" stroke-linecap="round"/></svg>',
  about:
    '<svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="16" fill="rgba(236,243,252,.84)" stroke="#53657d" stroke-width="2"/><path d="M18 20c-2.7 0-4.5 1.8-4.5 4s1.8 4 4.5 4c2 0 3.5-1.1 6-4 2.5 2.9 4 4 6 4 2.7 0 4.5-1.8 4.5-4s-1.8-4-4.5-4c-2 0-3.5 1.1-6 4-2.5-2.9-4-4-6-4Z" stroke="#3f6ea8" stroke-width="2.1" stroke-linecap="round"/></svg>',
  app: '<svg viewBox="0 0 48 48" fill="none"><rect x="10" y="10" width="28" height="28" rx="8" fill="rgba(255,255,255,.72)" stroke="rgba(60,75,100,.28)" stroke-width="2"/><circle cx="19" cy="20" r="2.4" fill="#70829b"/><circle cx="29" cy="20" r="2.4" fill="#70829b"/><path d="M18 29c1.8 2 3.8 3 6 3s4.2-1 6-3" stroke="#70829b" stroke-width="2.2" stroke-linecap="round"/></svg>',
} as const;

type BuiltinIcon = "cursor" | "notes" | "trash" | "launcher" | "disk" | "about" | "app";

const ICON_TINTS: Record<BuiltinIcon, string> = {
  cursor: "linear-gradient(145deg, #5db2ff 0%, #2563eb 55%, #1b3f9e 100%)",
  notes: "linear-gradient(145deg, #ffe98a 0%, #f3c744 55%, #d39b1f 100%)",
  trash: "linear-gradient(145deg, #dbe6f4 0%, #a9b9cd 55%, #7f91a8 100%)",
  launcher: "linear-gradient(145deg, #8fc5ff 0%, #4a7de0 55%, #3555b6 100%)",
  disk: "linear-gradient(145deg, #e2e9f3 0%, #b6c3d6 55%, #8c9cb3 100%)",
  about: "linear-gradient(145deg, #9bd3ff 0%, #5f93f0 55%, #365bb5 100%)",
  app: "linear-gradient(145deg, #c9d6e8 0%, #9aaec9 55%, #7388a5 100%)",
};

const iconSvg = (name: BuiltinIcon): string =>
  (SVG as Record<string, string>)[name] ?? SVG.app;

type BuiltinId = "cursor" | "notes" | "trash" | "launcher";

type BuiltinApp = {
  kind: "builtin";
  id: BuiltinId;
  name: string;
  comment: string;
  icon: BuiltinIcon;
  keywords: string;
};

const BUILTIN_APPS: readonly BuiltinApp[] = [
  {
    kind: "builtin",
    id: "cursor",
    name: "Cursor Lab",
    comment: "Test every native cursor shape",
    icon: "cursor",
    keywords: "cursor pointer hover test lab",
  },
  {
    kind: "builtin",
    id: "notes",
    name: "Notes",
    comment: "Plain text notes and selection test",
    icon: "notes",
    keywords: "notes text editor write",
  },
  {
    kind: "builtin",
    id: "launcher",
    name: "Launcher",
    comment: "Search applications",
    icon: "launcher",
    keywords: "launcher spotlight search applications",
  },
  {
    kind: "builtin",
    id: "trash",
    name: "Trash",
    comment: "Empty",
    icon: "trash",
    keywords: "trash bin delete",
  },
];

type CatalogApp = {
  kind: "catalog";
  id: string;
  key: string;
  name: string;
  comment: string;
  keywords: string;
  command: readonly string[];
  icon: string | undefined;
  iconUrl?: string;
  windowClass?: string;
};

type ShellApp = BuiltinApp | CatalogApp;

type WinKind = "app" | "popup" | "browser" | "shell";

type Rect = { x: number; y: number; width: number; height: number };

type CleanWindow = {
  key: string;
  kind: WinKind;
  appId?: string;
  browserId?: string;
  shellId?: string;
  title: string;
  desktopId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  restore?: Rect;
  popupX: number;
  popupY: number;
  minWidth: number;
  minHeight: number;
  maxWidth?: number;
  maxHeight?: number;
  minimized: boolean;
  maximized: boolean;
  dialog: boolean;
  urgent: boolean;
  el: HTMLElement;
  surface: HTMLElement;
  titleText: HTMLElement;
  z: number;
  lastBounds: string;
  reportZero: boolean;
  pendingClose: boolean;
  onClose?: () => void;
};

type MenuItem = {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  action?: () => void;
};

type MenuEntry = MenuItem | { separator: true };

type MenuDef = {
  id: string;
  label: () => string;
  logo?: boolean;
  items: () => MenuEntry[];
};

type GridTile = { cls: string; name: string; hint: string };

const CURSOR_TILES: readonly GridTile[] = [
  { cls: "cursor-default", name: "Default", hint: "Arrow" },
  { cls: "cursor-pointer", name: "Pointer", hint: "Links & buttons" },
  { cls: "cursor-text", name: "Text", hint: "Editable text" },
  { cls: "cursor-vertical-text", name: "Vertical text", hint: "Columns" },
  { cls: "cursor-crosshair", name: "Crosshair", hint: "Precision" },
  { cls: "cursor-move", name: "Move", hint: "Dragging" },
  { cls: "cursor-grab", name: "Grab", hint: "Open hand" },
  { cls: "cursor-grabbing", name: "Grabbing", hint: "Closed hand" },
  { cls: "cursor-not-allowed", name: "Not allowed", hint: "Blocked" },
  { cls: "cursor-help", name: "Help", hint: "Question mark" },
  { cls: "cursor-wait", name: "Wait", hint: "Busy" },
  { cls: "cursor-progress", name: "Progress", hint: "Working" },
  { cls: "cursor-zoom-in", name: "Zoom in", hint: "Magnify" },
  { cls: "cursor-zoom-out", name: "Zoom out", hint: "Shrink" },
  { cls: "cursor-ew-resize", name: "EW resize", hint: "Horizontal" },
  { cls: "cursor-ns-resize", name: "NS resize", hint: "Vertical" },
  { cls: "cursor-nwse-resize", name: "NWSE resize", hint: "Diagonal" },
  { cls: "cursor-nesw-resize", name: "NESW resize", hint: "Diagonal" },
  { cls: "cursor-cell", name: "Cell", hint: "Spreadsheet" },
  { cls: "cursor-copy", name: "Copy", hint: "Duplicate" },
  { cls: "cursor-alias", name: "Alias", hint: "Shortcut" },
  { cls: "cursor-context-menu", name: "Context menu", hint: "Right click" },
];

const SHORTCUT = "⌘";

export class CleanShell {
  private readonly root: HTMLElement;
  private readonly domicile: Domicile;
  private readonly desktop: HTMLElement;
  private readonly windowsLayer: HTMLElement;
  private readonly panelLeft: HTMLElement;
  private readonly panelRight: HTMLElement;
  private readonly dock: HTMLElement;
  private readonly desktopIcons: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly windows = new Map<string, CleanWindow>();
  private readonly cleanups: Array<() => void> = [];
  private readonly notices: HTMLElement[] = [];
  private zCounter = 10;
  private cascade = 0;
  private focusedKey: string | undefined;
  private activeMenu: string | null = null;
  private theme: ThemeName = "light";
  private appLabel: HTMLElement | null = null;
  private clockText: HTMLElement | null = null;
  private clockTimer: ReturnType<typeof globalThis.setInterval> | undefined;
  private catalog: CatalogApp[] = [];
  private catalogLoading = false;
  private catalogLoaded = false;
  private launcherEl: HTMLElement | null = null;
  private launcherInput: HTMLInputElement | null = null;
  private launcherResults: HTMLElement | null = null;
  private launcherSelection = 0;
  private launcherItems: ShellApp[] = [];
  private launcherOpen = false;
  private lastPointerTarget: Element | undefined;
  private readonly onDocumentPointerDown: (event: Event) => void;
  private readonly onDocumentPointerMoveCapture: (event: Event) => void;
  private readonly onFocusRelease: (event: Event) => void;
  private readonly onFocusRequest: (event: Event) => void;
  private readonly onKeyDown: (event: Event) => void;
  private readonly onWindowResize: () => void;
  private destroyed = false;

  constructor(root: HTMLElement, domicile: Domicile) {
    this.root = root;
    this.domicile = domicile;
    this.theme = this.readTheme();

    this.desktop = el("div", {
      class: "clean-desktop",
      attrs: {
        "data-clean-shell": "v2",
        "data-shell-design": "macos",
        "data-theme": this.theme,
      },
    });
    const wallpaper = el("div", { class: "clean-wallpaper", attrs: { "aria-hidden": "true" } });
    const grain = el("div", { class: "clean-wallpaper-grain", attrs: { "aria-hidden": "true" } });
    this.desktopIcons = el("div", {
      class: "clean-desktop-icons",
      attrs: { "aria-label": "Desktop shortcuts" },
    });
    this.windowsLayer = el("div", { class: "clean-windows" });
    const panel = el("header", {
      class: "clean-panel",
      attrs: { "aria-label": "Menu bar" },
    });
    this.panelLeft = el("div", { class: "clean-panel-left" });
    this.panelRight = el("div", { class: "clean-panel-right" });
    panel.append(this.panelLeft, this.panelRight);
    const dockWrap = el("div", { class: "clean-dock-wrap" });
    this.dock = el("div", {
      class: "clean-dock",
      attrs: { role: "toolbar", "aria-label": "Dock" },
    });
    dockWrap.append(this.dock);
    this.overlay = el("div", { class: "clean-overlay-root" });
    this.desktop.append(
      wallpaper,
      grain,
      this.desktopIcons,
      this.windowsLayer,
      panel,
      dockWrap,
      this.overlay,
    );
    this.root.replaceChildren(this.desktop);

    this.onDocumentPointerDown = (event: Event): void => {
      this.lastPointerTarget =
        event.target instanceof Element ? event.target : undefined;
      this.handleDocumentPointerDown(event);
    };
    this.onDocumentPointerMoveCapture = (event: Event): void => {
      this.lastPointerTarget =
        event.target instanceof Element ? event.target : undefined;
    };
    this.onFocusRelease = (event: Event): void => {
      const detail = (event as CustomEvent<{ appId?: string }>).detail;
      const target = this.lastPointerTarget;
      if (detail?.appId === undefined || !(target instanceof Element)) return;
      const owner = target.closest<HTMLElement>(".clean-window[data-app-id]");
      if (owner?.dataset.appId !== detail.appId) return;
      if (target.closest("app[app-id], webview") === null) event.preventDefault();
    };
    this.onFocusRequest = (event: Event): void => {
      const detail = (event as CustomEvent<{ appId?: string }>).detail;
      if (detail?.appId === undefined) return;
      const win = this.windows.get(`app:${detail.appId}`);
      if (win !== undefined) this.focusWindow(win, false, false);
    };
    this.onKeyDown = (event: Event): void => this.handleKeyDown(event as KeyboardEvent);
    this.onWindowResize = (): void => {
      this.reconcileDisplays();
      this.applyLayout();
      this.renderDesktopIcons();
    };

    document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
    document.addEventListener("pointermove", this.onDocumentPointerMoveCapture, true);
    document.addEventListener("domicile-focus-release-requested", this.onFocusRelease);
    document.addEventListener("domicile-focus-requested", this.onFocusRequest);
    document.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("resize", this.onWindowResize);

    this.buildPanel();
    this.buildPanelRight();
    this.renderDesktopIcons();
    this.renderDock();
    this.installSubscriptions();
    this.reconcile();
    this.updatePanelChrome();
    this.updateClock();
    this.clockTimer = globalThis.setInterval(() => this.updateClock(), 1000);
    void this.loadCatalog();

    // The clean test image opens the cursor tester immediately so the first
    // interaction is useful and any startup error is visible at once.
    this.openCursorLab(true);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.clockTimer !== undefined) globalThis.clearInterval(this.clockTimer);
    this.clockTimer = undefined;
    for (const off of this.cleanups.splice(0)) {
      try {
        off();
      } catch {
        // Ignore listener teardown failures.
      }
    }
    document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
    document.removeEventListener("pointermove", this.onDocumentPointerMoveCapture, true);
    document.removeEventListener("domicile-focus-release-requested", this.onFocusRelease);
    document.removeEventListener("domicile-focus-requested", this.onFocusRequest);
    document.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("resize", this.onWindowResize);
    for (const notice of this.notices.splice(0)) notice.remove();
    this.root.replaceChildren();
  }

  /* ---------------------------------------------------------------- */
  /* Domicile subscriptions                                            */
  /* ---------------------------------------------------------------- */

  private listen(subscribe: () => () => void): void {
    try {
      const off = subscribe();
      if (typeof off === "function") this.cleanups.push(off);
    } catch {
      // An older engine may not expose every namespace.
    }
  }

  private installSubscriptions(): void {
    this.listen(() =>
      this.domicile.windows.on("change", () => this.reconcile()),
    );
    this.listen(() =>
      this.domicile.windows.on("focuschange", () => this.syncFocusFromCompositor()),
    );
    this.listen(() =>
      this.domicile.windows.on("focusrequest", (appId: string) => {
        const win = this.windows.get(`app:${appId}`);
        if (win !== undefined) this.focusWindow(win, false, false);
      }),
    );
    try {
      if (this.domicile.browser?.on !== undefined) {
        this.listen(() => this.domicile.browser.on("change", () => this.reconcile()));
      }
    } catch {
      // Browser support is optional.
    }
    this.listen(() =>
      this.domicile.displays.on("change", () => {
        this.reconcileDisplays();
        this.applyLayout();
      }),
    );
    try {
      if (this.domicile.theme?.on !== undefined) {
        this.listen(() =>
          this.domicile.theme.on("change", () => {
            const next = this.readTheme();
            if (next !== this.theme) this.applyTheme(next);
          }),
        );
      }
    } catch {
      // Theme events are optional in test hosts.
    }
  }

  private readTheme(): ThemeName {
    try {
      const current = this.domicile.theme?.current;
      return current === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  }

  private applyTheme(theme: ThemeName): void {
    this.theme = theme;
    this.desktop.dataset.theme = theme;
  }

  /* ---------------------------------------------------------------- */
  /* Geometry                                                          */
  /* ---------------------------------------------------------------- */

  private primaryDisplay(): Display | undefined {
    const list = this.domicile.displays?.list;
    if (list === undefined || list.length === 0) return undefined;
    return list.find((display) => display.x === 0 && display.y === 0) ?? list[0];
  }

  private screenArea(): Rect {
    const display = this.primaryDisplay();
    if (display !== undefined) {
      return {
        x: display.x,
        y: display.y,
        width: Math.max(320, display.width),
        height: Math.max(240, display.height),
      };
    }
    return {
      x: 0,
      y: 0,
      width: Math.max(320, globalThis.innerWidth || 1280),
      height: Math.max(240, globalThis.innerHeight || 800),
    };
  }

  private workArea(): Rect {
    const area = this.screenArea();
    const top = area.y + MENU_HEIGHT + 8;
    const bottom = area.y + area.height - DOCK_CLEARANCE;
    return {
      x: area.x + 10,
      y: top,
      width: Math.max(300, area.width - 20),
      height: Math.max(200, bottom - top),
    };
  }

  private fitBox(box: Rect, minWidth = MIN_WIDTH, minHeight = MIN_HEIGHT): Rect {
    const area = this.workArea();
    const width = clamp(
      Math.round(box.width),
      Math.min(minWidth, area.width),
      area.width,
    );
    const height = clamp(
      Math.round(box.height),
      Math.min(minHeight, area.height),
      area.height,
    );
    const x = clamp(Math.round(box.x), area.x, area.x + area.width - width);
    const y = clamp(Math.round(box.y), area.y, area.y + area.height - height);
    return { x, y, width, height };
  }

  private centeredBox(width: number, height: number, offset = 0): Rect {
    const area = this.workArea();
    return this.fitBox(
      {
        x: area.x + (area.width - width) / 2 + offset,
        y: area.y + (area.height - height) / 2 + offset,
        width,
        height,
      },
      Math.min(width, MIN_WIDTH),
      Math.min(height, MIN_HEIGHT),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Window model                                                      */
  /* ---------------------------------------------------------------- */

  private createWindowFrame(init: {
    key: string;
    kind: WinKind;
    appId?: string;
    browserId?: string;
    shellId?: string;
    title: string;
    desktopId: string;
    box: Rect;
    minWidth?: number;
    minHeight?: number;
    maxWidth?: number;
    maxHeight?: number;
    dialog?: boolean;
    urgent?: boolean;
    surface: HTMLElement;
    titlebar?: boolean;
    className?: string;
  }): CleanWindow {
    const titleText = el("span", { class: "clean-window-title", text: init.title });
    let titlebar: HTMLElement | undefined;
    const winEl = el("div", {
      class: `clean-window ${init.className ?? ""}`.trim(),
      dataset: { key: init.key, kind: init.kind },
      attrs: {
        role: "dialog",
        "aria-label": init.title,
      },
    });
    if (init.appId !== undefined) winEl.dataset.appId = init.appId;

    if (init.titlebar !== false) {
      titlebar = el(
        "div",
        { class: "clean-titlebar" },
        el(
          "div",
          { class: "clean-traffic" },
          el("button", {
            class: "clean-tl close",
            attrs: { type: "button", "aria-label": "Close", title: "Close" },
            html: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3.2 3.2l5.6 5.6M8.8 3.2 3.2 8.8"/></svg>',
          }),
          el("button", {
            class: "clean-tl min",
            attrs: { type: "button", "aria-label": "Minimize", title: "Minimize" },
            html: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2.8 6h6.4"/></svg>',
          }),
          el("button", {
            class: "clean-tl max",
            attrs: { type: "button", "aria-label": "Zoom", title: "Zoom" },
            html: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 6.9V3.2h3.7M8.8 5.1v3.7H5.1"/></svg>',
          }),
        ),
        titleText,
      );
      winEl.append(titlebar);
    }

    const body = el("div", { class: "clean-window-body" }, init.surface);
    winEl.append(body);

    if (init.kind !== "popup") {
      for (const side of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
        winEl.append(
          el("div", {
            class: `clean-resize clean-resize-${side}`,
            dataset: { cleanResize: side },
            attrs: { "aria-hidden": "true" },
          }),
        );
      }
    }

    const win: CleanWindow = {
      key: init.key,
      kind: init.kind,
      ...(init.appId === undefined ? {} : { appId: init.appId }),
      ...(init.browserId === undefined ? {} : { browserId: init.browserId }),
      ...(init.shellId === undefined ? {} : { shellId: init.shellId }),
      title: init.title,
      desktopId: init.desktopId,
      x: init.box.x,
      y: init.box.y,
      width: init.box.width,
      height: init.box.height,
      popupX: 0,
      popupY: 0,
      minWidth: Math.max(280, init.minWidth ?? MIN_WIDTH),
      minHeight: Math.max(200, init.minHeight ?? MIN_HEIGHT),
      ...(init.maxWidth === undefined ? {} : { maxWidth: init.maxWidth }),
      ...(init.maxHeight === undefined ? {} : { maxHeight: init.maxHeight }),
      minimized: false,
      maximized: false,
      dialog: init.dialog === true,
      urgent: init.urgent === true,
      el: winEl,
      surface: init.surface,
      titleText,
      z: ++this.zCounter,
      lastBounds: "",
      reportZero: false,
      pendingClose: false,
    };

    if (titlebar !== undefined) {
      const close = titlebar.querySelector<HTMLButtonElement>(".clean-tl.close");
      const min = titlebar.querySelector<HTMLButtonElement>(".clean-tl.min");
      const max = titlebar.querySelector<HTMLButtonElement>(".clean-tl.max");
      close?.addEventListener("click", (event) => {
        event.stopPropagation();
        this.closeWindow(win);
      });
      min?.addEventListener("click", (event) => {
        event.stopPropagation();
        this.minimizeWindow(win);
      });
      max?.addEventListener("click", (event) => {
        event.stopPropagation();
        this.toggleMaximize(win);
      });
      titlebar.addEventListener("pointerdown", (event) => {
        if ((event.target as Element | null)?.closest("button") !== null) return;
        this.startDrag(event, win);
      });
      titlebar.addEventListener("dblclick", (event) => {
        if ((event.target as Element | null)?.closest("button") !== null) return;
        this.toggleMaximize(win);
      });
      titlebar.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        this.focusWindow(win, false, false);
      });
    }

    winEl.addEventListener(
      "pointerdown",
      (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-clean-resize]") !== null) return;
        if (target?.closest("button") !== null) return;
        if (this.focusedKey === win.key) {
          if (win.kind === "app" || win.kind === "popup") {
            if (win.appId !== undefined) {
              try {
                this.domicile.windows.focus(win.appId);
              } catch {
                // The client may have closed.
              }
            }
          } else if (win.kind === "shell" || win.kind === "browser") {
            try {
              this.domicile.windows.focusShell();
            } catch {
              // No seat yet.
            }
          }
          return;
        }
        this.focusWindow(win, true, false);
      },
      { capture: true },
    );

    for (const handle of winEl.querySelectorAll<HTMLElement>("[data-clean-resize]")) {
      handle.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.focusWindow(win, false, false);
        this.startResize(event, win, handle.dataset.cleanResize ?? "se");
      });
    }

    return win;
  }

  private createAppWindow(source: ClientWindow): CleanWindow {
    const area = this.workArea();
    const sourceWidth = typeof source.width === "number" ? source.width : 0;
    const sourceHeight = typeof source.height === "number" ? source.height : 0;
    const width = clamp(
      sourceWidth > 120 ? Math.round(sourceWidth) : 920,
      MIN_WIDTH,
      area.width,
    );
    const height = clamp(
      sourceHeight > 120 ? Math.round(sourceHeight) : 620,
      MIN_HEIGHT,
      area.height,
    );
    const offset = (this.cascade++ % 8) * 26;
    const box = this.fitBox({
      x: area.x + (area.width - width) / 2 + offset,
      y: area.y + (area.height - height) / 2 + offset,
      width,
      height,
    });
    const surface = document.createElement("app");
    surface.className = "clean-surface clean-app-surface";
    surface.setAttribute("app-id", source.appId);
    if (source.title !== "") surface.setAttribute("aria-label", source.title);
    const win = this.createWindowFrame({
      key: `app:${source.appId}`,
      kind: "app",
      appId: source.appId,
      title: source.title || "Application",
      desktopId: source.desktopId ?? "",
      box,
      minWidth: Math.max(MIN_WIDTH, typeof source.minWidth === "number" ? source.minWidth : 0),
      minHeight: Math.max(MIN_HEIGHT, typeof source.minHeight === "number" ? source.minHeight : 0),
      ...(typeof source.maxWidth === "number" ? { maxWidth: source.maxWidth } : {}),
      ...(typeof source.maxHeight === "number" ? { maxHeight: source.maxHeight } : {}),
      dialog: source.dialog === true,
      urgent: source.urgent === true,
      surface,
    });
    win.el.classList.toggle("is-dialog", win.dialog);
    win.el.classList.toggle("urgent", win.urgent);
    return win;
  }

  private createPopupWindow(source: ClientWindow): CleanWindow {
    const width = Math.max(1, Math.round(typeof source.width === "number" ? source.width : 1));
    const height = Math.max(1, Math.round(typeof source.height === "number" ? source.height : 1));
    const surface = document.createElement("app");
    surface.className = "clean-surface clean-app-surface";
    surface.setAttribute("app-id", source.appId);
    const win = this.createWindowFrame({
      key: `popup:${source.appId}`,
      kind: "popup",
      appId: source.appId,
      title: source.title || "",
      desktopId: source.desktopId ?? "",
      box: { x: 0, y: 0, width, height },
      minWidth: 1,
      minHeight: 1,
      dialog: true,
      surface,
      titlebar: false,
      className: "clean-popup",
    });
    win.popupX = source.x ?? 0;
    win.popupY = source.y ?? 0;
    win.minWidth = 1;
    win.minHeight = 1;
    return win;
  }

  private createBrowserWindow(source: BrowserWindow): CleanWindow {
    const area = this.workArea();
    const width = clamp(Math.round(area.width * 0.7), 480, area.width);
    const height = clamp(Math.round(area.height * 0.72), 320, area.height);
    const offset = (this.cascade++ % 8) * 26;
    const box = this.centeredBox(width, height, offset);
    const surface = document.createElement("webview");
    surface.className = "clean-surface clean-webview-surface";
    surface.setAttribute("window", source.id);
    return this.createWindowFrame({
      key: `browser:${source.id}`,
      kind: "browser",
      browserId: source.id,
      title: source.title || source.url || "Browser",
      desktopId: "browser",
      box,
      minWidth: 420,
      minHeight: 280,
      surface,
    });
  }

  private removeWindow(win: CleanWindow, restoreFocus = true): void {
    win.el.remove();
    this.windows.delete(win.key);
    if (this.focusedKey === win.key) this.focusedKey = undefined;
    try {
      win.onClose?.();
    } catch {
      // User callbacks must not break teardown.
    }
    if (restoreFocus) this.restoreFocus();
    this.renderDock();
  }

  private reconcile(): void {
    if (this.destroyed) return;
    const list = this.domicile.windows?.list ?? [];
    const topLevels = list.filter((window) => window.parent === undefined);
    const popups = list.filter((window) => window.parent !== undefined);
    const seen = new Set<string>();

    for (const source of topLevels) {
      const key = `app:${source.appId}`;
      seen.add(key);
      const known = this.windows.get(key);
      if (known === undefined) {
        const win = this.createAppWindow(source);
        this.windows.set(key, win);
        this.windowsLayer.append(win.el);
        if (this.focusedKey === undefined) this.focusedKey = key;
      } else {
        known.title = source.title || known.title;
        known.desktopId = source.desktopId ?? known.desktopId;
        known.urgent = source.urgent === true;
        known.dialog = source.dialog === true;
        known.pendingClose = false;
        known.el.classList.toggle("urgent", known.urgent);
        known.el.classList.toggle("is-dialog", known.dialog);
        known.titleText.textContent = known.title;
        if (typeof source.minWidth === "number") known.minWidth = Math.max(MIN_WIDTH, source.minWidth);
        if (typeof source.minHeight === "number") known.minHeight = Math.max(MIN_HEIGHT, source.minHeight);
        if (typeof source.maxWidth === "number") known.maxWidth = source.maxWidth;
        if (typeof source.maxHeight === "number") known.maxHeight = source.maxHeight;
        known.el.setAttribute("aria-label", known.title);
      }
    }

    for (const source of popups) {
      const key = `popup:${source.appId}`;
      seen.add(key);
      const known = this.windows.get(key);
      if (known === undefined) {
        const win = this.createPopupWindow(source);
        this.windows.set(key, win);
        this.windowsLayer.append(win.el);
      } else {
        known.popupX = source.x ?? known.popupX;
        known.popupY = source.y ?? known.popupY;
        known.width = Math.max(1, Math.round(typeof source.width === "number" ? source.width : 1));
        known.height = Math.max(1, Math.round(typeof source.height === "number" ? source.height : 1));
        known.title = source.title || known.title;
      }
    }

    const browsers = this.domicile.browser?.windows ?? [];
    for (const source of browsers) {
      const key = `browser:${source.id}`;
      seen.add(key);
      const known = this.windows.get(key);
      if (known === undefined) {
        const win = this.createBrowserWindow(source);
        this.windows.set(key, win);
        this.windowsLayer.append(win.el);
      } else {
        known.title = source.title || source.url || known.title;
        known.titleText.textContent = known.title;
      }
    }

    for (const [key, win] of [...this.windows]) {
      if (win.kind === "shell") continue;
      if (!seen.has(key)) this.removeWindow(win, false);
    }

    const focused = this.domicile.windows?.focused;
    if (focused !== undefined) {
      const key = `app:${focused}`;
      const win = this.windows.get(key);
      if (win !== undefined && !win.minimized) this.focusedKey = key;
    } else {
      const current = this.focusedKey === undefined ? undefined : this.windows.get(this.focusedKey);
      if (current !== undefined && current.kind !== "shell") this.focusedKey = undefined;
    }

    this.applyLayout();
    this.updateFocusClasses();
    this.updatePanelChrome();
    this.renderDock();
  }

  private syncFocusFromCompositor(): void {
    const focused = this.domicile.windows?.focused;
    if (focused !== undefined) {
      const key = `app:${focused}`;
      const win = this.windows.get(key);
      if (win !== undefined && !win.minimized) {
        this.focusedKey = key;
        win.z = ++this.zCounter;
      }
    } else {
      const current = this.focusedKey === undefined ? undefined : this.windows.get(this.focusedKey);
      if (current !== undefined && current.kind !== "shell") this.focusedKey = undefined;
    }
    this.applyLayout();
    this.updateFocusClasses();
    this.updatePanelChrome();
  }

  private reconcileDisplays(): void {
    const area = this.workArea();
    for (const win of this.windows.values()) {
      if (win.kind === "popup") continue;
      if (win.maximized) continue;
      const fitted = this.fitBox(win, win.minWidth, win.minHeight);
      win.x = fitted.x;
      win.y = fitted.y;
      win.width = fitted.width;
      win.height = fitted.height;
      if (win.restore !== undefined) {
        win.restore = this.fitBox(win.restore, win.minWidth, win.minHeight);
      }
      if (win.x + win.width > area.x + area.width) win.x = area.x + area.width - win.width;
      if (win.y + win.height > area.y + area.height) win.y = area.y + area.height - win.height;
    }
  }

  private applyLayout(): void {
    if (this.destroyed) return;
    const area = this.workArea();
    for (const win of this.windows.values()) {
      if (win.kind === "popup") {
        this.layoutPopup(win);
        continue;
      }
      if (win.minimized) {
        win.el.style.display = "none";
        this.reportBounds(win, true);
        continue;
      }
      win.el.style.display = "flex";
      if (win.maximized) {
        win.x = area.x;
        win.y = area.y;
        win.width = area.width;
        win.height = area.height;
      }
      win.el.style.left = `${Math.round(win.x)}px`;
      win.el.style.top = `${Math.round(win.y)}px`;
      win.el.style.width = `${Math.round(win.width)}px`;
      win.el.style.height = `${Math.round(win.height)}px`;
      win.el.style.zIndex = String(win.z);
      win.el.classList.toggle("is-minimized", win.minimized);
      win.el.classList.toggle("is-maximized", win.maximized);
      this.reportBounds(win, false);
    }
  }

  private layoutPopup(popup: CleanWindow): void {
    const parentKey =
      popup.appId === undefined ? undefined : `app:${this.popupParentId(popup)}`;
    const parent = parentKey === undefined ? undefined : this.windows.get(parentKey);
    if (
      parent !== undefined &&
      (parent.minimized || parent.el.style.display === "none")
    ) {
      popup.el.style.display = "none";
      this.reportBounds(popup, true);
      return;
    }
    const area = this.workArea();
    const parentContentTop =
      parent === undefined ? area.y : parent.y + TITLEBAR_HEIGHT;
    const parentX = parent === undefined ? area.x : parent.x;
    const width = Math.max(1, popup.width);
    const height = Math.max(1, popup.height);
    popup.x = clamp(parentX + popup.popupX, area.x, parentX + (parent?.width ?? area.width) - width);
    popup.y = clamp(
      parentContentTop + popup.popupY,
      area.y,
      area.y + area.height - height,
    );
    popup.el.style.display = "block";
    popup.el.style.left = `${Math.round(popup.x)}px`;
    popup.el.style.top = `${Math.round(popup.y)}px`;
    popup.el.style.width = `${Math.round(width)}px`;
    popup.el.style.height = `${Math.round(height)}px`;
    popup.el.style.zIndex = String(++this.zCounter);
    this.reportBounds(popup, false);
  }

  private popupParentId(popup: CleanWindow): string {
    const source = (this.domicile.windows?.list ?? []).find(
      (item) => item.appId === popup.appId,
    );
    return source?.parent ?? "";
  }

  private reportBounds(win: CleanWindow, zero: boolean): void {
    if (win.appId === undefined) return;
    try {
      if (zero) {
        if (win.reportZero) return;
        win.reportZero = true;
        win.lastBounds = "0";
        this.domicile.windows.setBounds(win.appId, { x: 0, y: 0, width: 0, height: 0 });
        return;
      }
      if (win.minimized || win.el.style.display === "none") return;
      const rect = win.surface.getBoundingClientRect();
      let box: Rect;
      if (rect.width > 0 || rect.height > 0) {
        box = {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      } else {
        const noTitlebar = win.kind === "popup";
        box = {
          x: Math.round(win.x),
          y: Math.round(win.y + (noTitlebar ? 0 : TITLEBAR_HEIGHT)),
          width: Math.round(win.width),
          height: Math.round(Math.max(0, win.height - (noTitlebar ? 0 : TITLEBAR_HEIGHT))),
        };
      }
      const key = `${box.x},${box.y},${box.width},${box.height}`;
      if (key === win.lastBounds) return;
      win.lastBounds = key;
      win.reportZero = false;
      this.domicile.windows.setBounds(win.appId, box);
    } catch {
      // The client may have closed between a change and this frame.
    }
  }

  /* ---------------------------------------------------------------- */
  /* Focus, drag, resize, close                                        */
  /* ---------------------------------------------------------------- */

  private focusWindow(win: CleanWindow, notifyClient: boolean, focusContent: boolean): void {
    if (win.minimized) {
      win.minimized = false;
      win.el.classList.remove("is-minimized");
      win.reportZero = false;
      this.applyLayout();
    }
    this.focusedKey = win.key;
    win.z = ++this.zCounter;
    if (notifyClient) {
      if (win.kind === "app" || win.kind === "popup") {
        if (win.appId !== undefined) {
          try {
            this.domicile.windows.focus(win.appId);
          } catch {
            // Client vanished.
          }
        }
      } else if (win.kind === "shell" || win.kind === "browser") {
        try {
          this.domicile.windows.focusShell();
        } catch {
          // No seat yet.
        }
      }
    }
    win.el.style.zIndex = String(win.z);
    this.updateFocusClasses();
    this.updatePanelChrome();
    this.renderDock();
    if (focusContent && win.kind === "shell") this.focusShellContent(win);
  }

  private focusShellContent(win: CleanWindow): void {
    const target = win.surface.querySelector<HTMLElement>(
      "[data-clean-autofocus], input:not([type=hidden]), textarea, button",
    );
    try {
      target?.focus({ preventScroll: true });
    } catch {
      target?.focus();
    }
  }

  private updateFocusClasses(): void {
    for (const win of this.windows.values()) {
      win.el.classList.toggle("focused", win.key === this.focusedKey);
    }
  }

  private topVisibleWindow(exceptKey?: string): CleanWindow | undefined {
    return [...this.windows.values()]
      .filter(
        (win) =>
          win.kind !== "popup" &&
          win.key !== exceptKey &&
          !win.minimized &&
          win.el.style.display !== "none",
      )
      .sort((a, b) => b.z - a.z)[0];
  }

  private restoreFocus(): void {
    if (this.focusedKey !== undefined && this.windows.has(this.focusedKey)) {
      this.updateFocusClasses();
      this.updatePanelChrome();
      return;
    }
    const top = this.topVisibleWindow();
    if (top !== undefined) {
      this.focusedKey = top.key;
      this.updateFocusClasses();
      this.updatePanelChrome();
      if (top.kind === "app" && top.appId !== undefined) {
        try {
          this.domicile.windows.focus(top.appId);
        } catch {
          // Ignore.
        }
      }
      return;
    }
    this.focusedKey = undefined;
    this.updateFocusClasses();
    this.updatePanelChrome();
    try {
      this.domicile.windows.focusShell();
    } catch {
      // No seat yet.
    }
  }

  private minimizeWindow(win: CleanWindow): void {
    if (win.kind === "popup") return;
    win.minimized = true;
    win.el.classList.add("is-minimized");
    win.el.style.display = "none";
    this.reportBounds(win, true);
    if (this.focusedKey === win.key) {
      this.focusedKey = undefined;
      this.restoreFocus();
    }
    this.renderDock();
  }

  private toggleMaximize(win: CleanWindow): void {
    if (win.kind === "popup" || (win.kind === "shell" && win.shellId === "trash")) return;
    if (win.maximized) {
      win.maximized = false;
      if (win.restore !== undefined) {
        const r = this.fitBox(win.restore, win.minWidth, win.minHeight);
        win.x = r.x;
        win.y = r.y;
        win.width = r.width;
        win.height = r.height;
      }
    } else {
      win.restore = { x: win.x, y: win.y, width: win.width, height: win.height };
      win.maximized = true;
    }
    this.applyLayout();
    this.focusWindow(win, false, false);
  }

  private closeWindow(win: CleanWindow): void {
    if (win.pendingClose) return;
    if (win.kind === "shell") {
      this.removeWindow(win);
      return;
    }
    win.pendingClose = true;
    if (win.kind === "browser") {
      try {
        const browser = this.domicile.browser as unknown as {
          close?: (id: string) => void;
        };
        browser.close?.(win.browserId ?? "");
      } catch {
        // Browser closed already.
      }
      return;
    }
    if (win.appId !== undefined) {
      try {
        this.domicile.windows.close(win.appId);
      } catch {
        win.pendingClose = false;
      }
    }
  }

  private startDrag(event: PointerEvent, win: CleanWindow): void {
    if (event.button !== 0) return;
    event.preventDefault();
    this.focusWindow(win, false, false);
    if (win.maximized) {
      const ratio = win.width > 0 ? clamp((event.clientX - win.x) / win.width, 0, 1) : 0.5;
      const restore = win.restore ?? this.centeredBox(900, 580);
      win.maximized = false;
      win.restore = undefined;
      const fitted = this.fitBox(restore, win.minWidth, win.minHeight);
      win.width = fitted.width;
      win.height = fitted.height;
      win.x = Math.round(event.clientX - fitted.width * ratio);
      win.y = Math.max(this.workArea().y, Math.round(event.clientY - TITLEBAR_HEIGHT / 2));
      win.el.classList.remove("is-maximized");
    }
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = win.x;
    const originY = win.y;
    const titlebar = win.el.querySelector<HTMLElement>(".clean-titlebar");
    titlebar?.classList.add("dragging");
    const area = this.workArea();
    const move = (ev: PointerEvent): void => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      win.x = clamp(originX + dx, area.x - win.width + 96, area.x + area.width - 96);
      win.y = clamp(originY + dy, area.y, area.y + area.height - TITLEBAR_HEIGHT);
      win.el.style.left = `${Math.round(win.x)}px`;
      win.el.style.top = `${Math.round(win.y)}px`;
      this.reportBounds(win, false);
      for (const popup of this.windows.values()) {
        if (popup.kind === "popup" && this.popupParentId(popup) === win.appId) {
          this.layoutPopup(popup);
        }
      }
    };
    const finish = (): void => {
      titlebar?.classList.remove("dragging");
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", finish, true);
      document.removeEventListener("pointercancel", finish, true);
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", finish, true);
    document.addEventListener("pointercancel", finish, true);
  }

  private startResize(event: PointerEvent, win: CleanWindow, side: string): void {
    if (event.button !== 0 || win.maximized || win.kind === "popup") return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = { x: win.x, y: win.y, width: win.width, height: win.height };
    const area = this.workArea();
    const hasN = side.includes("n");
    const hasS = side.includes("s");
    const hasE = side.includes("e");
    const hasW = side.includes("w");
    const move = (ev: PointerEvent): void => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let left = start.x;
      let top = start.y;
      let right = start.x + start.width;
      let bottom = start.y + start.height;
      if (hasW) left = clamp(start.x + dx, area.x, right - win.minWidth);
      if (hasE) right = clamp(right + dx, left + win.minWidth, area.x + area.width);
      if (hasN) top = clamp(start.y + dy, area.y, bottom - win.minHeight);
      if (hasS) bottom = clamp(bottom + dy, top + win.minHeight, area.y + area.height);
      if (win.maxWidth !== undefined) right = Math.min(right, left + win.maxWidth);
      if (win.maxHeight !== undefined) bottom = Math.min(bottom, top + win.maxHeight);
      win.x = Math.round(left);
      win.y = Math.round(top);
      win.width = Math.round(right - left);
      win.height = Math.round(bottom - top);
      win.el.style.left = `${win.x}px`;
      win.el.style.top = `${win.y}px`;
      win.el.style.width = `${win.width}px`;
      win.el.style.height = `${win.height}px`;
      this.reportBounds(win, false);
    };
    const finish = (): void => {
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", finish, true);
      document.removeEventListener("pointercancel", finish, true);
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", finish, true);
    document.addEventListener("pointercancel", finish, true);
  }

  /* ---------------------------------------------------------------- */
  /* Shell-owned windows                                               */
  /* ---------------------------------------------------------------- */

  private openShellWindow(
    shellId: string,
    title: string,
    options: {
      width: number;
      height: number;
      content: HTMLElement;
      minWidth?: number;
      minHeight?: number;
      resizable?: boolean;
    },
  ): void {
    const key = `shell:${shellId}`;
    const existing = this.windows.get(key);
    if (existing !== undefined) {
      existing.minimized = false;
      existing.el.classList.remove("is-minimized");
      existing.reportZero = false;
      this.focusWindow(existing, true, true);
      this.applyLayout();
      return;
    }
    const box = this.centeredBox(options.width, options.height, (this.cascade++ % 6) * 18);
    const surface = el(
      "div",
      {
        class: "clean-shell-surface",
        attrs: { tabindex: options.resizable === false ? "0" : "-1" },
      },
      options.content,
    );
    const win = this.createWindowFrame({
      key,
      kind: "shell",
      shellId,
      title,
      desktopId: `clean-${shellId}`,
      box,
      minWidth: options.minWidth ?? 360,
      minHeight: options.minHeight ?? 240,
      surface,
      className: `clean-shell-window shell-${shellId}`,
    });
    if (options.resizable === false) {
      win.el.classList.add("not-resizable");
    }
    this.windows.set(key, win);
    this.windowsLayer.append(win.el);
    this.applyLayout();
    // focusWindow calls focusShell so keyboard input inside the shell window
    // reaches the shell page; the DOM click/focus remains native.
    this.focusWindow(win, true, true);
    if (typeof globalThis.requestAnimationFrame === "function") {
      globalThis.requestAnimationFrame(() => {
        this.reportBounds(win, false);
        this.focusShellContent(win);
      });
    }
  }

  private openCursorLab(focus = true): void {
    const content = this.buildCursorLab();
    this.openShellWindow("cursor-lab", "Cursor Lab", {
      width: 760,
      height: 580,
      content,
      minWidth: 520,
      minHeight: 360,
    });
    if (!focus) {
      const win = this.windows.get("shell:cursor-lab");
      if (win !== undefined) this.focusWindow(win, false, false);
    }
  }

  private openNotes(): void {
    const content = this.buildNotes();
    this.openShellWindow("notes", "Notes", {
      width: 640,
      height: 540,
      content,
      minWidth: 360,
      minHeight: 260,
    });
  }

  private openAbout(): void {
    const content = this.buildAbout();
    this.openShellWindow("about", "About This InfinityOS", {
      width: 430,
      height: 380,
      content,
      minWidth: 400,
      minHeight: 360,
      resizable: false,
    });
  }

  private openTrash(): void {
    const content = this.buildTrash();
    this.openShellWindow("trash", "Trash", {
      width: 460,
      height: 360,
      content,
      minWidth: 380,
      minHeight: 300,
    });
  }

  private openBuiltin(id: BuiltinId): void {
    switch (id) {
      case "cursor":
        this.openCursorLab();
        break;
      case "notes":
        this.openNotes();
        break;
      case "launcher":
        this.toggleLauncher();
        break;
      case "trash":
        this.openTrash();
        break;
    }
  }

  private buildCursorLab(): HTMLElement {
    const lab = el("div", { class: "clean-lab" });
    const head = el(
      "div",
      { class: "clean-lab-head" },
      el(
        "div",
        {},
        el("h1", { text: "Cursor Lab" }),
        el("p", {
          text: "Hover each tile or control to test the native cursor shape. No custom cursor images are used.",
        }),
      ),
      el("span", { class: "clean-pill", text: "native cursor" }),
    );

    const grid = el("div", { class: "clean-lab-grid" });
    for (const tile of CURSOR_TILES) {
      const button = el(
        "div",
        {
          class: `clean-lab-tile ${tile.cls}`,
          attrs: { tabindex: "0", role: "button", "aria-label": `${tile.name} cursor` },
        },
        el("span", { class: "clean-lab-tile-name", text: tile.name }),
        el("span", { class: "clean-lab-tile-hint", text: tile.hint }),
      );
      grid.append(button);
    }

    const coord = el("span", { class: "clean-lab-readout", text: "x — · y —" });
    const shape = el("span", { class: "clean-lab-readout", text: "cursor: default" });
    const last = el("span", { class: "clean-lab-readout", text: "target: desktop" });

    const input = el("input", {
      class: "clean-input",
      attrs: {
        type: "text",
        placeholder: "I-beam test — type or select text here",
        spellcheck: "false",
        autocomplete: "off",
      },
    });
    input.dataset.cleanAutofocus = "true";

    const textarea = el("textarea", {
      class: "clean-textarea",
      attrs: {
        rows: "2",
        spellcheck: "false",
        placeholder: "Drag to select text with the I-beam cursor…",
      },
    });
    textarea.textContent = "InfinityOS Clean Shell — cursor isolation build.";

    const puck = el("div", {
      class: "clean-puck cursor-grab",
      attrs: { tabindex: "0", "aria-label": "Draggable cursor test puck" },
      text: "grab me",
    });
    let puckDragging = false;
    let puckStartX = 0;
    let puckStartY = 0;
    const puckMove = (event: PointerEvent): void => {
      if (!puckDragging) return;
      const dx = event.clientX - puckStartX;
      const dy = event.clientY - puckStartY;
      puck.style.transform = `translate(${dx}px, ${dy}px) scale(1.03)`;
    };
    const puckUp = (): void => {
      if (!puckDragging) return;
      puckDragging = false;
      puck.classList.remove("dragging");
      puck.classList.add("cursor-grab");
      puck.style.transform = "";
      document.removeEventListener("pointermove", puckMove, true);
      document.removeEventListener("pointerup", puckUp, true);
      document.removeEventListener("pointercancel", puckUp, true);
    };
    puck.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      puckDragging = true;
      puckStartX = event.clientX;
      puckStartY = event.clientY;
      puck.classList.add("dragging");
      puck.classList.remove("cursor-grab");
      try {
        puck.setPointerCapture(event.pointerId);
      } catch {
        // Capture is best-effort.
      }
      document.addEventListener("pointermove", puckMove, true);
      document.addEventListener("pointerup", puckUp, true);
      document.addEventListener("pointercancel", puckUp, true);
    });
    const puckCard = el(
      "div",
      { class: "clean-lab-card" },
      el("h2", { text: "Drag & resize" }),
      el("div", { class: "clean-lab-puck-zone" }, puck),
      el("p", { class: "clean-lab-muted", text: "grab → grabbing; drag the window edge for resize cursors" }),
    );

    const textCard = el(
      "div",
      { class: "clean-lab-card" },
      el("h2", { text: "Text & selection" }),
      input,
      textarea,
    );

    const moveReadout = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : lab;
      let cursor = "default";
      try {
        const computed = globalThis.getComputedStyle(target).cursor;
        if (computed !== "") cursor = computed;
      } catch {
        // Ignore style reads in test DOMs.
      }
      coord.textContent = `x ${Math.round(event.clientX)} · y ${Math.round(event.clientY)}`;
      shape.textContent = `cursor: ${cursor.replace(/^url\(.*?\),\s*/, "")}`;
      const tile = target.closest(".clean-lab-tile");
      const tileName = tile?.querySelector(".clean-lab-tile-name")?.textContent;
      last.textContent = `target: ${tileName ?? target.tagName.toLowerCase()}`;
    };
    lab.addEventListener("pointermove", moveReadout);
    lab.addEventListener("pointerdown", moveReadout);

    lab.append(
      head,
      grid,
      el("div", { class: "clean-lab-columns" }, textCard, puckCard),
      el("div", { class: "clean-lab-footer" }, coord, shape, last),
    );
    return lab;
  }

  private buildNotes(): HTMLElement {
    const storageKey = "infinityos.clean.notes.v2";
    const area = el("textarea", {
      class: "clean-notes-area",
      attrs: {
        placeholder: "Write something to test the I-beam cursor and selection…",
        spellcheck: "false",
      },
    });
    area.dataset.cleanAutofocus = "true";
    let initial = "";
    try {
      initial = globalThis.localStorage?.getItem(storageKey) ?? "";
    } catch {
      initial = "";
    }
    area.value = initial;
    const status = el("span", { class: "clean-notes-status", text: "Ready" });
    const save = (): void => {
      try {
        globalThis.localStorage?.setItem(storageKey, area.value);
        status.textContent = `${area.value.length} characters · saved`;
      } catch {
        status.textContent = `${area.value.length} characters`;
      }
    };
    area.addEventListener("input", save);
    const newButton = el("button", {
      class: "clean-btn",
      attrs: { type: "button" },
      text: "New",
    });
    newButton.addEventListener("click", () => {
      area.value = "";
      save();
      area.focus();
    });
    const clearButton = el("button", {
      class: "clean-btn",
      attrs: { type: "button" },
      text: "Clear",
    });
    clearButton.addEventListener("click", () => {
      area.value = "";
      save();
      area.focus();
    });
    if (initial !== "") status.textContent = `${initial.length} characters`;
    return el(
      "div",
      { class: "clean-notes" },
      el("div", { class: "clean-notes-toolbar" }, newButton, clearButton, status),
      area,
    );
  }

  private buildAbout(): HTMLElement {
    const labButton = el("button", {
      class: "clean-btn primary",
      attrs: { type: "button" },
      text: "Open Cursor Lab",
    });
    labButton.addEventListener("click", () => this.openCursorLab());
    return el(
      "div",
      { class: "clean-about" },
      el("div", { class: "clean-about-icon", html: iconSvg("cursor") }),
      el("h1", { text: "InfinityOS" }),
      el("h2", { text: "Clean Shell v2" }),
      el("p", {
        text: "Minimal macOS-style desktop written from scratch to isolate cursor behaviour.",
      }),
      el(
        "dl",
        { class: "clean-about-list" },
        el("dt", { text: "Shell" }),
        el("dd", { text: "Clean v2 — no v1 imports" }),
        el("dt", { text: "Cursor" }),
        el("dd", { text: "Native theme · CSS shapes only" }),
        el("dt", { text: "Compositor" }),
        el("dd", { text: "Domicile" }),
      ),
      labButton,
    );
  }

  private buildTrash(): HTMLElement {
    return el(
      "div",
      { class: "clean-empty-state" },
      el("div", { class: "clean-about-icon", html: iconSvg("trash") }),
      el("h1", { text: "Trash is Empty" }),
      el("p", { text: "Items moved to Trash will appear here." }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Menu bar                                                          */
  /* ---------------------------------------------------------------- */

  private activeWindow(): CleanWindow | undefined {
    if (this.focusedKey !== undefined) {
      const focused = this.windows.get(this.focusedKey);
      if (focused !== undefined && !focused.minimized) return focused;
    }
    return undefined;
  }

  private activeAppName(): string {
    const win = this.activeWindow();
    if (win === undefined) return "Finder";
    if (win.kind === "shell") {
      switch (win.shellId) {
        case "cursor-lab":
          return "Cursor Lab";
        case "notes":
          return "Notes";
        case "about":
          return "About This InfinityOS";
        case "trash":
          return "Trash";
        default:
          return win.title;
      }
    }
    const catalog = this.findCatalogForWindow(win);
    return catalog?.name ?? (win.title !== "" ? win.title : "Application");
  }

  private menuDefs(): MenuDef[] {
    return [
      {
        id: "logo",
        label: () => "InfinityOS",
        logo: true,
        items: () => [
          { label: "About This InfinityOS", action: () => this.openAbout() },
          { separator: true },
          { label: "Cursor Lab", action: () => this.openCursorLab() },
          { label: "Notes", action: () => this.openNotes() },
          { separator: true },
          {
            label: "Close Window",
            shortcut: `${SHORTCUT}W`,
            disabled: this.activeWindow() === undefined,
            action: () => this.closeActiveWindow(),
          },
          {
            label: "Minimize",
            shortcut: `${SHORTCUT}M`,
            disabled: this.activeWindow() === undefined,
            action: () => this.minimizeActiveWindow(),
          },
          {
            label: "Zoom",
            disabled: this.activeWindow() === undefined,
            action: () => this.zoomActiveWindow(),
          },
          { separator: true },
          {
            label: this.theme === "light" ? "Use Dark Appearance" : "Use Light Appearance",
            action: () => this.toggleTheme(),
          },
        ],
      },
      {
        id: "app",
        label: () => this.activeAppName(),
        items: () => [
          { label: `About ${this.activeAppName()}`, action: () => this.openAbout() },
          { separator: true },
          {
            label: "Close Window",
            shortcut: `${SHORTCUT}W`,
            disabled: this.activeWindow() === undefined,
            action: () => this.closeActiveWindow(),
          },
          {
            label: "Minimize",
            shortcut: `${SHORTCUT}M`,
            disabled: this.activeWindow() === undefined,
            action: () => this.minimizeActiveWindow(),
          },
        ],
      },
      {
        id: "file",
        label: () => "File",
        items: () => [
          { label: "New Notes Window", shortcut: `${SHORTCUT}N`, action: () => this.openNotes() },
          { label: "New Cursor Lab Window", action: () => this.openCursorLab() },
          { separator: true },
          {
            label: "Close Window",
            shortcut: `${SHORTCUT}W`,
            disabled: this.activeWindow() === undefined,
            action: () => this.closeActiveWindow(),
          },
        ],
      },
      {
        id: "edit",
        label: () => "Edit",
        items: () => [
          { label: "Undo", shortcut: `${SHORTCUT}Z`, action: () => this.exec("undo") },
          { label: "Redo", shortcut: `${SHORTCUT}⇧Z`, action: () => this.exec("redo") },
          { separator: true },
          { label: "Cut", shortcut: `${SHORTCUT}X`, action: () => this.exec("cut") },
          { label: "Copy", shortcut: `${SHORTCUT}C`, action: () => this.exec("copy") },
          { label: "Paste", shortcut: `${SHORTCUT}V`, action: () => this.exec("paste") },
          { label: "Select All", shortcut: `${SHORTCUT}A`, action: () => this.exec("selectAll") },
        ],
      },
      {
        id: "view",
        label: () => "View",
        items: () => [
          {
            label: "Open Launcher",
            shortcut: `${SHORTCUT}Space`,
            action: () => this.openLauncher(),
          },
          {
            label: this.theme === "light" ? "Use Dark Appearance" : "Use Light Appearance",
            action: () => this.toggleTheme(),
          },
          { separator: true },
          { label: "Open Cursor Lab", action: () => this.openCursorLab() },
          { label: "Open Notes", action: () => this.openNotes() },
        ],
      },
      {
        id: "window",
        label: () => "Window",
        items: () => {
          const entries: MenuEntry[] = [];
          const list = [...this.windows.values()]
            .filter((win) => win.kind !== "popup")
            .sort((a, b) => b.z - a.z);
          if (list.length === 0) {
            entries.push({ label: "No Open Windows", disabled: true });
          } else {
            for (const win of list) {
              entries.push({
                label: `${win.key === this.focusedKey ? "✓ " : ""}${win.title || "Window"}`,
                action: () => {
                  win.minimized = false;
                  win.el.classList.remove("is-minimized");
                  this.applyLayout();
                  this.focusWindow(win, true, win.kind === "shell");
                },
              });
            }
          }
          entries.push({ separator: true });
          entries.push({
            label: "Minimize",
            disabled: this.activeWindow() === undefined,
            action: () => this.minimizeActiveWindow(),
          });
          entries.push({
            label: "Zoom",
            disabled: this.activeWindow() === undefined,
            action: () => this.zoomActiveWindow(),
          });
          entries.push({
            label: "Close",
            shortcut: `${SHORTCUT}W`,
            disabled: this.activeWindow() === undefined,
            action: () => this.closeActiveWindow(),
          });
          return entries;
        },
      },
      {
        id: "help",
        label: () => "Help",
        items: () => [
          { label: "Cursor Lab", action: () => this.openCursorLab() },
          { label: "About This InfinityOS", action: () => this.openAbout() },
        ],
      },
    ];
  }

  private buildPanel(): void {
    this.panelLeft.replaceChildren();
    for (const def of this.menuDefs()) {
      const anchor = el("div", { class: "clean-menu-anchor" });
      const button = el("button", {
        class: `clean-menu-button${def.id === "logo" ? " clean-logo" : ""}${def.id === "app" ? " app-name" : ""}${this.activeMenu === def.id ? " open" : ""}`,
        attrs: {
          type: "button",
          "aria-haspopup": "menu",
          "aria-expanded": this.activeMenu === def.id ? "true" : "false",
        },
      });
      if (def.logo === true) {
        button.innerHTML = SVG.logo;
        button.setAttribute("aria-label", "InfinityOS menu");
      } else {
        button.textContent = def.label();
      }
      if (def.id === "app") this.appLabel = button;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.setActiveMenu(this.activeMenu === def.id ? null : def.id);
      });
      button.addEventListener("pointerenter", () => {
        if (this.activeMenu !== null && this.activeMenu !== def.id) {
          this.setActiveMenu(def.id);
        }
      });
      anchor.append(button);
      if (this.activeMenu === def.id) {
        const menu = el("div", { class: "clean-menu", attrs: { role: "menu" } });
        for (const entry of def.items()) {
          if ("separator" in entry) {
            menu.append(el("div", { class: "clean-menu-sep", attrs: { role: "separator" } }));
            continue;
          }
          const item = el(
            "button",
            {
              class: "clean-menu-item",
              attrs: {
                type: "button",
                role: "menuitem",
                ...(entry.disabled === true ? { disabled: true } : {}),
              },
            },
            el("span", { text: entry.label }),
            entry.shortcut === undefined
              ? null
              : el("span", { class: "clean-menu-shortcut", text: entry.shortcut }),
          );
          item.addEventListener("click", (event) => {
            event.stopPropagation();
            if (entry.disabled === true) return;
            this.setActiveMenu(null);
            try {
              entry.action?.();
            } catch (error) {
              this.showToast(error instanceof Error ? error.message : String(error));
            }
          });
          menu.append(item);
        }
        anchor.append(menu);
      }
      this.panelLeft.append(anchor);
    }
  }

  private setActiveMenu(id: string | null): void {
    if (this.activeMenu === id) return;
    this.activeMenu = id;
    this.buildPanel();
  }

  private buildPanelRight(): void {
    this.panelRight.replaceChildren();
    const search = el("button", {
      class: "clean-status-button clean-status-action",
      attrs: { type: "button", "aria-label": "Open Launcher", title: "Search (⌘Space)" },
      html: SVG.search,
    });
    search.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleLauncher();
    });
    const wifi = el("span", {
      class: "clean-status-button",
      attrs: { "aria-label": "Wi-Fi" },
      html: SVG.wifi,
    });
    const battery = el(
      "span",
      { class: "clean-status-button clean-battery", attrs: { "aria-label": "Battery 100%" } },
      el("span", { class: "clean-status-svg", html: SVG.battery }),
      el("span", { text: "100%" }),
    );
    const control = el("button", {
      class: "clean-status-button clean-status-action",
      attrs: { type: "button", "aria-label": "Toggle appearance", title: "Toggle appearance" },
      html: SVG.control,
    });
    control.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleTheme();
    });
    this.clockText = el("button", {
      class: "clean-status-button clean-clock",
      attrs: { type: "button", "aria-label": "Date and time" },
    });
    this.clockText.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setActiveMenu(null);
      this.toggleLauncher();
    });
    this.panelRight.append(search, wifi, battery, control, this.clockText);
  }

  private updatePanelChrome(): void {
    if (this.appLabel !== null) {
      this.appLabel.textContent = this.activeAppName();
    }
  }

  private updateClock(): void {
    if (this.clockText === null) return;
    const now = new Date();
    const date = now.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const time = now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    this.clockText.textContent = `${date}  ${time}`;
  }

  private exec(command: string): void {
    try {
      if (typeof document.execCommand === "function") document.execCommand(command);
    } catch {
      // Not every engine implements legacy edit commands.
    }
  }

  private closeActiveWindow(): void {
    const win = this.activeWindow();
    if (win !== undefined) this.closeWindow(win);
  }

  private minimizeActiveWindow(): void {
    const win = this.activeWindow();
    if (win !== undefined) this.minimizeWindow(win);
  }

  private zoomActiveWindow(): void {
    const win = this.activeWindow();
    if (win !== undefined) this.toggleMaximize(win);
  }

  private toggleTheme(): void {
    const next: ThemeName = this.theme === "light" ? "dark" : "light";
    this.applyTheme(next);
    try {
      this.domicile.theme?.set(next);
    } catch {
      // Local theme switching still works.
    }
    this.buildPanel();
  }

  /* ---------------------------------------------------------------- */
  /* Desktop icons + dock                                              */
  /* ---------------------------------------------------------------- */

  private renderDesktopIcons(): void {
    this.desktopIcons.replaceChildren();
    const entries: Array<{
      id: string;
      label: string;
      icon: BuiltinIcon;
      open: () => void;
    }> = [
      { id: "disk", label: "InfinityOS", icon: "disk", open: () => this.openAbout() },
      { id: "cursor", label: "Cursor Lab", icon: "cursor", open: () => this.openCursorLab() },
      { id: "notes", label: "Notes", icon: "notes", open: () => this.openNotes() },
    ];
    for (const entry of entries) {
      const button = el(
        "button",
        {
          class: "clean-desktop-icon",
          attrs: { type: "button", "aria-label": `Open ${entry.label}` },
          dataset: { desktopIcon: entry.id },
        },
        this.makeAppIcon(entry.icon, entry.label, undefined, "clean-desktop-icon-art"),
        el("span", { class: "clean-desktop-icon-label", text: entry.label }),
      );
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        for (const other of this.desktopIcons.querySelectorAll(".clean-desktop-icon")) {
          other.classList.remove("selected");
        }
        button.classList.add("selected");
        this.openMenuItem(entry.open);
      });
      this.desktopIcons.append(button);
    }
  }

  private openMenuItem(action: () => void): void {
    try {
      action();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : String(error));
    }
  }

  private makeAppIcon(
    icon: BuiltinIcon | string | undefined,
    label: string,
    iconUrl: string | undefined,
    extraClass = "",
  ): HTMLElement {
    const holder = el("span", { class: `clean-dock-icon ${extraClass}`.trim() });
    if (iconUrl !== undefined && /^(data:image\/|https?:|\/)/i.test(iconUrl)) {
      const img = document.createElement("img");
      img.src = iconUrl;
      img.alt = "";
      img.draggable = false;
      holder.append(img);
      return holder;
    }
    if (typeof icon === "string" && icon in ICON_TINTS) {
      holder.classList.add(`built-${icon}`);
      holder.style.background = ICON_TINTS[icon as BuiltinIcon];
      holder.innerHTML = iconSvg(icon as BuiltinIcon);
      return holder;
    }
    holder.classList.add("built-app");
    holder.style.background = ICON_TINTS.app;
    const letter = el("span", {
      class: "clean-letter-icon",
      text: (label.trim()[0] ?? "?").toUpperCase(),
    });
    holder.append(letter);
    return holder;
  }

  private renderDock(): void {
    if (this.destroyed) return;
    this.dock.replaceChildren();
    const addItem = (
      app: ShellApp,
      options: { running?: boolean; onClick: () => void },
    ): void => {
      const button = el("button", {
        class: `clean-dock-item${options.running === true ? " running" : ""}`,
        attrs: { type: "button", "aria-label": app.name, title: app.name },
        dataset: { dockApp: app.id },
      });
      const icon = app.kind === "builtin"
        ? this.makeAppIcon(app.icon, app.name, undefined)
        : this.makeAppIcon(app.icon, app.name, app.iconUrl);
      button.append(icon, el("span", { class: "clean-dock-tip", text: app.name }));
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.openMenuItem(options.onClick);
      });
      this.dock.append(button);
    };

    const builtinById = new Map(BUILTIN_APPS.map((app) => [app.id, app]));
    const cursor = builtinById.get("cursor");
    const notes = builtinById.get("notes");
    if (cursor !== undefined) {
      addItem(cursor, {
        running: this.windows.has("shell:cursor-lab"),
        onClick: () => this.openCursorLab(),
      });
    }
    if (notes !== undefined) {
      addItem(notes, {
        running: this.windows.has("shell:notes"),
        onClick: () => this.openNotes(),
      });
    }
    for (const app of this.catalog.slice(0, 10)) {
      addItem(app, {
        running: this.findWindowForCatalog(app) !== undefined,
        onClick: () => this.launchCatalogApp(app),
      });
    }
    const launcher = builtinById.get("launcher");
    if (launcher !== undefined) {
      addItem(launcher, {
        running: this.launcherOpen,
        onClick: () => this.toggleLauncher(),
      });
    }
    this.dock.append(el("div", { class: "clean-dock-sep", attrs: { "aria-hidden": "true" } }));
    const trash = builtinById.get("trash");
    if (trash !== undefined) {
      addItem(trash, {
        running: false,
        onClick: () => this.openTrash(),
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Installed application catalog                                     */
  /* ---------------------------------------------------------------- */

  private async loadCatalog(): Promise<void> {
    if (this.catalogLoading || this.catalogLoaded) return;
    this.catalogLoading = true;
    let dirs: string[] = [];
    try {
      const result = await dataDirs(this.domicile as never);
      dirs = resultOr<string[]>(result, []);
    } catch {
      dirs = [];
    }
    if (dirs.length === 0) dirs = [".local/share", "/usr/local/share", "/usr/share"];
    let entries: DesktopEntry[] = [];
    try {
      entries = resultOr<DesktopEntry[]>(
        await installedApps(this.domicile as never, dirs),
        [],
      );
    } catch {
      entries = [];
    }
    const seen = new Set<string>();
    const catalog: CatalogApp[] = [];
    for (const entry of entries) {
      const key = entry.id.replace(/\.desktop$/i, "").toLowerCase();
      if (key === "" || seen.has(key)) continue;
      seen.add(key);
      catalog.push({
        kind: "catalog",
        id: entry.id,
        key,
        name: entry.name,
        comment: entry.comment,
        keywords: entry.words,
        command: entry.command,
        icon: entry.icon,
        ...(entry.windowClass === undefined ? {} : { windowClass: entry.windowClass }),
      });
    }
    catalog.sort((a, b) => a.name.localeCompare(b.name));
    this.catalog = catalog;
    this.catalogLoaded = true;
    this.catalogLoading = false;
    this.renderDock();
    if (this.launcherOpen) this.renderLauncherResults();
    void this.loadCatalogIcons(dirs);
  }

  private async loadCatalogIcons(dirs: readonly string[]): Promise<void> {
    if (this.catalog.length === 0) return;
    let lookup: ((name: string) => Promise<unknown>) | null = null;
    try {
      lookup = appIcons(
        this.domicile as never,
        dirs,
        ["apps", "places", "devices", "legacy", "categories"],
        { size: 64, theme: "Adwaita" },
      ) as unknown as (name: string) => Promise<unknown>;
    } catch {
      lookup = null;
    }
    if (lookup === null) return;
    const pending = this.catalog.filter(
      (app) => typeof app.icon === "string" && app.icon !== "" && app.iconUrl === undefined,
    );
    for (const app of pending) {
      if (this.destroyed) return;
      try {
        const result = (await lookup(app.icon as string)) as {
          isOk?: () => boolean;
          unwrap?: () => {
            isSome?: () => boolean;
            unwrap?: () => string;
          } | null;
        };
        if (result?.isOk?.() === true && typeof result.unwrap === "function") {
          const option = result.unwrap();
          if (option?.isSome?.() === true && typeof option.unwrap === "function") {
            const url = option.unwrap();
            if (typeof url === "string" && url !== "") app.iconUrl = url;
          }
        }
      } catch {
        // Keep the letter icon.
      }
    }
    if (!this.destroyed) {
      this.renderDock();
      if (this.launcherOpen) this.renderLauncherResults();
    }
  }

  private findCatalogForWindow(win: CleanWindow): CatalogApp | undefined {
    const ids = [win.desktopId, win.appId ?? "", win.title]
      .map((value) => value.replace(/\.desktop$/i, "").toLowerCase())
      .filter((value) => value !== "");
    for (const app of this.catalog) {
      const candidates = [app.key, app.id.replace(/\.desktop$/i, "").toLowerCase()];
      if (app.windowClass !== undefined) candidates.push(app.windowClass.replace(/\.desktop$/i, "").toLowerCase());
      if (ids.some((id) => candidates.includes(id))) return app;
    }
    return undefined;
  }

  private findWindowForCatalog(app: CatalogApp): CleanWindow | undefined {
    const key = app.key;
    const windowClass = app.windowClass?.toLowerCase();
    for (const win of this.windows.values()) {
      if (win.kind === "popup" || win.kind === "shell") continue;
      const desktop = win.desktopId.replace(/\.desktop$/i, "").toLowerCase();
      const appId = (win.appId ?? "").replace(/\.desktop$/i, "").toLowerCase();
      if (desktop === key || appId === key) return win;
      if (windowClass !== undefined && (desktop === windowClass || appId === windowClass)) return win;
    }
    return undefined;
  }

  private launchCatalogApp(app: CatalogApp): void {
    const running = this.findWindowForCatalog(app);
    if (running !== undefined) {
      if (running.minimized) {
        running.minimized = false;
        running.el.classList.remove("is-minimized");
        this.applyLayout();
      }
      this.focusWindow(running, true, false);
      return;
    }
    try {
      this.domicile.processes.launch([...app.command]);
    } catch (error) {
      this.showToast(
        `Could not launch ${app.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /* ---------------------------------------------------------------- */
  /* Launcher (Spotlight-style)                                        */
  /* ---------------------------------------------------------------- */

  private allApps(): ShellApp[] {
    const builtins = BUILTIN_APPS.filter((app) => app.id !== "trash" && app.id !== "launcher");
    return [...builtins, ...this.catalog];
  }

  private toggleLauncher(): void {
    if (this.launcherOpen) this.closeLauncher();
    else this.openLauncher();
  }

  private openLauncher(): void {
    this.setActiveMenu(null);
    if (this.launcherEl === null) {
      const panel = el("div", { class: "clean-spotlight", attrs: { role: "dialog", "aria-label": "Launcher" } });
      const icon = el("span", { class: "clean-spotlight-icon", html: SVG.search, attrs: { "aria-hidden": "true" } });
      const input = el("input", {
        class: "clean-spotlight-input",
        attrs: {
          type: "search",
          placeholder: "Search applications and commands",
          "aria-label": "Search applications",
          spellcheck: "false",
          autocomplete: "off",
        },
      });
      const results = el("div", { class: "clean-launcher-results", attrs: { role: "listbox" } });
      const footer = el(
        "div",
        { class: "clean-spotlight-footer" },
        el("span", { text: "↑↓ Select" }),
        el("span", { text: "↵ Open" }),
        el("span", { text: "esc Close" }),
      );
      panel.append(el("div", { class: "clean-spotlight-row" }, icon, input), results, footer);
      const overlay = el("div", { class: "clean-launcher" }, panel);
      overlay.addEventListener("pointerdown", (event) => {
        if (event.target === overlay) this.closeLauncher();
      });
      input.addEventListener("input", () => {
        this.launcherSelection = 0;
        this.renderLauncherResults();
      });
      input.addEventListener("keydown", (event) => this.handleLauncherKey(event));
      this.launcherEl = overlay;
      this.launcherInput = input;
      this.launcherResults = results;
      this.overlay.append(overlay);
    }
    this.launcherOpen = true;
    this.launcherEl.classList.add("open");
    if (this.launcherInput !== null) {
      this.launcherInput.value = "";
      try {
        this.launcherInput.focus({ preventScroll: true });
      } catch {
        this.launcherInput.focus();
      }
    }
    this.launcherSelection = 0;
    this.renderLauncherResults();
    this.renderDock();
  }

  private closeLauncher(): void {
    if (!this.launcherOpen) return;
    this.launcherOpen = false;
    this.launcherEl?.classList.remove("open");
    try {
      this.domicile.windows.focusShell();
    } catch {
      // Ignore.
    }
    this.renderDock();
  }

  private filteredLauncherApps(query: string): ShellApp[] {
    const needle = query.trim().toLowerCase();
    const apps = this.allApps();
    if (needle === "") return apps;
    return apps.filter((app) => {
      const haystack =
        app.kind === "builtin"
          ? `${app.name} ${app.comment} ${app.keywords}`
          : `${app.name} ${app.comment} ${app.keywords} ${app.id}`;
      return haystack.toLowerCase().includes(needle);
    });
  }

  private renderLauncherResults(): void {
    if (this.launcherResults === null) return;
    const query = this.launcherInput?.value ?? "";
    const items = this.filteredLauncherApps(query);
    this.launcherItems = items;
    if (this.launcherSelection >= items.length) this.launcherSelection = Math.max(0, items.length - 1);
    this.launcherResults.replaceChildren();
    if (items.length === 0) {
      this.launcherResults.append(
        el("div", { class: "clean-launcher-empty", text: `No results for “${query.trim()}”` }),
      );
      return;
    }
    items.forEach((app, index) => {
      const icon = app.kind === "builtin"
        ? this.makeAppIcon(app.icon, app.name, undefined)
        : this.makeAppIcon(app.icon, app.name, app.iconUrl);
      icon.classList.add("clean-launcher-icon");
      const row = el(
        "button",
        {
          class: `clean-launcher-item${index === this.launcherSelection ? " selected" : ""}`,
          attrs: { type: "button", role: "option", "aria-selected": index === this.launcherSelection ? "true" : "false" },
          dataset: { launcherIndex: String(index) },
        },
        icon,
        el(
          "span",
          { class: "clean-launcher-text" },
          el("strong", { text: app.name }),
          el("span", { text: app.comment }),
        ),
        el("span", { class: "clean-launcher-kind", text: app.kind === "builtin" ? "Shell" : "Application" }),
      );
      row.addEventListener("pointerenter", () => {
        if (this.launcherSelection === index) return;
        this.launcherSelection = index;
        this.updateLauncherSelection();
      });
      row.addEventListener("click", (event) => {
        event.stopPropagation();
        this.launchLauncherItem(app);
      });
      this.launcherResults?.append(row);
    });
  }

  private updateLauncherSelection(): void {
    if (this.launcherResults === null) return;
    const rows = this.launcherResults.querySelectorAll<HTMLElement>(".clean-launcher-item");
    rows.forEach((row, index) => {
      const selected = index === this.launcherSelection;
      row.classList.toggle("selected", selected);
      row.setAttribute("aria-selected", selected ? "true" : "false");
      if (selected && typeof row.scrollIntoView === "function") {
        row.scrollIntoView({ block: "nearest" });
      }
    });
  }

  private handleLauncherKey(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.closeLauncher();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (this.launcherItems.length === 0) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      this.launcherSelection =
        (this.launcherSelection + delta + this.launcherItems.length) % this.launcherItems.length;
      this.updateLauncherSelection();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const app = this.launcherItems[this.launcherSelection];
      if (app !== undefined) this.launchLauncherItem(app);
    }
  }

  private launchLauncherItem(app: ShellApp): void {
    this.closeLauncher();
    if (app.kind === "builtin") this.openBuiltin(app.id);
    else this.launchCatalogApp(app);
  }

  /* ---------------------------------------------------------------- */
  /* Global events and notices                                         */
  /* ---------------------------------------------------------------- */

  private handleDocumentPointerDown(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    if (this.activeMenu !== null && target?.closest(".clean-menu-anchor") === null) {
      this.setActiveMenu(null);
    }
    if (
      this.launcherOpen &&
      target !== null &&
      target.closest(".clean-launcher, .clean-status-action") === null
    ) {
      this.closeLauncher();
    }
    if (target !== null && target.closest(".clean-window") === null) {
      // Clicking the desktop or chrome gives the keyboard back to the shell.
      if (target.closest(".clean-dock, .clean-panel, .clean-launcher") === null) {
        if (this.focusedKey !== undefined && this.focusedKey.startsWith("shell:")) {
          this.focusedKey = undefined;
          this.updateFocusClasses();
          this.updatePanelChrome();
        }
        try {
          this.domicile.windows.focusShell();
        } catch {
          // No seat yet.
        }
      }
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const mod = event.metaKey || event.ctrlKey;
    if (event.key === "Escape") {
      if (this.launcherOpen) {
        event.preventDefault();
        this.closeLauncher();
        return;
      }
      if (this.activeMenu !== null) {
        event.preventDefault();
        this.setActiveMenu(null);
        return;
      }
    }
    if (mod && (event.code === "Space" || event.key === " ")) {
      event.preventDefault();
      this.toggleLauncher();
      return;
    }
    if (!mod || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "w") {
      if (this.activeWindow() !== undefined) {
        event.preventDefault();
        this.closeActiveWindow();
      }
    } else if (key === "m") {
      if (this.activeWindow() !== undefined) {
        event.preventDefault();
        this.minimizeActiveWindow();
      }
    } else if (key === "n") {
      event.preventDefault();
      this.openNotes();
    } else if (key === "," && event.metaKey) {
      event.preventDefault();
      this.openAbout();
    }
  }

  private showToast(text: string): void {
    const toast = el("div", { class: "clean-toast", attrs: { role: "status" }, text });
    this.desktop.append(toast);
    this.notices.push(toast);
    globalThis.setTimeout(() => {
      toast.remove();
      const index = this.notices.indexOf(toast);
      if (index !== -1) this.notices.splice(index, 1);
    }, 2600);
  }
}

export const Shell = (root: HTMLElement, domicile: Domicile): void => {
  try {
    new CleanShell(root, domicile);
  } catch (error) {
    console.error("infinityos-clean: shell failed to start", error);
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    root.replaceChildren(
      el(
        "div",
        { class: "clean-fatal" },
        el("h1", { text: "InfinityOS Clean Shell" }),
        el("p", { text: "The clean shell could not start." }),
        el("pre", { text: message }),
        el(
          "button",
          {
            class: "clean-btn primary",
            attrs: { type: "button" },
            text: "Reload shell",
            on: { click: () => globalThis.location?.reload() },
          },
        ),
      ),
    );
  }
};
