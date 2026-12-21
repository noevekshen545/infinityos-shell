import type { AppCatalog } from "./apps";
import type { WindowAnimator } from "./animations";
import type { ShellSounds } from "./sounds";
import type {
  AppRule,
  Box,
  BrowserWindowLike,
  ClientWindowLike,
  DomicileLike,
  DisplayLike,
  PanelPosition,
  Settings,
  SettingsStore,
  TitlebarButton,
  WindowAction,
} from "./core";
import { clamp, effectivePanelPosition } from "./core";
import {
  displayAt,
  displayForBox,
  nearestDisplay,
  virtualBounds as displayBounds,
} from "./display-layout";
import { h, icon, shellIcon } from "./dom";
import { releaseDetached, releaseFor } from "./listener-registry";

export type SnapZone = "left" | "right" | "top" | "tl" | "tr" | "bl" | "br";
export type ManagedKind = "app" | "browser" | "popup" | "shell";

export type ManagedWindow = {
  key: string;
  kind: ManagedKind;
  appId?: string;
  browserId?: string;
  parentKey?: string;
  popupX: number;
  popupY: number;
  title: string;
  desktopId: string;
  workspace: number;
  /** The display whose work area this window belongs to. */
  display?: string;
  pinned: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  restore?: Box;
  maximized: boolean;
  minimized: boolean;
  fullscreen: boolean;
  floating: boolean;
  /** Keep this window above normal windows, below the lock screen. */
  alwaysOnTop?: boolean;
  preTile?: Box;
  /** Maximized/snapped state saved while fullscreen, restored on exit. */
  preFullscreen?: { maximized: boolean; snap: SnapZone | null };
  snap: SnapZone | null;
  z: number;
  urgent: boolean;
  dialog: boolean;
  clientFrame: boolean;
  minWidth: number;
  minHeight: number;
  maxWidth?: number;
  maxHeight?: number;
  el: HTMLElement;
  surface: HTMLElement;
  body: HTMLElement;
  titlebar?: HTMLElement;
  hit?: HTMLElement;
  customLeft?: HTMLElement;
  customRight?: HTMLElement;
  lastBounds?: string;
  reportZero?: boolean;
  closing?: boolean;
  /** A close request is in flight; the client still owns the window. */
  pendingClose?: boolean;
  closeTimer?: ReturnType<typeof globalThis.setTimeout>;
  /** Shell-window guard: returning false keeps the window open. */
  onBeforeClose?: () => boolean | Promise<boolean>;
  onClose?: () => void;
};

export type WorkspaceShaderTransition = {
  /** `windows` animates each card; `layer` filters the whole WM layer. */
  surface: "windows" | "layer";
  duration: number;
  easing: string;
  shift: number;
  filter: (progress: number) => string;
};

type ActiveWorkspaceTransition = {
  spec: WorkspaceShaderTransition;
  from: number;
  to: number;
  exiting: Set<string>;
  zIndex: Map<string, string>;
  animations: Animation[];
  finished: boolean;
};

/**
 * Rendered panel/dock rectangles reported by the shell.
 *
 * An omitted field means that edge does not reserve any space: the chrome is
 * auto-hidden, smart-hidden, or simply not present on this display. A `null`
 * field means the rectangle was expected but could not be measured (for
 * example before the first layout), so the window manager falls back to the
 * stored settings until the shell re-renders it.
 */
export type WorkAreaChrome = {
  panel?: Box | null;
  dock?: Box | null;
};

type WmOptions = {
  domicile: DomicileLike;
  catalog: AppCatalog;
  settings: SettingsStore;
  animations: WindowAnimator;
  sounds: ShellSounds;
  layer: HTMLElement;
  t: (key: string, values?: Record<string, string | number>) => string;
  onFocusChange: () => void;
  onWindowsChange: () => void;
  onWindowMenu: (window: ManagedWindow, event: MouseEvent) => void;
  onTitlebarScript?: (button: TitlebarButton, window: ManagedWindow) => void;
  /** Engine alert/confirm/prompt/beforeunload from a window's webview. */
  onWebviewDialog?: (event: Event) => void;
  /** Called after the active workspace changes. */
  onWorkspaceChange?: (from: number, to: number) => void;
  /** Optional GPU transition returned before the workspace changes. */
  workspaceEffect?: (from: number, to: number) => WorkspaceShaderTransition | undefined;
  /** Called when the overview opens or closes. */
  onOverviewChange?: (open: boolean) => void;
  /** Optional live chrome override for maximize/snap bounds. */
  workAreaOverride?: (display?: DisplayLike) => Box | null;
  /** Actual rendered panel/dock geometry, measured by the shell. */
  workAreaChrome?: (display?: DisplayLike) => WorkAreaChrome | null;
};

const TITLEBAR = 38;
const MIN_WIDTH = 280;
const MIN_HEIGHT = 180;

/** Serializable window geometry and state, for session persistence. */
export type WindowSessionState = {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  display?: string;
  workspace?: number;
  pinned?: boolean;
  minimized?: boolean;
  maximized?: boolean;
  fullscreen?: boolean;
  snap?: SnapZone | null;
  /** The normal rectangle to return to when unmaximizing/leaving fullscreen. */
  restore?: Box;
};

/**
 * Fit a saved window/popup rectangle into a work area.
 *
 * Display coordinates can be negative (a monitor left of or above the
 * primary) and fractional at a non-integer scale, so the work-area edges are
 * rounded inward before clamping.  This guarantees a restored window is
 * never fully off-screen and keeps menus out from under panels and docks.
 */
export const fitBoxToWorkArea = (
  box: Box,
  area: Box,
  minWidth = 1,
  minHeight = 1,
): Box => {
  const left = Math.ceil(area.x);
  const top = Math.ceil(area.y);
  const right = Math.floor(area.x + area.width);
  const bottom = Math.floor(area.y + area.height);
  const availableWidth = Math.max(1, right - left);
  const availableHeight = Math.max(1, bottom - top);
  const width = clamp(
    Math.round(Number.isFinite(box.width) ? box.width : availableWidth),
    Math.min(Math.max(1, Math.round(minWidth)), availableWidth),
    availableWidth,
  );
  const height = clamp(
    Math.round(Number.isFinite(box.height) ? box.height : availableHeight),
    Math.min(Math.max(1, Math.round(minHeight)), availableHeight),
    availableHeight,
  );
  return {
    x: clamp(
      Math.round(Number.isFinite(box.x) ? box.x : left),
      left,
      Math.max(left, right - width),
    ),
    y: clamp(
      Math.round(Number.isFinite(box.y) ? box.y : top),
      top,
      Math.max(top, bottom - height),
    ),
    width,
    height,
  };
};

const sanitiseAppHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const element of doc.querySelectorAll("script,iframe,object,embed,link,meta,base,form")) {
    element.remove();
  }
  for (const element of doc.querySelectorAll("*")) {
    for (const attribute of [...element.attributes]) {
      if (/^on/i.test(attribute.name) || /^\s*javascript:/i.test(attribute.value)) {
        element.removeAttribute(attribute.name);
      }
    }
  }
  return doc.body.innerHTML;
};

const escapeCssAttribute = (value: string): string =>
  value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

/**
 * The desktop entry for a shell-owned window key. Most keys are simply
 * `shell:<app>`, but legacy pages add `native:` and a couple of windows reuse
 * another app's icon. Unknown names fall back to the letter icon.
 */
const shellDesktopId = (key: string): string => {
  if (!key.startsWith("shell:")) return "";
  const name = key.slice("shell:".length);
  if (name === "tasks") return "infinity-monitor";
  if (name === "hub") return "infinityhub";
  if (name === "portproton") return "infinity-iplay";
  if (name.startsWith("native:")) return `infinity-${name.slice("native:".length)}`;
  return `infinity-${name}`;
};

export class WindowManager {
  readonly windows = new Map<string, ManagedWindow>();
  activeWorkspace = 1;
  overview = false;
  focusedKey: string | undefined;
  private overviewSelection: string | undefined;
  private overviewReturnKey: string | undefined;

  private readonly domicile: DomicileLike;
  private readonly catalog: AppCatalog;
  private readonly settings: SettingsStore;
  private readonly animations: WindowAnimator;
  private readonly sounds: ShellSounds;
  private readonly layer: HTMLElement;
  private readonly t: WmOptions["t"];
  private readonly onFocusChange: () => void;
  private readonly onWindowsChange: () => void;
  private readonly onWindowMenu: WmOptions["onWindowMenu"];
  private readonly onTitlebarScript: WmOptions["onTitlebarScript"];
  private readonly onWebviewDialog: WmOptions["onWebviewDialog"];
  private readonly onWorkspaceChange: WmOptions["onWorkspaceChange"];
  private readonly workspaceEffect: WmOptions["workspaceEffect"];
  private readonly onOverviewChange: WmOptions["onOverviewChange"];
  private readonly workAreaOverride: WmOptions["workAreaOverride"];
  private readonly workAreaChrome: WmOptions["workAreaChrome"];
  private zCounter = 10;
  private cascade = 0;
  private wasTiling = false;
  private workspaceTransition: ActiveWorkspaceTransition | null = null;
  private scrollX = 0;
  private focusRestorePending = false;
  private destroyed = false;
  private lastPointerTarget: EventTarget | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  /** Cleans up a drag/resize gesture if a second one starts or the WM dies. */
  private cancelPointerGesture: (() => void) | null = null;
  private browserAppActive = false;
  private overviewHud: HTMLElement | null = null;
  private overviewStage: HTMLElement | null = null;
  private overviewBorder: HTMLElement | null = null;
  private overviewFadeLeft: HTMLElement | null = null;
  private overviewFadeRight: HTMLElement | null = null;
  private overviewScrollbar: HTMLElement | null = null;
  private overviewScrollThumb: HTMLElement | null = null;
  private overviewScroll = 0;
  private overviewMaxScroll = 0;
  private overviewReveal = false;
  private overviewTrackWidth = 0;
  private overviewThumbWidth = 0;
  private cleanup: (() => void)[] = [];

  constructor(options: WmOptions) {
    this.domicile = options.domicile;
    this.catalog = options.catalog;
    this.settings = options.settings;
    this.animations = options.animations;
    this.sounds = options.sounds;
    this.layer = options.layer;
    this.t = options.t;
    this.onFocusChange = options.onFocusChange;
    this.onWindowsChange = options.onWindowsChange;
    this.onWindowMenu = options.onWindowMenu;
    this.onTitlebarScript = options.onTitlebarScript;
    this.onWebviewDialog = options.onWebviewDialog;
    this.onWorkspaceChange = options.onWorkspaceChange;
    this.workspaceEffect = options.workspaceEffect;
    this.onOverviewChange = options.onOverviewChange;
    this.workAreaOverride = options.workAreaOverride;
    this.workAreaChrome = options.workAreaChrome;
    this.layer.classList.add("wm-layer");

    this.cleanup.push(
      this.domicile.windows.on("change", () => this.reconcile()),
      this.domicile.windows.on("focuschange", () => {
        const key = this.keyForApp(this.domicile.windows.focused);
        if (key !== undefined) {
          const window = this.windows.get(key);
          if (window !== undefined) {
            // An activation token can raise a client from another workspace;
            // follow it instead of hiding the window that just took focus.
            if (
              !window.minimized &&
              !window.pinned &&
              window.workspace !== this.activeWorkspace
            ) {
              this.activeWorkspace = window.workspace;
              this.scrollX = 0;
            }
            window.pendingClose = false;
            window.el.classList.remove("close-requested");
            this.focusedKey = key;
          }
        } else {
          // The compositor moved the keyboard to the shell.  A shell window
          // still owns the logical focus because its webview/content lives in
          // this page; app and browser windows lost it and must be cleared.
          const current =
            this.focusedKey === undefined
              ? undefined
              : this.windows.get(this.focusedKey);
          if (
            current === undefined ||
            (current.kind !== "shell" && current.kind !== "browser") ||
            current.minimized ||
            (!current.pinned && current.workspace !== this.activeWorkspace)
          ) {
            this.focusedKey = undefined;
          }
        }
        this.applyLayout();
        this.onFocusChange();
      }),
      this.domicile.browser.on("change", () => {
        // While the browser app is open it owns the tab strip and every
        // browser webview.  A full reconcile here re-ran layout, dock and
        // overlay rendering for each title/URL/favicon event, which made
        // tab switches noticeably heavier.  The browser app reconciles once
        // when it closes via setBrowserAppActive(false).
        if (this.browserAppActive) return;
        this.reconcile();
      }),
      this.domicile.displays.on("change", () => {
        this.reconcileDisplays();
        this.applyLayout();
        this.onWindowsChange();
      }),
    );

    const pointer = (event: PointerEvent): void => {
      this.lastPointerTarget = event.target;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
    };
    document.addEventListener("pointerdown", pointer, true);
    const overviewClick = (event: PointerEvent): void => {
      if (this.overview && event.target === this.layer) this.setOverview(false);
    };
    this.layer.addEventListener("pointerdown", overviewClick);
    const overviewWheel = (event: WheelEvent): void => {
      if (!this.overview || this.overviewMaxScroll <= 0) return;
      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;
      if (delta === 0) return;
      event.preventDefault();
      this.overviewScroll = clamp(
        this.overviewScroll + delta,
        0,
        this.overviewMaxScroll,
      );
      this.applyLayout();
    };
    this.layer.addEventListener("wheel", overviewWheel, { passive: false });
    const tilingWheel = (event: WheelEvent): void => {
      const settings = this.settings.get();
      if (!settings.tilingMode || settings.tilingLayout !== "scroll") return;
      // Leave normal application scrolling alone; Meta+wheel scrolls the
      // tiling strip, matching the Meta+PageUp/PageDown chords.
      if (!event.metaKey || event.ctrlKey || event.altKey) return;
      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;
      if (delta === 0) return;
      event.preventDefault();
      const step = Math.round(this.workArea().width * 0.25);
      this.scrollTiling(delta > 0 ? step : -step);
    };
    this.layer.addEventListener("wheel", tilingWheel, { passive: false });
    const release = (event: Event): void => {
      const detail = (event as CustomEvent<{ appId?: string }>).detail;
      const appId = detail?.appId;
      if (appId === undefined) return;
      const target = this.lastPointerTarget;
      if (!(target instanceof Element)) return;
      const owner = target.closest<HTMLElement>(".window[data-app-id]");
      if (owner?.dataset.appId !== appId) return;
      // A press on this window's own chrome keeps its keyboard.
      if (target.closest("app[app-id], webview") === null) event.preventDefault();
    };
    document.addEventListener("domicile-focus-release-requested", release);
    const resize = (): void => {
      this.applyLayout();
      this.onWindowsChange();
    };
    window.addEventListener("resize", resize);
    this.cleanup.push(() => {
      document.removeEventListener("pointerdown", pointer, true);
      this.layer.removeEventListener("pointerdown", overviewClick);
      this.layer.removeEventListener("wheel", overviewWheel);
      this.layer.removeEventListener("wheel", tilingWheel);
      document.removeEventListener("domicile-focus-release-requested", release);
      window.removeEventListener("resize", resize);
    });
  }

  destroy(): void {
    this.finishWorkspaceTransition();
    this.cancelPointerGesture?.();
    this.cancelPointerGesture = null;
    this.destroyed = true;
    for (const stop of this.cleanup) stop();
    this.cleanup = [];
    for (const window of this.windows.values()) {
      if (window.closeTimer !== undefined) {
        globalThis.clearTimeout(window.closeTimer);
        window.closeTimer = undefined;
      }
    }
    this.layer.replaceChildren();
    this.windows.clear();
    releaseDetached();
  }

  /**
   * While the Infinity Browser app owns browser windows, the WM must not draw
   * them as separate windows too.  Deactivating rebuilds the normal list.
   */
  setBrowserAppActive(active: boolean): void {
    if (this.browserAppActive === active) return;
    this.browserAppActive = active;
    if (active) {
      for (const [key, window] of [...this.windows]) {
        if (window.kind !== "browser") continue;
        this.blurWindow(window);
        window.el.remove();
        releaseFor(window.el);
        this.windows.delete(key);
        if (this.focusedKey === key) {
          this.focusedKey = undefined;
          this.scheduleFocusRestore();
        }
      }
    }
    this.reconcile();
    this.applyLayout();
    this.onWindowsChange();
  }

  private appList(): readonly ClientWindowLike[] {
    return this.domicile.windows.list ?? [];
  }

  private browserList(): readonly BrowserWindowLike[] {
    return this.domicile.browser.windows ?? [];
  }

  keyForApp(appId: string | undefined): string | undefined {
    if (appId === undefined) return undefined;
    if (this.windows.has(`app:${appId}`)) return `app:${appId}`;
    if (this.windows.has(`popup:${appId}`)) return `popup:${appId}`;
    return undefined;
  }

  keyForBrowser(id: string): string {
    return `browser:${id}`;
  }

  /** Rebuild the managed set from the compositor's lists. */
  reconcile(): void {
    const apps = this.appList();
    const topLevels = apps.filter((window) => window.parent === undefined);
    const popups = apps.filter((window) => window.parent !== undefined);
    const seen = new Set<string>();
    for (const source of topLevels) {
      const key = `app:${source.appId}`;
      seen.add(key);
      const known = this.windows.get(key);
      if (known === undefined) {
        this.createAppWindow(source);
      } else {
        known.title = source.title;
        known.desktopId = source.desktopId ?? known.desktopId;
        known.urgent = source.urgent === true;
        known.dialog = source.dialog === true;
        known.clientFrame = source.clientFrame === true;
        if (source.minWidth !== undefined) known.minWidth = source.minWidth;
        if (source.minHeight !== undefined) known.minHeight = source.minHeight;
        known.maxWidth = source.maxWidth;
        known.maxHeight = source.maxHeight;
        this.paintSurfaceCursor(known.surface, source);
        this.paintTitle(known);
      }
    }

    for (const source of popups) {
      const key = `popup:${source.appId}`;
      seen.add(key);
      const known = this.windows.get(key);
      if (known === undefined) {
        this.createPopup(source);
      } else {
        known.popupX = source.x ?? known.popupX;
        known.popupY = source.y ?? known.popupY;
        known.width = Math.max(1, Math.round(source.width));
        known.height = Math.max(1, Math.round(source.height));
        known.title = source.title;
        this.paintSurfaceCursor(known.surface, source);
      }
    }

    for (const source of this.browserList()) {
      if (this.browserAppActive) continue;
      const key = this.keyForBrowser(source.id);
      seen.add(key);
      const known = this.windows.get(key);
      if (known === undefined) {
        this.createBrowserWindow(source);
      } else {
        known.title = source.title || source.url;
        this.paintTitle(known);
      }
    }

    for (const [key, window] of this.windows) {
      // Shell windows have no compositor counterpart, so they can never be in
      // `seen`.  Pruning them here used to close every Files/Fractalis/Notes
      // window whenever any client window or browser tab changed.
      if (window.kind === "shell") continue;
      if (!seen.has(key)) this.dismissWindow(key, window);
    }

    const compositorKey = this.keyForApp(this.domicile.windows.focused);
    if (compositorKey !== undefined) {
      const window = this.windows.get(compositorKey);
      if (window !== undefined && !window.minimized) {
        if (!window.pinned && window.workspace !== this.activeWorkspace) {
          this.activeWorkspace = window.workspace;
          this.scrollX = 0;
        }
        this.focusedKey = compositorKey;
      }
    }
    this.applyLayout();
    this.onWindowsChange();
  }

  private createAppWindow(source: ClientWindowLike): void {
    const key = `app:${source.appId}`;
    const rule = this.ruleFor(source.desktopId);
    const display = this.displayAtPoint(this.lastPointerX, this.lastPointerY) ?? this.primaryDisplay();
    const area = this.workAreaFor(display);
    const width = clamp(
      Math.round(source.width > 80 ? source.width : 960),
      MIN_WIDTH,
      Math.max(MIN_WIDTH, area.width - 24),
    );
    const height = clamp(
      Math.round(source.height > 80 ? source.height : 640),
      MIN_HEIGHT,
      Math.max(MIN_HEIGHT, area.height - 24),
    );
    const offset = (this.cascade++ % 8) * 26;
    const x = clamp(
      Math.round(area.x + (area.width - width) / 2) + offset,
      area.x,
      Math.max(area.x, area.x + area.width - width),
    );
    const y = clamp(
      Math.round(area.y + (area.height - height) / 2) + offset,
      area.y,
      Math.max(area.y, area.y + area.height - height),
    );
    const window = this.makeWindow({
      key,
      kind: "app",
      appId: source.appId,
      title: source.title || this.t("app.desktop"),
      desktopId: source.desktopId ?? "",
      workspace: rule?.workspace ?? this.activeWorkspace,
      display: display?.name,
      x,
      y,
      width,
      height,
      dialog: source.dialog === true,
      clientFrame: source.clientFrame === true,
      minWidth: Math.max(MIN_WIDTH, source.minWidth ?? 0),
      minHeight: Math.max(MIN_HEIGHT, source.minHeight ?? 0),
      maxWidth: source.maxWidth,
      maxHeight: source.maxHeight,
      urgent: source.urgent === true,
    });
    this.paintSurfaceCursor(window.surface, source);
    this.windows.set(key, window);
    this.layer.append(window.el);
    this.bringToFront(window, false);
    this.paintTitle(window);
    this.playOpen(window);
    if (rule?.floating === true) window.floating = true;
    if (rule?.alwaysOnTop === true) {
      window.alwaysOnTop = true;
      window.el.classList.add("always-on-top");
      window.z = ++this.zCounter;
      window.el.style.zIndex = String(window.z);
    }
    if (rule?.noTitlebar === true) window.el.classList.add("no-titlebar");
    // Rules persist per-app geometry.  A saved rectangle can point at a
    // monitor that was disconnected or shrunk since it was written, so fold
    // the rule into the work area before it becomes the normal/restore box.
    // When the rule also names coordinates, keep it on that monitor instead
    // of pulling it back to the display under the pointer.
    const ruleBox = {
      x: rule?.x ?? x,
      y: rule?.y ?? y,
      width: rule?.width ?? width,
      height: rule?.height ?? height,
    };
    const ruleDisplay =
      rule?.x !== undefined || rule?.y !== undefined
        ? displayForBox(this.displays(), ruleBox)
        : undefined;
    const targetDisplay = ruleDisplay ?? display;
    const normal = fitBoxToWorkArea(
      ruleBox,
      this.workAreaFor(targetDisplay),
      window.minWidth,
      window.minHeight,
    );
    if (targetDisplay !== undefined) window.display = targetDisplay.name;
    window.x = normal.x;
    window.y = normal.y;
    window.width = normal.width;
    window.height = normal.height;
    if (rule?.opacity !== undefined) window.el.style.opacity = String(rule.opacity);
    if (rule?.radius !== undefined) window.el.style.borderRadius = `${rule.radius}px`;
    if (rule?.borderColor !== undefined) window.el.style.borderColor = rule.borderColor;
    if (rule?.titlebarColor !== undefined && window.titlebar !== undefined) {
      window.titlebar.style.background = rule.titlebarColor;
    }
    this.applyAppCode(window, rule);
    if (rule?.maximized === true) {
      window.restore = normal;
      window.maximized = true;
    }
    if (rule?.fullscreen === true) {
      window.restore = normal;
      window.fullscreen = true;
      window.el.classList.add("fullscreen");
    }
  }

  openShellWindow(options: {
    key: string;
    title: string;
    width?: number;
    height?: number;
    content: HTMLElement;
    onBeforeClose?: () => boolean | Promise<boolean>;
    onClose?: () => void;
  }): void {
    if (this.windows.has(options.key)) {
      this.focus(options.key);
      return;
    }
    const area = this.workAreaFor(this.displayAtPoint(this.lastPointerX, this.lastPointerY));
    const width = clamp(options.width ?? 980, MIN_WIDTH, Math.max(MIN_WIDTH, area.width - 24));
    const height = clamp(options.height ?? 640, MIN_HEIGHT, Math.max(MIN_HEIGHT, area.height - 24));
    const x = Math.round(area.x + (area.width - width) / 2);
    const y = Math.round(area.y + (area.height - height) / 2);
    const desktopId = shellDesktopId(options.key);
    const rule = this.ruleFor(desktopId);
    const window = this.makeWindow({
      key: options.key,
      kind: "shell",
      title: options.title,
      // Shell windows are first-party apps; the key names the desktop entry so
      // the titlebar can paint the same icon as the launcher instead of a
      // letter placeholder. Unknown keys fall back to the letter icon.
      desktopId,
      workspace: rule?.workspace ?? this.activeWorkspace,
      display: this.displayAtPoint(this.lastPointerX, this.lastPointerY)?.name,
      x,
      y,
      width,
      height,
      dialog: false,
      clientFrame: true,
      minWidth: 480,
      minHeight: 320,
      urgent: false,
      onBeforeClose: options.onBeforeClose,
      onClose: options.onClose,
    });
    window.surface.append(options.content);
    // Shell-owned windows (Infinity Play is one) honour the window-state
    // Application rules, so the default fullscreen and a user's
    // fullscreen:false override both take effect.
    const normal = { x, y, width, height };
    if (rule?.floating === true) window.floating = true;
    if (rule?.noTitlebar === true) window.el.classList.add("no-titlebar");
    if (rule?.maximized === true) {
      window.restore = normal;
      window.maximized = true;
    }
    if (rule?.fullscreen === true) {
      window.restore = normal;
      window.fullscreen = true;
      window.el.classList.add("fullscreen");
    }
    const raise = (): void => {
      if (this.focusedKey !== options.key) this.focus(options.key);
    };
    for (const guest of window.surface.querySelectorAll<HTMLElement>("webview")) {
      guest.addEventListener("domicile-guest-focus", raise);
      guest.addEventListener("focusin", raise);
      if (this.onWebviewDialog !== undefined) {
        guest.addEventListener("domicile-dialog", (event) => this.onWebviewDialog?.(event));
      }
    }
    this.windows.set(options.key, window);
    this.layer.append(window.el);
    // Focus the new window after it is in the map, so app/browser shortcuts and
    // the dock see it as active.  The old code only raised it, leaving
    // `focusedKey` undefined until the user clicked inside.
    this.focus(options.key);
    this.playOpen(window);
  }

  private createBrowserWindow(source: BrowserWindowLike): void {
    const key = this.keyForBrowser(source.id);
    const display = this.displayAtPoint(this.lastPointerX, this.lastPointerY) ?? this.primaryDisplay();
    const area = this.workAreaFor(display);
    const width = clamp(Math.round(area.width * 0.66), 520, Math.max(520, area.width - 24));
    const height = clamp(Math.round(area.height * 0.7), 320, Math.max(320, area.height - 24));
    const offset = (this.cascade++ % 8) * 26;
    const window = this.makeWindow({
      key,
      kind: "browser",
      browserId: source.id,
      title: source.title || source.url,
      desktopId: "browser",
      workspace: this.activeWorkspace,
      display: display?.name,
      x: clamp(area.x + Math.round((area.width - width) / 2) + offset, area.x, area.x + area.width - width),
      y: clamp(area.y + Math.round((area.height - height) / 2) + offset, area.y, area.y + area.height - height),
      width,
      height,
      dialog: false,
      clientFrame: false,
      minWidth: MIN_WIDTH,
      minHeight: MIN_HEIGHT,
      urgent: false,
    });
    this.windows.set(key, window);
    this.layer.append(window.el);
    this.bringToFront(window, false);
    this.paintTitle(window);
    this.playOpen(window);
  }

  private createPopup(source: ClientWindowLike): void {
    const key = `popup:${source.appId}`;
    const parentKey = this.keyForApp(source.parent);
    const width = Math.max(1, Math.round(source.width));
    const height = Math.max(1, Math.round(source.height));
    const popup = h("div", { class: "window popup", dataset: { key, kind: "popup" } });
    const surface = h("app", {
      class: "window-surface",
      attrs: { "app-id": source.appId },
    });
    this.paintSurfaceCursor(surface, source);
    popup.append(surface);
    const window: ManagedWindow = {
      key,
      kind: "popup",
      appId: source.appId,
      parentKey,
      popupX: source.x ?? 0,
      popupY: source.y ?? 0,
      title: source.title,
      desktopId: source.desktopId ?? "",
      workspace: parentKey === undefined ? this.activeWorkspace : (this.windows.get(parentKey)?.workspace ?? this.activeWorkspace),
      display: parentKey === undefined ? undefined : this.windows.get(parentKey)?.display,
      pinned: parentKey === undefined ? false : (this.windows.get(parentKey)?.pinned ?? false),
      x: 0,
      y: 0,
      width,
      height,
      maximized: false,
      minimized: false,
      snap: null,
      z: this.zCounter++,
      urgent: false,
      dialog: false,
      clientFrame: true,
      minWidth: 1,
      minHeight: 1,
      el: popup,
      surface,
      body: popup,
      fullscreen: false,
      floating: true,
    };
    this.windows.set(key, window);
    this.layer.append(popup);
    this.paintTitle(window);
  }

  /**
   * Show the cursor a native client asked for over its `<app>` surface.
   * Domicile 1.4 reports the client's named cursor and any image it drew in
   * `windows.list`; without applying them the engine falls back to the
   * shell's inherited cursor over every native window.
   */
  private paintSurfaceCursor(surface: HTMLElement, source: ClientWindowLike): void {
    const cursor =
      source.cursorImage !== undefined &&
      source.cursorImage !== null &&
      source.cursorImage !== ""
        ? source.cursorImage
        : (source.cursor ?? "");
    if (surface.style.cursor !== cursor) surface.style.cursor = cursor;
  }

  private makeWindow(init: {
    key: string;
    kind: ManagedKind;
    appId?: string;
    browserId?: string;
    title: string;
    desktopId: string;
    workspace: number;
    display?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    dialog: boolean;
    clientFrame: boolean;
    minWidth: number;
    minHeight: number;
    maxWidth?: number;
    maxHeight?: number;
    urgent: boolean;
    onBeforeClose?: () => boolean | Promise<boolean>;
    onClose?: () => void;
  }): ManagedWindow {
    const titleText = h("span", { class: "window-title", text: init.title });
    const iconSlot = h("span", { class: "window-appicon" });
    const browserUrl = h("span", { class: "window-url" });
    const close = h("button", {
      class: "window-button close",
      attrs: { "aria-label": this.t("wm.close"), title: this.t("wm.close") },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    });
    const max = h("button", {
      class: "window-button",
      attrs: { "aria-label": this.t("wm.maximize"), title: this.t("wm.maximize") },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>',
    });
    const min = h("button", {
      class: "window-button",
      attrs: { "aria-label": this.t("wm.minimize"), title: this.t("wm.minimize") },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg>',
    });
    this.applyWindowIcon(close, "close");
    this.applyWindowIcon(max, "maximize");
    this.applyWindowIcon(min, "minimize");
    const customLeft = h("span", { class: "window-custom-buttons window-custom-left" });
    const customRight = h("span", { class: "window-custom-buttons window-custom-right" });
    const titlebar = h(
      "div",
      { class: "titlebar" },
      iconSlot,
      titleText,
      init.kind === "browser" ? browserUrl : null,
      customLeft,
      h("span", { class: "window-spacer" }),
      customRight,
      min,
      max,
      close,
    );

    const body = h("div", { class: "window-body" });
    let surface: HTMLElement;
    if (init.kind === "browser" && init.browserId !== undefined) {
      surface = document.createElement("webview");
      surface.setAttribute("window", init.browserId);
      surface.className = "window-surface browser-surface";
    } else if (init.kind === "shell") {
      surface = h("div", {
        class: "window-surface shell-surface",
        attrs: { tabindex: "-1" },
      });
    } else {
      surface = h("app", {
        class: "window-surface",
        attrs: { "app-id": init.appId ?? "" },
      });
    }
    if (
      this.onWebviewDialog !== undefined &&
      surface.tagName.toLowerCase() === "webview"
    ) {
      surface.addEventListener("domicile-dialog", (event) => this.onWebviewDialog?.(event));
    }
    body.append(surface);

    const hit = h("button", {
      class: "window-hit",
      attrs: { "aria-label": this.t("wm.maximize") },
    });

    const settings = this.settings.get();
    const windowDesign =
      settings.windowDesign === "inherit" ? settings.shellDesign : settings.windowDesign;
    const macosButtons =
      windowDesign === "macos"
        ? `macos-buttons-${settings.macosWindowButtonSide}${settings.macosStandardWindowButtons ? " macos-buttons-standard" : ""}`
        : "";
    const element = h(
      "div",
      {
        class: `window ${init.dialog ? "dialog" : ""} titlebar-${settings.titlebarStyle} buttons-${settings.windowButtons} controls-${settings.windowButtonSide} effect-${settings.windowEffect} ${macosButtons}`.trim(),
        dataset: {
          key: init.key,
          kind: init.kind,
          ...(init.appId === undefined ? {} : { appId: init.appId }),
        },
      },
      titlebar,
      body,
      hit,
      ...this.resizeHandles(),
    );

    const window: ManagedWindow = {
      ...init,
      parentKey: undefined,
      popupX: 0,
      popupY: 0,
      pinned: false,
      maximized: false,
      minimized: false,
      fullscreen: false,
      floating: init.dialog,
      snap: null,
      z: this.zCounter++,
      el: element,
      surface,
      body,
      titlebar,
      hit,
      customLeft,
      customRight,
    };

    this.paintTitlebarButtons(window);

    if (window.desktopId !== "" || init.appId !== undefined) {
      this.paintIcon(window);
    } else {
      this.paintLetterIcon(window);
    }
    if (init.kind === "browser") {
      const url = this.browserList().find((item) => item.id === init.browserId)?.url ?? "";
      if (url !== "") browserUrl.textContent = hostOf(url);
      if (browserUrl.textContent === "") browserUrl.remove();
      titlebar.classList.add("browser-titlebar");
    }

    titlebar.addEventListener("pointerdown", (event) => {
      if ((event.target as Element).closest(".window-button, .window-custom-button") !== null) return;
      // The window capture listener already focused this frame.
      this.startDrag(event, window);
    });
    titlebar.addEventListener("dblclick", (event) => {
      if ((event.target as Element).closest(".window-button, .window-custom-button") !== null) return;
      // Tiled windows are layout cells: maximize/minimize gestures belong to
      // the tiling layout, not to the titlebar.
      if (this.settings.get().tilingMode && !window.floating) return;
      if (this.settings.get().doubleClickMaximize) this.toggleMaximize(init.key);
    });
    titlebar.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.onWindowMenu(window, event);
    });
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      this.runWindowAction(init.key, this.settings.get().windowActions.close, "close");
    });
    max.addEventListener("click", (event) => {
      event.stopPropagation();
      this.runWindowAction(init.key, this.settings.get().windowActions.maximize, "maximize");
    });
    min.addEventListener("click", (event) => {
      event.stopPropagation();
      this.runWindowAction(init.key, this.settings.get().windowActions.minimize, "minimize");
    });
    hit.addEventListener("click", (event) => {
      event.stopPropagation();
      this.overview = false;
      this.setOverview(false);
      this.focus(init.key);
    });
    element.addEventListener(
      "pointerdown",
      () => {
        // A press inside the focused window only needs the compositor's
        // keyboard hand-off.  Re-running focus()/bringToFront()/applyLayout()
        // for every click caused a full window relayout plus a bounds report
        // for all windows on each pointerdown.
        if (
          this.focusedKey === init.key &&
          !window.minimized &&
          window.pendingClose !== true &&
          (window.pinned || window.workspace === this.activeWorkspace)
        ) {
          this.focusClient(window);
          return;
        }
        this.focus(init.key);
      },
      { capture: true },
    );
    element.addEventListener("pointerenter", () => {
      if (this.settings.get().focusFollowsMouse && this.focusedKey !== init.key) {
        this.focus(init.key);
      }
    });

    for (const handle of element.querySelectorAll<HTMLElement>("[data-resize]")) {
      handle.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.focus(init.key);
        this.startResize(event, window, handle.dataset.resize ?? "se");
      });
    }

    // Pointer events inside a <webview> guest do not reach the shell DOM.
    // Its focus event is the reliable moment to raise the host window.
    const raise = (): void => {
      if (this.focusedKey !== init.key) this.focus(init.key);
    };
    for (const guest of element.querySelectorAll<HTMLElement>("webview")) {
      guest.addEventListener("domicile-guest-focus", raise);
      guest.addEventListener("focusin", raise);
    }

    return window;
  }

  private resizeHandles(): HTMLElement[] {
    const sides = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
    return sides.map((side) =>
      h("div", { class: `resize-handle resize-${side}`, dataset: { resize: side } }),
    );
  }

  refreshTitlebarButtons(): void {
    for (const window of this.windows.values()) this.paintTitlebarButtons(window);
  }

  refreshWindowChrome(): void {
    const settings = this.settings.get();
    for (const window of this.windows.values()) {
      if (window.kind === "popup" || window.titlebar === undefined) continue;
      for (const name of [...window.el.classList]) {
        if (
          name.startsWith("titlebar-") ||
          name.startsWith("buttons-") ||
          name.startsWith("controls-") ||
          name.startsWith("effect-") ||
          name.startsWith("macos-buttons-")
        ) {
          window.el.classList.remove(name);
        }
      }
      const windowDesign =
        settings.windowDesign === "inherit" ? settings.shellDesign : settings.windowDesign;
      window.el.classList.add(
        `titlebar-${settings.titlebarStyle}`,
        `buttons-${settings.windowButtons}`,
        `controls-${settings.windowButtonSide}`,
        `effect-${settings.windowEffect}`,
      );
      if (windowDesign === "macos") {
        window.el.classList.add(`macos-buttons-${settings.macosWindowButtonSide}`);
        if (settings.macosStandardWindowButtons) {
          window.el.classList.add("macos-buttons-standard");
        }
      }
      const close = window.titlebar.querySelector<HTMLElement>(".window-button.close");
      const buttons = window.titlebar.querySelectorAll<HTMLElement>(".window-button");
      const minimize = buttons[0];
      const maximize = buttons[1];
      if (close !== null) this.applyWindowIcon(close, "close");
      if (maximize !== undefined) this.applyWindowIcon(maximize, "maximize");
      if (minimize !== undefined) this.applyWindowIcon(minimize, "minimize");
    }
  }

  private paintTitlebarButtons(window: ManagedWindow): void {
    const left = window.customLeft;
    const right = window.customRight;
    if (left === undefined || right === undefined) return;
    left.replaceChildren();
    right.replaceChildren();
    for (const button of this.settings.get().titlebarButtons) {
      const label = this.titlebarButtonLabel(button);
      const element = h("button", {
        class: "window-custom-button",
        attrs: {
          type: "button",
          title: label,
          "aria-label": label,
          "data-action": button.action,
        },
        on: {
          click: (event) => {
            event.stopPropagation();
            this.focus(window.key);
            this.runTitlebarButton(window, button);
          },
        },
      }) as HTMLButtonElement;
      if (button.action === "pin" && window.pinned) element.classList.add("is-active");
      element.append(shellIcon(button.icon, 15, this.titlebarButtonFallbackIcon(button.action)));
      (button.side === "left" ? left : right).append(element);
    }
  }

  private titlebarButtonLabel(button: TitlebarButton): string {
    const label = button.label.trim();
    if (label !== "") return label;
    const labels: Record<TitlebarButton["action"], { ru: string; en: string }> = {
      pin: { ru: "Закрепить поверх окон", en: "Always on top" },
      fullscreen: { ru: "Полный экран", en: "Fullscreen" },
      maximize: { ru: "Развернуть", en: "Maximize" },
      minimize: { ru: "Свернуть", en: "Minimize" },
      close: { ru: "Закрыть", en: "Close" },
      "tile-left": { ru: "Прикрепить влево", en: "Snap left" },
      "tile-right": { ru: "Прикрепить вправо", en: "Snap right" },
      center: { ru: "Центрировать", en: "Center" },
      "workspace-1": { ru: "На рабочий стол 1", en: "Workspace 1" },
      "workspace-2": { ru: "На рабочий стол 2", en: "Workspace 2" },
      "workspace-3": { ru: "На рабочий стол 3", en: "Workspace 3" },
      "workspace-4": { ru: "На рабочий стол 4", en: "Workspace 4" },
      custom: { ru: "Своя кнопка", en: "Custom button" },
    };
    const entry = labels[button.action];
    return this.settings.get().language === "ru" ? entry.ru : entry.en;
  }

  private titlebarButtonFallbackIcon(action: TitlebarButton["action"]): string {
    switch (action) {
      case "pin":
        return "pin";
      case "fullscreen":
      case "maximize":
        return "maximize";
      case "minimize":
        return "minus";
      case "close":
        return "close";
      case "tile-left":
      case "tile-right":
      case "center":
        return "grid";
      case "custom":
        return "settings";
      default:
        return "layers";
    }
  }

  private runTitlebarButton(window: ManagedWindow, button: TitlebarButton): void {
    switch (button.action) {
      case "pin":
        this.togglePin(window.key);
        return;
      case "fullscreen":
        this.toggleFullscreen(window.key);
        return;
      case "maximize":
        this.toggleMaximize(window.key);
        return;
      case "minimize":
        this.minimize(window.key);
        return;
      case "close":
        this.close(window.key);
        return;
      case "tile-left":
        this.snapWindow(window.key, "left");
        return;
      case "tile-right":
        this.snapWindow(window.key, "right");
        return;
      case "center":
        this.centerWindow(window.key);
        return;
      case "custom":
        this.onTitlebarScript?.(button, window);
        return;
      default: {
        const workspace = Number(button.action.slice("workspace-".length));
        if (Number.isFinite(workspace)) this.moveToWorkspace(window.key, workspace);
      }
    }
  }

  private applyWindowIcon(
    button: HTMLElement,
    key: "close" | "minimize" | "maximize",
  ): void {
    const custom = this.settings.get().windowIcons[key].trim();
    if (custom === "") {
      button.replaceChildren(icon(key === "close" ? "close" : key === "minimize" ? "minus" : "maximize", 14));
      return;
    }
    if (/^(https?:\/\/|data:|\/)/i.test(custom)) {
      button.replaceChildren(h("img", { attrs: { src: custom, alt: "" } }));
    } else {
      button.replaceChildren(icon(custom, 14));
    }
  }

  private paintTitle(window: ManagedWindow): void {
    const title = window.el.querySelector<HTMLElement>(".window-title");
    if (title !== null) title.textContent = window.title || this.t("app.desktop");
    window.el.classList.toggle("urgent", window.urgent);
    if (window.kind === "browser") {
      const url = window.el.querySelector<HTMLElement>(".window-url");
      if (url !== null) {
        const source = this.browserList().find((item) => item.id === window.browserId);
        const text = source === undefined ? "" : hostOf(source.url);
        url.textContent = text;
        url.style.display = text === "" ? "none" : "";
      }
    }
  }

  private paintIcon(window: ManagedWindow): void {
    const slot = window.el.querySelector<HTMLElement>(".window-appicon");
    if (slot === null) return;
    const app = this.catalog.findForManagedWindow(window);
    if (app?.iconUrl !== undefined) {
      slot.replaceChildren(h("img", { attrs: { src: app.iconUrl, alt: "" } }));
    } else if (app !== undefined) {
      slot.replaceChildren(
        h("span", {
          class: "letter-icon",
          text: app.name.slice(0, 1).toUpperCase(),
          style: { background: `hsl(${hashHue(app.name)} 55% 45%)` },
        }),
      );
      void this.catalog.iconFor(app).then((url) => {
        if (url !== undefined) slot.replaceChildren(h("img", { attrs: { src: url, alt: "" } }));
      });
    } else {
      this.paintLetterIcon(window);
    }
  }

  private paintLetterIcon(window: ManagedWindow): void {
    const slot = window.el.querySelector<HTMLElement>(".window-appicon");
    if (slot === null) return;
    const name = window.title || window.desktopId || "I";
    slot.replaceChildren(
      h("span", {
        class: "letter-icon",
        text: name.slice(0, 1).toUpperCase(),
        style: { background: `hsl(${hashHue(name)} 55% 45%)` },
      }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Geometry                                                          */
  /* ---------------------------------------------------------------- */

  primaryDisplay(): DisplayLike | undefined {
    return this.domicile.displays.list?.[0];
  }

  private displays(): readonly DisplayLike[] {
    return this.domicile.displays.list ?? [];
  }

  /** The compositor's displays, for a shell that draws per-monitor chrome. */
  displayList(): readonly DisplayLike[] {
    return this.displays();
  }

  private displayByName(name: string | undefined): DisplayLike | undefined {
    if (name === undefined) return undefined;
    return this.displays().find((display) => display.name === name);
  }

  /** The monitor under a shell coordinate, else the nearest one. */
  displayAtPoint(x: number, y: number): DisplayLike | undefined {
    const displays = this.displays();
    return displayAt(displays, x, y) ?? nearestDisplay(displays, x, y);
  }

  /** The monitor a window belongs to, by its centre/overlap. */
  displayForWindow(window: Pick<ManagedWindow, "x" | "y" | "width" | "height" | "display">): DisplayLike | undefined {
    const displays = this.displays();
    const byGeometry = displayForBox(displays, {
      x: window.x,
      y: window.y,
      width: window.width,
      height: window.height,
    });
    return byGeometry ?? this.displayByName(window.display) ?? this.primaryDisplay();
  }

  /** The focused window's monitor, else the monitor under the pointer. */
  activeDisplay(): DisplayLike | undefined {
    const focused = this.focusedKey === undefined ? undefined : this.windows.get(this.focusedKey);
    if (focused !== undefined) return this.displayForWindow(focused);
    return this.displayAtPoint(this.lastPointerX, this.lastPointerY) ?? this.primaryDisplay();
  }

  /** The work area under a screen point, used to anchor menus and popovers. */
  workAreaAt(x: number, y: number): Box {
    return this.workAreaFor(this.displayAtPoint(x, y));
  }

  /**
   * Clamp a popup, context menu or dialog rectangle into the work area under
   * an anchor.  Menus may apply only the returned x/y; popups whose content
   * can shrink may also apply width/height.  Negative monitor coordinates and
   * fractional scale are handled by the work-area edges, not the viewport.
   */
  clampPopup(box: Box, anchor?: { x: number; y: number }): Box {
    const point =
      anchor ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const display =
      (anchor === undefined ? undefined : this.displayAtPoint(anchor.x, anchor.y)) ??
      displayForBox(this.displays(), box) ??
      this.displayAtPoint(point.x, point.y) ??
      this.primaryDisplay();
    return fitBoxToWorkArea(box, this.workAreaFor(display));
  }

  /**
   * A managed window's geometry and state, ready for session persistence.
   * Popups are never persisted: their compositor parent recreates them.
   */
  windowState(key: string): WindowSessionState | undefined {
    const window = this.windows.get(key);
    if (window === undefined || window.kind === "popup") return undefined;
    return {
      key,
      x: window.x,
      y: window.y,
      width: window.width,
      height: window.height,
      display: window.display,
      workspace: window.workspace,
      pinned: window.pinned,
      minimized: window.minimized,
      // While fullscreen, maximize/snap describe the state to return to.
      maximized: window.fullscreen
        ? window.preFullscreen?.maximized ?? window.maximized
        : window.maximized,
      fullscreen: window.fullscreen,
      snap: window.fullscreen
        ? window.preFullscreen?.snap ?? null
        : window.snap,
      restore: window.restore === undefined ? undefined : { ...window.restore },
    };
  }

  /**
   * Put a persisted window back on a connected monitor.  The caller stores
   * `windowState()` in its session data and calls this after
   * `openShellWindow()` or `reconcile()` created the frame.  A false return
   * means the window is not managed yet: retry on the next `change` event.
   */
  restoreWindowState(state: WindowSessionState): boolean {
    const window = this.windows.get(state.key);
    if (window === undefined || window.kind === "popup") return false;
    const display =
      this.displayByName(state.display) ??
      displayForBox(this.displays(), {
        x: state.x,
        y: state.y,
        width: state.width,
        height: state.height,
      }) ??
      this.primaryDisplay();
    const area = this.workAreaFor(display);
    const savedBox =
      state.maximized === true ||
      state.fullscreen === true ||
      (state.snap ?? null) !== null
        ? state.restore ?? state
        : state;
    const normal = fitBoxToWorkArea(
      savedBox,
      area,
      window.minWidth,
      window.minHeight,
    );
    if (display !== undefined) window.display = display.name;
    if (state.workspace !== undefined && Number.isFinite(state.workspace)) {
      const limit = Math.max(
        1,
        Math.min(9, Math.round(this.settings.get().workspaces)),
      );
      window.workspace = clamp(Math.round(state.workspace), 1, limit);
    }
    const pinnedChanged =
      state.pinned !== undefined && window.pinned !== state.pinned;
    if (state.pinned !== undefined) window.pinned = state.pinned;
    window.x = normal.x;
    window.y = normal.y;
    window.width = normal.width;
    window.height = normal.height;
    window.minimized = state.minimized === true;
    const fullscreen = state.fullscreen === true;
    const snap = state.snap ?? null;
    window.fullscreen = fullscreen;
    window.maximized = fullscreen ? false : state.maximized === true;
    window.snap = fullscreen || window.maximized ? null : snap;
    window.preFullscreen = fullscreen
      ? { maximized: state.maximized === true, snap }
      : undefined;
    const keepRestore =
      fullscreen || window.maximized || window.snap !== null;
    window.restore = keepRestore ? normal : undefined;
    window.el.classList.toggle("fullscreen", window.fullscreen);
    if (window.snap !== null) this.applySnap(window, window.snap, display);
    else this.applyLayout();
    if (pinnedChanged) this.refreshTitlebarButtons();
    this.onWindowsChange();
    return true;
  }

  /** The normal floating rectangle, fitted to the window's work area. */
  private normalBox(window: ManagedWindow, area?: Box): Box {
    const target = area ?? this.workAreaFor(this.displayForWindow(window));
    if (window.restore !== undefined) {
      return fitBoxToWorkArea(
        window.restore,
        target,
        window.minWidth,
        window.minHeight,
      );
    }
    const width = Math.max(
      window.minWidth,
      Math.round(target.width * 0.66),
    );
    const height = Math.max(
      window.minHeight,
      Math.round(target.height * 0.7),
    );
    return fitBoxToWorkArea(
      {
        x: Math.round(target.x + (target.width - width) / 2),
        y: Math.round(target.y + (target.height - height) / 2),
        width,
        height,
      },
      target,
      window.minWidth,
      window.minHeight,
    );
  }

  private dockDisplay(): DisplayLike | undefined {
    return this.settings.get().dockScope === "active"
      ? this.activeDisplay()
      : this.primaryDisplay();
  }

  private ruleFor(desktopId: string | undefined): AppRule | undefined {
    if (desktopId === undefined || desktopId === "") return undefined;
    const rules = this.settings.get().appRules;
    const wanted = desktopId.replace(/\.desktop$/i, "").toLowerCase();
    for (const [key, rule] of Object.entries(rules)) {
      if (key === "*") return rule;
      if (key.replace(/\.desktop$/i, "").toLowerCase() === wanted) return rule;
    }
    return undefined;
  }

  screenArea(display?: DisplayLike): Box {
    const target = display ?? this.primaryDisplay();
    return target === undefined
      ? { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }
      : { x: target.x, y: target.y, width: target.width, height: target.height };
  }

  virtualBounds(): Box {
    return displayBounds(this.displays(), {
      x: 0,
      y: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    });
  }

  panelHeight(): number {
    if (this.settings.get().shellDesign === "minimal-ring") return 0;
    return this.settings.get().panelHeight;
  }

  titlebarHeight(): number {
    return this.settings.get().titlebarHeight;
  }

  dockHeight(): number {
    const settings = this.settings.get();
    if (settings.shellDesign === "minimal-ring") return 0;
    return settings.dock === "bottom" ? settings.dockSize + 28 : 0;
  }

  /** The display edge a rendered dock rectangle is attached to. */
  private dockEdge(dock: Box, area: Box): PanelPosition {
    if (dock.width >= area.width * 0.8 || dock.width > dock.height * 2) {
      return dock.y + dock.height / 2 > area.y + area.height / 2 ? "bottom" : "top";
    }
    if (dock.height >= area.height * 0.8 || dock.height > dock.width * 2) {
      return dock.x + dock.width / 2 > area.x + area.width / 2 ? "right" : "left";
    }
    const edges: [PanelPosition, number][] = [
      ["left", dock.x - area.x],
      ["right", area.x + area.width - (dock.x + dock.width)],
      ["top", dock.y - area.y],
      ["bottom", area.y + area.height - (dock.y + dock.height)],
    ];
    edges.sort((first, second) => first[1] - second[1]);
    return edges[0]?.[0] ?? "bottom";
  }

  /**
   * Build the work area from the panel/dock rectangles the shell actually
   * rendered. Unlike the settings fallback this accounts for pack-specific
   * geometry (a 188 px Atelier rail, a 48 px Windows 11 taskbar, a 28 px macOS
   * menu bar) and for the real dock offset/height instead of a stored guess.
   */
  private measuredWorkArea(
    area: Box,
    settings: Settings,
    panelPosition: PanelPosition,
    chrome: WorkAreaChrome,
    reserve: { panel: boolean; dock: boolean },
  ): Box | null {
    const isRect = (rect: Box | null | undefined): rect is Box =>
      rect !== null &&
      rect !== undefined &&
      Number.isFinite(rect.x) &&
      Number.isFinite(rect.y) &&
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height) &&
      rect.width > 0 &&
      rect.height > 0;

    let panel: Box | undefined;
    if (reserve.panel && chrome.panel !== undefined) {
      if (!isRect(chrome.panel)) return null;
      panel = chrome.panel;
    }
    let dock: Box | undefined;
    if (reserve.dock && chrome.dock !== undefined) {
      if (!isRect(chrome.dock)) return null;
      dock = chrome.dock;
    }

    const gaps = Math.max(0, settings.gaps);
    let left = area.x + gaps;
    let top = area.y + gaps;
    let right = area.x + area.width - gaps;
    let bottom = area.y + area.height - gaps;
    if (panel !== undefined) {
      switch (panelPosition) {
        case "left":
          left = Math.max(left, panel.x + panel.width + gaps);
          break;
        case "right":
          right = Math.min(right, panel.x - gaps);
          break;
        case "top":
          top = Math.max(top, panel.y + panel.height + gaps);
          break;
        case "bottom":
          bottom = Math.min(bottom, panel.y - gaps);
          break;
      }
    }
    if (dock !== undefined) {
      // The shell only reports a dock for the display that owns it, so the
      // dock scope is already encoded in the rectangle. Infer the edge from
      // the painted box: packs may move the dock even when the setting says
      // bottom or left.
      switch (this.dockEdge(dock, area)) {
        case "left":
          left = Math.max(left, dock.x + dock.width + gaps);
          break;
        case "right":
          right = Math.min(right, dock.x - gaps);
          break;
        case "top":
          top = Math.max(top, dock.y + dock.height + gaps);
          break;
        case "bottom":
          bottom = Math.min(bottom, dock.y - gaps);
          break;
      }
    }
    return {
      x: left,
      y: top,
      width: Math.max(320, right - left),
      height: Math.max(220, bottom - top),
    };
  }

  workAreaFor(display?: DisplayLike): Box {
    const area = this.screenArea(display);
    const override = this.workAreaOverride?.(display);
    if (override !== null && override !== undefined) return override;
    const settings = this.settings.get();
    const panelPosition = effectivePanelPosition(settings);
    const side = panelPosition === "left" || panelPosition === "right";
    const minimal = settings.shellDesign === "minimal-ring";
    const panelDesign =
      settings.panelDesign === "inherit" ? settings.shellDesign : settings.panelDesign;
    const focused =
      this.focusedKey === undefined ? undefined : this.windows.get(this.focusedKey);
    const focusedMax =
      focused !== undefined &&
      focused.minimized !== true &&
      (focused.maximized === true || focused.fullscreen === true);
    const panelAutoHide =
      settings.panelAutoHide || (panelDesign === "windows11" && settings.dockAutoHide);
    const panelSmartHide =
      (settings.panelSmartHide ||
        (panelDesign === "windows11" && settings.dockSmartHide)) &&
      focusedMax;
    const dockSmartHide = settings.dockSmartHide && focusedMax;
    const chrome = this.workAreaChrome?.(display);
    if (chrome !== null && chrome !== undefined) {
      const measured = this.measuredWorkArea(area, settings, panelPosition, chrome, {
        panel: !panelAutoHide && !panelSmartHide,
        dock: !settings.dockAutoHide && !dockSmartHide,
      });
      if (measured !== null) return measured;
    }
    const reservePanel = !panelAutoHide && !panelSmartHide;
    const sideWidth =
      side && !minimal && reservePanel ? settings.panelSideWidth + settings.gaps : 0;
    const top =
      panelPosition === "top" && reservePanel
        ? this.panelHeight() + settings.gaps
        : settings.gaps;
    const dockHere =
      settings.dock === "bottom" &&
      !settings.dockAutoHide &&
      !dockSmartHide &&
      (settings.dockScope === "all" ||
        display === undefined ||
        display.name === this.dockDisplay()?.name);
    const bottom = dockHere
      ? this.dockHeight() + settings.dockOffset + settings.gaps
      : panelPosition === "bottom" && reservePanel
        ? this.panelHeight() + settings.gaps
        : settings.gaps;
    return {
      x: area.x + settings.gaps + (panelPosition === "left" ? sideWidth : 0),
      y: area.y + top,
      width: Math.max(
        320,
        area.width - settings.gaps * 2 - (side ? sideWidth : 0),
      ),
      height: Math.max(220, area.height - top - bottom),
    };
  }

  workArea(): Box {
    return this.workAreaFor(this.dockDisplay() ?? this.primaryDisplay());
  }

  /** Re-fit every window after a monitor layout or resolution change. */
  private reconcileDisplays(): void {
    const displays = this.displays();
    if (displays.length === 0) return;
    const primary = this.primaryDisplay();
    for (const window of this.windows.values()) {
      if (window.kind === "popup") continue;
      const display = this.displayForWindow(window) ?? primary;
      if (display === undefined) continue;
      window.display = display.name;
      const area = this.workAreaFor(display);
      // Saved normal bounds and the pre-tiling box are restored later, so
      // they must follow the monitor too, not only the visible rectangle.
      if (window.preTile !== undefined) {
        window.preTile = fitBoxToWorkArea(
          window.preTile,
          area,
          window.minWidth,
          window.minHeight,
        );
      }
      if (window.restore !== undefined) {
        window.restore = fitBoxToWorkArea(
          window.restore,
          area,
          window.minWidth,
          window.minHeight,
        );
      }
      if (window.maximized || window.fullscreen) continue;
      const fitted = fitBoxToWorkArea(
        window,
        area,
        window.minWidth,
        window.minHeight,
      );
      window.x = fitted.x;
      window.y = fitted.y;
      window.width = fitted.width;
      window.height = fitted.height;
    }
  }

  private tileBoxes(count: number, area: Box, settings: Settings): Box[] {
    if (count <= 0) return [];
    const gap = settings.gaps;
    if (settings.tilingLayout === "dwindle") {
      const boxes: Box[] = [];
      let free: Box = { ...area };
      for (let index = 0; index < count; index += 1) {
        if (index === count - 1) {
          boxes.push(free);
          break;
        }
        if (free.width >= free.height) {
          const width = Math.max(1, Math.round((free.width - gap) / 2));
          boxes.push({ x: free.x, y: free.y, width, height: free.height });
          free = {
            x: free.x + width + gap,
            y: free.y,
            width: Math.max(1, free.width - width - gap),
            height: free.height,
          };
        } else {
          const height = Math.max(1, Math.round((free.height - gap) / 2));
          boxes.push({ x: free.x, y: free.y, width: free.width, height });
          free = {
            x: free.x,
            y: free.y + height + gap,
            width: free.width,
            height: Math.max(1, free.height - height - gap),
          };
        }
      }
      return boxes;
    }
    if (settings.tilingLayout === "scroll") {
      const width = Math.round(area.width * settings.tilingScrollWidth);
      const maxScroll = Math.max(0, count * (width + gap) - gap - area.width);
      this.scrollX = clamp(this.scrollX, 0, maxScroll);
      return Array.from({ length: count }, (_, index) => ({
        x: Math.round(area.x + index * (width + gap) - this.scrollX),
        y: area.y,
        width,
        height: area.height,
      }));
    }
    if (settings.tilingLayout === "master" && count > 1) {
      const masterWidth = Math.round((area.width - gap) * settings.tilingRatio);
      const columnWidth = area.width - masterWidth - gap;
      const rowHeight = (area.height - gap * (count - 1)) / (count - 1);
      const boxes: Box[] = [{ x: area.x, y: area.y, width: masterWidth, height: area.height }];
      for (let index = 1; index < count; index += 1) {
        boxes.push({
          x: area.x + masterWidth + gap,
          y: Math.round(area.y + (index - 1) * (rowHeight + gap)),
          width: columnWidth,
          height: Math.round(rowHeight),
        });
      }
      return boxes;
    }
    if (settings.tilingLayout === "grid") {
      const columns = Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / columns);
      const width = (area.width - gap * (columns - 1)) / columns;
      const height = (area.height - gap * (rows - 1)) / rows;
      return Array.from({ length: count }, (_, index) => ({
        x: Math.round(area.x + (index % columns) * (width + gap)),
        y: Math.round(area.y + Math.floor(index / columns) * (height + gap)),
        width: Math.round(width),
        height: Math.round(height),
      }));
    }
    const width = (area.width - gap * (count - 1)) / count;
    return Array.from({ length: count }, (_, index) => ({
      x: Math.round(area.x + index * (width + gap)),
      y: area.y,
      width: Math.round(width),
      height: area.height,
    }));
  }

  applyLayout(): void {
    const settings = this.settings.get();
    if (settings.tilingMode && !this.wasTiling) {
      // Enabling tiling takes normal windows out of their previous floating
      // state (a titlebar drag used to leave them floating and overlapping).
      for (const window of this.windows.values()) {
        if (window.kind === "popup" || window.el.classList.contains("dialog")) continue;
        window.floating = false;
        window.preTile = undefined;
      }
    }
    if (this.wasTiling && !settings.tilingMode) {
      for (const window of this.windows.values()) {
        if (window.preTile !== undefined) {
          window.x = window.preTile.x;
          window.y = window.preTile.y;
          window.width = window.preTile.width;
          window.height = window.preTile.height;
          window.preTile = undefined;
        }
      }
    }
    this.wasTiling = settings.tilingMode;
    // Keep tiling order stable.  z changes on focus, and sorting by z made a
    // click on a tiled window swap it with its neighbour.
    const tileable = settings.tilingMode
      ? [...this.windows.values()]
          .filter(
            (window) =>
              window.kind !== "popup" &&
              !window.minimized &&
              !window.floating &&
              !window.fullscreen &&
              !window.maximized &&
              (window.pinned || window.workspace === this.activeWorkspace),
          )
      : [];
    const tileByKey = new Map<string, Box>();
    if (settings.tilingMode) {
      // Tile each monitor independently.  A window belongs to the monitor its
      // centre is on; hotplug and a drag update that before layout runs.
      const groups = new Map<string, ManagedWindow[]>();
      for (const window of tileable) {
        const display = this.displayForWindow(window);
        const key = display?.name ?? "";
        const group = groups.get(key) ?? [];
        group.push(window);
        groups.set(key, group);
      }
      for (const [name, group] of groups) {
        const display = this.displayByName(name);
        const area = this.workAreaFor(display);
        const boxes = this.tileBoxes(group.length, area, settings);
        group.forEach((window, index) => {
          const box = boxes[index];
          if (box === undefined) return;
          window.display = display?.name;
          tileByKey.set(window.key, box);
        });
      }
    }
    const bounds = this.virtualBounds();
    let focusLost = false;
    for (const window of this.windows.values()) {
      if (window.kind === "popup") {
        this.layoutPopup(window);
        continue;
      }
      const hidden =
        window.minimized ||
        (!window.pinned && window.workspace !== this.activeWorkspace);
      if (hidden) {
        if (window.key === this.focusedKey) {
          this.focusedKey = undefined;
          focusLost = true;
          this.blurWindow(window);
          try {
            this.domicile.windows.focusShell();
          } catch {
            // No seat yet.
          }
        } else {
          this.blurWindow(window);
        }
        // Keep the outgoing workspace on screen until its slide finishes.  The
        // cards stay where they were, so no relayout is needed while exiting.
        if (this.workspaceTransition?.exiting.has(window.key) === true) {
          window.el.classList.add("workspace-exiting");
          continue;
        }
        window.el.style.display = "none";
        window.el.classList.add("is-hidden");
        this.reportBounds(window, true);
        continue;
      }
      window.el.style.display = "flex";
      window.el.classList.remove("is-hidden");
      const display = this.displayForWindow(window);
      const screen = this.screenArea(display);
      const area = this.workAreaFor(display);
      if (display !== undefined) window.display = display.name;
      const tiled = tileByKey.get(window.key);
      // Tiling mode owns geometry.  A non-floating window (including a
      // maximized one that is temporarily outside the tile list) must not
      // offer minimize/maximize/close controls that would fight the layout.
      window.el.classList.toggle(
        "tiling-frame",
        settings.tilingMode && !window.floating && !window.el.classList.contains("dialog"),
      );
      if (tiled !== undefined) {
        if (window.preTile === undefined) {
          window.preTile = {
            x: window.x,
            y: window.y,
            width: window.width,
            height: window.height,
          };
        }
        window.x = tiled.x;
        window.y = tiled.y;
        window.width = tiled.width;
        window.height = tiled.height;
        window.el.classList.add("tiled");
        window.el.classList.remove("fullscreen");
      } else if (window.fullscreen) {
        window.x = screen.x;
        window.y = screen.y;
        window.width = screen.width;
        window.height = screen.height;
        window.el.classList.add("fullscreen");
        window.el.classList.remove("tiled");
      } else {
        window.el.classList.remove("fullscreen", "tiled");
        if (window.maximized) {
          window.x = area.x;
          window.y = area.y;
          window.width = area.width;
          window.height = area.height;
        }
        window.width = clamp(window.width, window.minWidth, Math.max(window.minWidth, bounds.width));
        window.height = clamp(window.height, window.minHeight, Math.max(window.minHeight, bounds.height));
        // Floating windows may cross monitors.  Only the virtual desktop
        // bounds apply, so a drag is not pulled back to the primary display.
        window.x = clamp(
          window.x,
          bounds.x - window.width + 120,
          bounds.x + bounds.width - 120,
        );
        window.y = clamp(window.y, bounds.y - 20, bounds.y + bounds.height - 44);
      }
      window.el.style.left = `${Math.round(window.x)}px`;
      window.el.style.top = `${Math.round(window.y)}px`;
      window.el.style.width = `${Math.round(window.width)}px`;
      window.el.style.height = `${Math.round(window.height)}px`;
      window.el.style.zIndex = String(window.z);
      window.el.classList.toggle("focused", window.key === this.focusedKey);
      window.el.classList.toggle("maximized", window.maximized);
      window.el.classList.toggle("snapped", window.snap !== null);
    }
    if (this.overview) this.layoutOverview();
    else {
      for (const window of this.windows.values()) {
        window.el.style.transform = "";
        window.el.classList.remove("overviewed", "overview-selected", "overview-minimized");
        window.hit?.classList.remove("visible");
      }
      this.layer.classList.remove("overview");
      for (const chrome of [
        this.overviewHud,
        this.overviewStage,
        this.overviewBorder,
        this.overviewFadeLeft,
        this.overviewFadeRight,
        this.overviewScrollbar,
      ]) {
        if (chrome !== null) chrome.hidden = true;
      }
    }
    if (focusLost) this.scheduleFocusRestore();
    this.reportAll();
  }

  private layoutPopup(popup: ManagedWindow): void {
    const parent = popup.parentKey === undefined ? undefined : this.windows.get(popup.parentKey);
    const parentVisible =
      parent !== undefined &&
      parent.el.style.display !== "none" &&
      !parent.el.classList.contains("is-hidden") &&
      !parent.minimized &&
      (parent.pinned || parent.workspace === this.activeWorkspace) &&
      !this.overview;
    if (!parentVisible) {
      popup.el.style.display = "none";
      this.reportBounds(popup, true);
      return;
    }
    popup.el.style.display = "block";
    const titlebarHidden =
      parent.kind === "popup" ||
      parent.fullscreen ||
      parent.el.classList.contains("no-titlebar") ||
      (this.settings.get().tilingMode && !parent.floating);
    const parentContentTop =
      parent.y +
      (titlebarHidden ? 0 : parent.titlebar?.getBoundingClientRect().height ?? this.titlebarHeight());
    // A menu or tooltip sits relative to its parent, but may overflow a screen
    // edge, a monitor with negative coordinates, or the panel/dock work area.
    // Fit the whole popup into the parent's work area so none of it is lost.
    const placed = fitBoxToWorkArea(
      {
        x: parent.x + popup.popupX,
        y: parentContentTop + popup.popupY,
        width: popup.width,
        height: popup.height,
      },
      this.workAreaFor(this.displayForWindow(parent)),
    );
    popup.x = placed.x;
    popup.y = placed.y;
    popup.el.style.left = `${placed.x}px`;
    popup.el.style.top = `${placed.y}px`;
    popup.el.style.width = `${placed.width}px`;
    popup.el.style.height = `${placed.height}px`;
    popup.el.style.zIndex = String(10000 + popup.z);
  }

  private bindOverviewScrollbar(track: HTMLElement, thumb: HTMLElement): void {
    let drag: { pointer: number; startX: number; startScroll: number } | null = null;
    let frame: number | null = null;
    let pendingLayout = false;
    const flushLayout = (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      if (!pendingLayout) return;
      pendingLayout = false;
      this.applyLayout();
    };
    const finish = (event: PointerEvent): void => {
      if (drag === null || drag.pointer !== event.pointerId) return;
      drag = null;
      flushLayout();
      try {
        thumb.releasePointerCapture(event.pointerId);
      } catch {
        // The pointer already left.
      }
    };
    thumb.addEventListener("pointerdown", (event) => {
      if (this.overviewMaxScroll <= 0) return;
      event.preventDefault();
      event.stopPropagation();
      drag = {
        pointer: event.pointerId,
        startX: event.clientX,
        startScroll: this.overviewScroll,
      };
      try {
        thumb.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is optional; the drag still works while inside.
      }
    });
    thumb.addEventListener("pointermove", (event) => {
      if (drag === null || drag.pointer !== event.pointerId) return;
      // A lost pointerup over a webview would otherwise leave this drag
      // listener alive and keep re-laying out the overview on every move.
      if (event.buttons === 0) {
        finish(event);
        return;
      }
      const range = Math.max(1, this.overviewTrackWidth - this.overviewThumbWidth);
      this.overviewScroll = clamp(
        drag.startScroll +
          ((event.clientX - drag.startX) * this.overviewMaxScroll) / range,
        0,
        this.overviewMaxScroll,
      );
      pendingLayout = true;
      if (frame === null) {
        frame = requestAnimationFrame(() => {
          frame = null;
          if (pendingLayout) {
            pendingLayout = false;
            this.applyLayout();
          }
        });
      }
    });
    thumb.addEventListener("pointerup", finish);
    thumb.addEventListener("pointercancel", finish);
    thumb.addEventListener("lostpointercapture", finish);
    track.addEventListener("pointerdown", (event) => {
      if (event.target !== track || this.overviewMaxScroll <= 0) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = track.getBoundingClientRect();
      const ratio = clamp(
        (event.clientX - rect.left - this.overviewThumbWidth / 2) /
          Math.max(1, rect.width - this.overviewThumbWidth),
        0,
        1,
      );
      this.overviewScroll = ratio * this.overviewMaxScroll;
      this.applyLayout();
    });
  }

  private ensureOverviewChrome(): HTMLElement {
    if (this.overviewHud === null) {
      this.overviewStage = h("div", {
        class: "overview-stage",
        attrs: { "aria-hidden": "true" },
      });
      this.overviewBorder = h("div", {
        class: "overview-border",
        attrs: { "aria-hidden": "true" },
      });
      this.overviewFadeLeft = h("div", {
        class: "overview-fade left",
        attrs: { "aria-hidden": "true" },
      });
      this.overviewFadeRight = h("div", {
        class: "overview-fade right",
        attrs: { "aria-hidden": "true" },
      });
      const thumb = h("div", { class: "overview-scrollbar-thumb" });
      const track = h(
        "div",
        {
          class: "overview-scrollbar",
          attrs: {
            role: "scrollbar",
            "aria-orientation": "horizontal",
            "aria-label": this.t("panel.overview"),
          },
        },
        thumb,
      );
      this.overviewScrollbar = track;
      this.overviewScrollThumb = thumb;
      this.bindOverviewScrollbar(track, thumb);
      this.overviewHud = h(
        "div",
        { class: "overview-hud", attrs: { "aria-live": "polite" } },
        h("b", { text: this.t("panel.overview") }),
        h("span", { class: "overview-hud-selected" }),
        h("span", { text: this.t("overview.hint") }),
      );
      this.layer.append(
        this.overviewStage,
        this.overviewFadeLeft,
        this.overviewFadeRight,
        this.overviewBorder,
        track,
        this.overviewHud,
      );
    }
    this.overviewHud.hidden = false;
    return this.overviewHud;
  }

  private layoutOverview(): void {
    this.layer.classList.add("overview");
    this.ensureOverviewChrome();
    const visible = this.overviewWindows();
    const settings = this.settings.get();
    const panelPosition = effectivePanelPosition(settings);
    const side = panelPosition === "left" || panelPosition === "right";
    const overviewDisplay = this.activeDisplay() ?? this.primaryDisplay();
    const area = side ? this.workAreaFor(overviewDisplay) : this.screenArea(overviewDisplay);
    const gap = 20;
    const top = side ? 64 : this.panelHeight() + 72;
    const bottom = 76;
    const usableWidth = Math.max(260, area.width - (side ? 96 : 180));
    const usableHeight = Math.max(220, area.height - top - bottom);
    const margin = side ? 48 : 90;
    let rows = 1;
    let totalColumns = 1;
    let cellWidth = 0;
    let cellHeight = 0;
    let totalWidth = 0;
    let gridHeight = 0;
    if (settings.overviewStyle === "stack") {
      rows = Math.max(1, visible.length);
      totalColumns = 1;
      cellWidth = Math.min(usableWidth, 560);
      cellHeight = Math.max(
        90,
        Math.min(380, (usableHeight - gap * Math.max(0, rows - 1)) / rows),
      );
      totalWidth = cellWidth;
      gridHeight = rows * cellHeight + gap * Math.max(0, rows - 1);
    } else {
      const preferredWidth = 280;
      const preferredHeight = 190;
      // Two rows keep the cards large enough to recognize. More windows are
      // laid out in extra columns that scroll sideways like a film strip.
      const fitColumns = Math.max(
        1,
        Math.min(
          settings.overviewColumns,
          Math.floor((usableWidth + gap) / (preferredWidth + gap)),
          6,
        ),
      );
      rows = Math.max(1, Math.min(2, Math.ceil(visible.length / fitColumns)));
      totalColumns = Math.max(1, Math.ceil(visible.length / rows));
      cellWidth = Math.min(
        preferredWidth,
        (usableWidth - gap * Math.max(0, fitColumns - 1)) / fitColumns,
      );
      cellHeight = Math.min(
        preferredHeight,
        (usableHeight - gap * Math.max(0, rows - 1)) / rows,
      );
      cellWidth = Math.max(120, Math.min(cellWidth, cellHeight * 1.5));
      cellHeight = Math.max(80, Math.min(cellHeight, cellWidth / 1.5));
      totalWidth = totalColumns * cellWidth + gap * Math.max(0, totalColumns - 1);
      gridHeight = rows * cellHeight + gap * Math.max(0, rows - 1);
    }
    let maxScroll = Math.max(0, totalWidth - usableWidth);
    if (visible.length === 0) {
      rows = 1;
      totalColumns = 1;
      gridHeight = 0;
      totalWidth = 0;
      maxScroll = 0;
    }
    if (this.overviewSelection === undefined || !visible.some((window) => window.key === this.overviewSelection)) {
      this.overviewSelection =
        visible.find((window) => window.key === this.focusedKey)?.key ?? visible[0]?.key;
      this.overviewReveal = true;
    }
    const selectedIndex = visible.findIndex(
      (window) => window.key === this.overviewSelection,
    );
    if (maxScroll > 0 && selectedIndex >= 0 && this.overviewReveal) {
      const selectedColumn = Math.floor(selectedIndex / rows);
      const cardLeft = selectedColumn * (cellWidth + gap);
      const cardRight = cardLeft + cellWidth;
      if (cardLeft - 8 < this.overviewScroll) {
        this.overviewScroll = Math.max(0, cardLeft - 8);
      } else if (cardRight + 8 > this.overviewScroll + usableWidth) {
        this.overviewScroll = Math.min(maxScroll, cardRight + 8 - usableWidth);
      }
    }
    this.overviewReveal = false;
    this.overviewMaxScroll = maxScroll;
    this.overviewScroll = clamp(this.overviewScroll, 0, maxScroll);
    const selected =
      visible.find((window) => window.key === this.overviewSelection) ?? visible[0];
    const hudLabel = this.overviewHud?.querySelector<HTMLElement>(".overview-hud-selected");
    if (hudLabel !== null && hudLabel !== undefined) {
      hudLabel.textContent = selected?.title ?? "";
    }
    const originY = area.y + top + (usableHeight - gridHeight) / 2;
    const baseX =
      maxScroll > 0
        ? area.x + margin - this.overviewScroll
        : area.x + (area.width - totalWidth) / 2;
    const stagePad = 18;
    const stageWidth = (maxScroll > 0 ? usableWidth : totalWidth) + stagePad * 2;
    const stageLeft =
      (maxScroll > 0 ? area.x + margin : area.x + (area.width - totalWidth) / 2) -
      stagePad;
    const stageTop = originY - stagePad;
    const stageHeight = gridHeight + stagePad * 2;
    if (this.overviewStage !== null) {
      this.overviewStage.hidden = visible.length === 0;
      this.overviewStage.style.left = `${Math.round(stageLeft)}px`;
      this.overviewStage.style.top = `${Math.round(stageTop)}px`;
      this.overviewStage.style.width = `${Math.round(stageWidth)}px`;
      this.overviewStage.style.height = `${Math.round(stageHeight)}px`;
    }
    if (this.overviewBorder !== null) {
      this.overviewBorder.hidden = visible.length === 0;
      this.overviewBorder.style.left = `${Math.round(stageLeft)}px`;
      this.overviewBorder.style.top = `${Math.round(stageTop)}px`;
      this.overviewBorder.style.width = `${Math.round(stageWidth)}px`;
      this.overviewBorder.style.height = `${Math.round(stageHeight)}px`;
    }
    const overflow = maxScroll > 0;
    for (const fade of [this.overviewFadeLeft, this.overviewFadeRight]) {
      if (fade === null) continue;
      fade.hidden = !overflow;
      fade.style.top = "0";
      fade.style.height = "100%";
    }
    if (this.overviewFadeLeft !== null) {
      // Side curtains hide cards that scrolled past the glass frame and fade
      // them out at its edge instead of letting them float over the desktop.
      this.overviewFadeLeft.style.left = "0";
      this.overviewFadeLeft.style.width = `${Math.round(stageLeft + 72)}px`;
    }
    if (this.overviewFadeRight !== null) {
      this.overviewFadeRight.style.left = `${Math.round(stageLeft + stageWidth - 72)}px`;
      this.overviewFadeRight.style.width = "auto";
    }
    const trackWidth = clamp(stageWidth * 0.42, 160, 520);
    const thumbWidth = Math.max(
      48,
      trackWidth * (usableWidth / Math.max(usableWidth, totalWidth)),
    );
    const thumbRange = Math.max(1, trackWidth - thumbWidth);
    const thumbX =
      maxScroll > 0 ? (this.overviewScroll / maxScroll) * thumbRange : 0;
    this.overviewTrackWidth = trackWidth;
    this.overviewThumbWidth = thumbWidth;
    if (this.overviewScrollbar !== null) {
      this.overviewScrollbar.hidden = !overflow;
      this.overviewScrollbar.style.left = `${Math.round(
        stageLeft + (stageWidth - trackWidth) / 2,
      )}px`;
      this.overviewScrollbar.style.top = `${Math.round(stageTop + stageHeight + 12)}px`;
      this.overviewScrollbar.style.width = `${Math.round(trackWidth)}px`;
      this.overviewScrollbar.setAttribute("aria-valuemax", String(Math.round(maxScroll)));
      this.overviewScrollbar.setAttribute("aria-valuenow", String(Math.round(this.overviewScroll)));
    }
    if (this.overviewScrollThumb !== null) {
      this.overviewScrollThumb.style.width = `${Math.round(thumbWidth)}px`;
      this.overviewScrollThumb.style.transform = `translateX(${Math.round(thumbX)}px)`;
    }
    visible.forEach((window, index) => {
      const column = Math.floor(index / rows);
      const row = index % rows;
      const scale = Math.max(
        0.05,
        Math.min(
          1,
          (cellWidth - 16) / window.width,
          (cellHeight - 16) / window.height,
        ),
      );
      const cardLeft = baseX + column * (cellWidth + gap);
      const cardTop = originY + row * (cellHeight + gap);
      // The scale happens around the element's center, so matching cell and
      // element centers is enough; the scale factor cancels out.
      const translateX = cardLeft + (cellWidth - window.width) / 2 - window.x;
      const translateY = cardTop + (cellHeight - window.height) / 2 - window.y;
      window.el.style.display = "flex";
      window.el.classList.remove("is-hidden");
      window.el.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
      window.el.classList.add("overviewed");
      window.el.classList.toggle("overview-minimized", window.minimized);
      window.el.classList.toggle("overview-selected", window.key === selected?.key);
      window.hit?.classList.add("visible");
    });
  }

  private reportAll(): void {
    requestAnimationFrame(() => {
      for (const window of this.windows.values()) this.reportBounds(window, false);
    });
  }

  private reportBounds(window: ManagedWindow, zero: boolean): void {
    if (window.appId === undefined) return;
    if (this.overview && window.kind !== "popup") return;
    if (zero) {
      if (window.reportZero === true) return;
      window.reportZero = true;
      window.lastBounds = "0";
      try {
        this.domicile.windows.setBounds(window.appId, { x: 0, y: 0, width: 0, height: 0 });
      } catch {
        // The client may have closed between a change and this frame.
      }
      return;
    }
    if (window.el.style.display === "none") return;
    const rect = window.surface.getBoundingClientRect();
    const box = {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
    const key = `${box.x},${box.y},${box.width},${box.height}`;
    if (key === window.lastBounds) return;
    window.lastBounds = key;
    window.reportZero = false;
    try {
      this.domicile.windows.setBounds(window.appId, box);
    } catch {
      // Same as above.
    }
  }

  /* ---------------------------------------------------------------- */
  /* Actions                                                           */
  /* ---------------------------------------------------------------- */

  /** Release any DOM or webview focus owned by a window. */
  private blurWindow(window: ManagedWindow): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement && window.el.contains(active)) active.blur();
    for (const guest of window.el.querySelectorAll<HTMLElement>("webview")) {
      (guest as HTMLElement & { blur?: () => void }).blur?.();
    }
  }

  /**
   * A window that may take keyboard focus.  This checks the logical state,
   * not the DOM display flag: a workspace switch updates the flag in the next
   * applyLayout, and the old flag must not hide the incoming workspace.
   */
  private focusable(window: ManagedWindow): boolean {
    return (
      window.kind !== "popup" &&
      window.closing !== true &&
      window.pendingClose !== true &&
      !window.minimized &&
      (window.pinned || window.workspace === this.activeWorkspace)
    );
  }

  /** Topmost visible window on the active workspace. */
  private topVisibleWindow(exceptKey?: string): ManagedWindow | undefined {
    return [...this.windows.values()]
      .filter(
        (window) => window.key !== exceptKey && this.focusable(window),
      )
      .sort((first, second) => second.z - first.z)[0];
  }

  /** Move the compositor/DOM keyboard to this window's client or content. */
  private focusClient(window: ManagedWindow): void {
    if (window.kind === "popup") return;
    if (window.appId !== undefined) {
      try {
        this.domicile.windows.focus(window.appId);
      } catch {
        // The client may have closed between layout and focus.
      }
      return;
    }
    if (window.kind === "browser") {
      try {
        this.domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
      (window.surface as HTMLElement & { focus?: () => void }).focus?.();
      return;
    }
    if (window.kind === "shell") {
      try {
        this.domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
      const active = document.activeElement;
      if (active instanceof HTMLElement && window.el.contains(active)) return;
      const guest = window.surface.querySelector<HTMLElement & { focus?: () => void }>("webview");
      if (guest !== null) {
        guest.focus?.();
        return;
      }
      const target = window.surface.querySelector<HTMLElement>(
        '[data-window-autofocus], [tabindex="0"], input:not([type="hidden"]), textarea, select',
      );
      if (target !== null) {
        target.focus({ preventScroll: true });
        return;
      }
      (window.surface as HTMLElement).focus?.({ preventScroll: true });
    }
  }

  /** Focus the topmost remaining window, or the desktop when none is left. */
  private restoreFocus(exceptKey?: string): void {
    const top = this.topVisibleWindow(exceptKey);
    if (top === undefined) {
      this.focusedKey = undefined;
      this.applyLayout();
      try {
        this.domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
      this.onFocusChange();
      return;
    }
    this.focusedKey = top.key;
    this.applyLayout();
    this.reportBounds(top, false);
    this.focusClient(top);
    this.onFocusChange();
  }

  /** Coalesce focus hand-off when several windows close in one reconcile. */
  private scheduleFocusRestore(): void {
    if (this.focusRestorePending) return;
    this.focusRestorePending = true;
    queueMicrotask(() => {
      this.focusRestorePending = false;
      if (this.destroyed) return;
      const current =
        this.focusedKey === undefined
          ? undefined
          : this.windows.get(this.focusedKey);
      // A focuschange event may point at a window that was minimized, moved
      // to another workspace or put in a close request since.  Revalidate it
      // before deciding that the keyboard already has a good home.
      if (this.focusedKey !== undefined && (current === undefined || !this.focusable(current))) {
        if (current !== undefined) this.blurWindow(current);
        this.focusedKey = undefined;
      }
      if (this.focusedKey === undefined && !this.overview) this.restoreFocus();
    });
  }

  /** Drop the active-window highlight when the user clicks the wallpaper. */
  clearFocus(): void {
    if (this.focusedKey === undefined) return;
    const current = this.windows.get(this.focusedKey);
    if (current !== undefined) this.blurWindow(current);
    this.focusedKey = undefined;
    this.applyLayout();
    try {
      this.domicile.windows.focusShell();
    } catch {
      // No seat yet.
    }
    this.onFocusChange();
  }

  focus(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    const wasMinimized = window.minimized;
    if (wasMinimized) window.minimized = false;
    if (window.pendingClose === true) {
      window.pendingClose = false;
      window.el.classList.remove("close-requested");
    }
    if (!window.pinned && window.workspace !== this.activeWorkspace) {
      this.activeWorkspace = window.workspace;
    }
    if (window.kind === "popup" && window.parentKey !== undefined) {
      this.focus(window.parentKey);
      return;
    }
    this.focusedKey = key;
    this.bringToFront(window, true);
    this.revealScrollWindow(window);
    // Lay the window out (and give the client non-zero bounds) before asking
    // the compositor for keyboard focus.  The old order focused a hidden,
    // zero-sized client and could leave the previous window with the keys.
    this.applyLayout();
    if (wasMinimized) this.reportBounds(window, false);
    this.focusClient(window);
    if (wasMinimized) {
      this.sounds.play("windowRestore");
      this.animations.restore(window.el, this.settings.get().windowRestoreEffect);
    }
    this.onFocusChange();
  }

  scrollTiling(delta: number): void {
    const settings = this.settings.get();
    if (!settings.tilingMode || settings.tilingLayout !== "scroll") return;
    this.scrollX += delta;
    this.applyLayout();
    this.onWindowsChange();
  }

  /**
   * Bring a focused/new window into the visible part of the Niri-style strip.
   * Keyboard focus changes and app launches can otherwise leave the selected
   * column outside the work area.
   */
  private revealScrollWindow(window: ManagedWindow): boolean {
    const settings = this.settings.get();
    if (!settings.tilingMode || settings.tilingLayout !== "scroll") return false;
    if (window.minimized || window.floating || window.fullscreen || window.maximized) return false;
    const tileable = [...this.windows.values()].filter(
      (item) =>
        item.kind !== "popup" &&
        !item.minimized &&
        !item.floating &&
        !item.fullscreen &&
        !item.maximized &&
        (item.pinned || item.workspace === this.activeWorkspace),
    );
    const index = tileable.indexOf(window);
    if (index < 0) return false;
    const area = this.workAreaFor(this.displayForWindow(window));
    const width = Math.round(area.width * settings.tilingScrollWidth);
    const gap = settings.gaps;
    const maxScroll = Math.max(0, tileable.length * (width + gap) - gap - area.width);
    const left = area.x + index * (width + gap) - this.scrollX;
    const right = left + width;
    let next = this.scrollX;
    if (left < area.x) next = this.scrollX - (area.x - left);
    else if (right > area.x + area.width) next = this.scrollX + (right - (area.x + area.width));
    next = clamp(next, 0, maxScroll);
    if (next === this.scrollX) return false;
    this.scrollX = next;
    return true;
  }

  /**
   * Resize the active tile.  Master and scroll layouts are ratio based; the
   * other layouts keep equal splits until per-window weights land.
   */
  resizeTiling(delta: number): void {
    const settings = this.settings.get();
    if (!settings.tilingMode) return;
    if (settings.tilingLayout === "master") {
      this.settings.set({
        tilingRatio: clamp(settings.tilingRatio + delta, 0.2, 0.8),
      });
    } else if (settings.tilingLayout === "scroll") {
      this.settings.set({
        tilingScrollWidth: clamp(settings.tilingScrollWidth + delta * 2, 0.2, 1),
      });
    } else {
      return;
    }
    this.applyLayout();
    this.onWindowsChange();
  }

  private bringToFront(window: ManagedWindow, notify: boolean): void {
    window.z = ++this.zCounter;
    window.el.style.zIndex = String(window.z);
    // Always-on-top windows stay above ordinary windows even when another
    // ordinary window receives focus.  The focused always-on-top window keeps
    // the highest z, so its own menu/popovers remain usable.
    if (window.alwaysOnTop !== true) {
      for (const other of this.windows.values()) {
        if (other !== window && other.alwaysOnTop === true) {
          other.z = ++this.zCounter;
          other.el.style.zIndex = String(other.z);
        }
      }
    }
    if (window.parentKey !== undefined) {
      const parent = this.windows.get(window.parentKey);
      if (parent !== undefined) parent.z = window.z - 1;
    }
    if (notify) this.onWindowsChange();
  }

  private applyAppCode(window: ManagedWindow, rule: AppRule | undefined): void {
    if (rule === undefined || window.appId === undefined) return;
    if (typeof rule.css === "string" && rule.css.trim() !== "") {
      const style = document.createElement("style");
      style.textContent = `@scope (.window[data-app-id="${escapeCssAttribute(window.appId)}"]) { ${rule.css.replace(/<\/style/gi, "<\\/style")} }`;
      window.el.append(style);
    }
    if (typeof rule.html === "string" && rule.html.trim() !== "") {
      const layer = h("div", { class: "app-html" });
      layer.innerHTML = sanitiseAppHtml(rule.html);
      window.body.append(layer);
    }
    if (typeof rule.js === "string" && rule.js.trim() !== "") {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("title", `app ${window.appId} sandbox`);
      frame.className = "app-js-sandbox";
      const code = rule.js.replace(/<\/script/gi, "<\\/script");
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><script>${code}<\/script>`;
      window.body.append(frame);
    }
  }

  private runWindowAction(
    key: string,
    configured: WindowAction,
    fallback: "close" | "minimize" | "maximize",
  ): void {
    const action = configured === "default" ? fallback : configured;
    if (action === "close") this.close(key);
    else if (action === "minimize") this.minimize(key);
    else if (action === "maximize") this.toggleMaximize(key);
    else if (action === "fullscreen") this.toggleFullscreen(key);
  }

  close(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    if (window.kind === "shell" || window.kind === "popup") {
      if (window.pendingClose === true) return;
      if (window.onBeforeClose !== undefined) {
        window.pendingClose = true;
        void Promise.resolve(window.onBeforeClose())
          .then((ok) => {
            window.pendingClose = false;
            if (ok && this.windows.get(key) === window) {
              this.dismissWindow(key, window);
              this.onWindowsChange();
            }
          })
          .catch(() => {
            window.pendingClose = false;
          });
        return;
      }
      this.dismissWindow(key, window);
      this.onWindowsChange();
      return;
    }
    if (window.pendingClose === true) return;
    if (window.appId === undefined && window.browserId === undefined) {
      this.dismissWindow(key, window);
      this.onWindowsChange();
      return;
    }
    // closeApp()/browser.close() are requests, not kills: the client may show
    // a save dialog or refuse.  Keep its frame and map entry until the
    // compositor drops it from windows.list/browser.windows; otherwise the
    // process keeps running with no shell window, and a later reconcile
    // recreates a frame with lost geometry.
    window.pendingClose = true;
    window.el.classList.add("close-requested");
    try {
      if (window.appId !== undefined) {
        this.domicile.windows.close(window.appId);
      } else if (window.browserId !== undefined) {
        this.domicile.browser.close(window.browserId);
      }
    } catch {
      window.pendingClose = false;
      window.el.classList.remove("close-requested");
      this.dismissWindow(key, window);
      this.onWindowsChange();
      return;
    }
    if (this.windows.get(key) !== window) {
      // The client closed before the request returned; reconcile already
      // dismissed the frame and ran onClose.
      return;
    }
    window.closeTimer = globalThis.setTimeout(() => {
      window.closeTimer = undefined;
      if (this.windows.get(key) !== window) return;
      // The client did not answer (or is showing a dialog).  Let the user try
      // again instead of pretending the window closed.
      window.pendingClose = false;
      window.el.classList.remove("close-requested");
      this.onWindowsChange();
    }, 2500);
    this.onWindowsChange();
  }

  private dismissWindow(key: string, window: ManagedWindow): void {
    if (window.closing === true) return;
    window.closing = true;
    this.sounds.play("windowClose");
    if (window.closeTimer !== undefined) {
      globalThis.clearTimeout(window.closeTimer);
      window.closeTimer = undefined;
    }
    const hadFocus = this.focusedKey === key;
    this.windows.delete(key);
    if (hadFocus) {
      this.focusedKey = undefined;
      this.blurWindow(window);
      try {
        this.domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
    }
    try {
      window.onClose?.();
    } catch {
      // A cleanup callback must not block closing the window.
    }
    // The diagnostic listener registry keeps strong references to every
    // target.  Release the closed window subtree now; otherwise its DOM stays
    // reachable until thousands of newer listeners push it out.
    releaseFor(window.el);
    if (
      this.lastPointerTarget instanceof Node &&
      window.el.contains(this.lastPointerTarget)
    ) {
      this.lastPointerTarget = null;
    }
    // The shell's ModalHost is not in the window DOM; tell it to resolve any
    // confirm/prompt that belonged to the window being closed.
    document.dispatchEvent(
      new CustomEvent("domicile-window-closed", { detail: { key } }),
    );
    if (window.kind === "popup") {
      window.el.remove();
      if (hadFocus || this.focusedKey !== undefined) this.scheduleFocusRestore();
      return;
    }
    this.animations.close(window.el, this.settings.get().windowCloseEffect, () => window.el.remove());
    if (hadFocus || this.focusedKey !== undefined) this.scheduleFocusRestore();
  }

  private playOpen(window: ManagedWindow): void {
    if (window.kind === "popup") return;
    requestAnimationFrame(() => {
      if (window.closing === true || !window.el.isConnected) return;
      this.sounds.play("windowOpen");
      this.animations.open(window.el, this.settings.get().windowEffect);
    });
  }

  minimize(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined || window.closing === true) return;
    if (window.pendingClose === true) return;
    const hadFocus = this.focusedKey === key;
    if (hadFocus) this.focusedKey = undefined;
    window.el.classList.remove("focused");
    if (hadFocus) {
      this.blurWindow(window);
      try {
        this.domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
    }
    this.sounds.play("windowMinimize");
    this.animations.minimize(window.el, this.settings.get().windowMinimizeEffect, () => {
      window.minimized = true;
      this.applyLayout();
      if (hadFocus) this.scheduleFocusRestore();
      this.onWindowsChange();
    });
    this.onWindowsChange();
  }

  toggleMaximize(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    const wasMaximized = window.maximized;
    if (window.fullscreen) {
      // Maximize on a fullscreen window leaves fullscreen; it must not then
      // maximize the state fullscreen just returned to.
      this.toggleFullscreen(key);
      return;
    }
    if (window.maximized) {
      const area = this.workAreaFor(this.displayForWindow(window));
      const normal = this.normalBox(window, area);
      window.x = normal.x;
      window.y = normal.y;
      window.width = normal.width;
      window.height = normal.height;
      window.maximized = false;
      window.snap = null;
      window.restore = undefined;
      window.preFullscreen = undefined;
    } else {
      // A snapped window already keeps its normal pre-snap rectangle.  Do
      // not replace it with the snapped half-screen bounds.
      if (window.restore === undefined) {
        window.restore = {
          x: window.x,
          y: window.y,
          width: window.width,
          height: window.height,
        };
      }
      window.maximized = true;
      window.snap = null;
      window.preFullscreen = undefined;
    }
    this.focus(key);
    this.applyLayout();
    this.sounds.play(wasMaximized ? "windowRestore" : "windowMaximize");
    // The restore preset covers both expanding and coming back down.
    this.animations.restore(window.el, this.settings.get().windowRestoreEffect);
  }

  /**
   * Toggle a tiled window between the layout and a centred floating box.
   * Hyprland's `togglefloating` equivalent: the tiled order is kept while the
   * window floats, so switching back to tiles simply restores its slot.
   */
  toggleFloating(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    if (!this.settings.get().tilingMode) return;
    if (window.fullscreen) this.toggleFullscreen(key);
    if (window.floating) {
      window.floating = false;
      window.maximized = false;
      window.snap = null;
      window.preFullscreen = undefined;
      window.restore = undefined;
    } else {
      const area = this.workAreaFor(this.displayForWindow(window));
      window.floating = true;
      window.maximized = false;
      window.snap = null;
      window.preFullscreen = undefined;
      const width = Math.max(
        window.minWidth,
        Math.min(area.width, Math.round(area.width * 0.66)),
      );
      const height = Math.max(
        window.minHeight,
        Math.min(area.height, Math.round(area.height * 0.66)),
      );
      window.width = width;
      window.height = height;
      window.x = Math.round(area.x + (area.width - width) / 2);
      window.y = Math.round(area.y + (area.height - height) / 2);
      window.restore = undefined;
    }
    this.focus(key);
    this.applyLayout();
    this.animations.restore(window.el, this.settings.get().windowRestoreEffect);
    this.onWindowsChange();
    this.refreshTitlebarButtons();
  }

  toggleFullscreen(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    const wasFullscreen = window.fullscreen;
    const display = this.displayForWindow(window);
    const area = this.workAreaFor(display);
    if (window.fullscreen) {
      const previous = window.preFullscreen;
      const normal = this.normalBox(window, area);
      // Rule-created fullscreen windows have no preFullscreen record, so
      // their existing maximized flag is the state to go back to.
      const returnMaximized = previous?.maximized ?? window.maximized;
      const returnSnap = previous?.snap ?? null;
      window.fullscreen = false;
      window.el.classList.remove("fullscreen");
      window.x = normal.x;
      window.y = normal.y;
      window.width = normal.width;
      window.height = normal.height;
      window.preFullscreen = undefined;
      if (returnMaximized) {
        // Keep the normal rectangle for the next unmaximize.
        window.maximized = true;
        window.snap = null;
        window.restore = normal;
      } else {
        window.maximized = false;
        window.snap = null;
        window.restore = undefined;
        if (returnSnap !== null) {
          this.applySnap(window, returnSnap, display);
        }
      }
    } else {
      // Always keep a normal rectangle: a maximized window's current bounds
      // are the work area, not a useful size to restore to.
      if (window.restore === undefined) {
        window.restore = this.normalBox(window, area);
      }
      window.preFullscreen = {
        maximized: window.maximized,
        snap: window.snap,
      };
      window.fullscreen = true;
      window.maximized = false;
      window.snap = null;
      window.el.classList.add("fullscreen");
    }
    if (display !== undefined) window.display = display.name;
    this.bringToFront(window, false);
    this.focus(key);
    this.applyLayout();
    this.sounds.play(wasFullscreen ? "windowRestore" : "windowMaximize");
    this.animations.restore(window.el, this.settings.get().windowRestoreEffect);
    this.onWindowsChange();
  }

  togglePin(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    window.pinned = !window.pinned;
    this.applyLayout();
    this.onWindowsChange();
    this.refreshTitlebarButtons();
  }

  moveToWorkspace(key: string, workspace: number): void {
    const window = this.windows.get(key);
    if (window === undefined || !Number.isFinite(workspace)) return;
    const limit = Math.max(1, Math.min(9, Math.round(this.settings.get().workspaces)));
    const target = Math.max(1, Math.min(limit, Math.round(workspace)));
    // Moving a window to the workspace it already occupies must not unpin it
    // or steal focus from the window the user is typing in.
    if (window.workspace === target) return;
    window.workspace = target;
    window.pinned = false;
    const hadFocus = this.focusedKey === key;
    this.applyLayout();
    if (hadFocus) this.restoreFocus(key);
    this.onWindowsChange();
    this.refreshTitlebarButtons();
  }

  snapWindow(key: string, zone: "left" | "right"): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    if (window.fullscreen) {
      window.fullscreen = false;
      window.el.classList.remove("fullscreen");
      window.preFullscreen = undefined;
    }
    if (this.settings.get().tilingMode) window.floating = true;
    this.focus(key);
    this.applySnap(window, zone, this.displayForWindow(window));
    this.animations.restore(window.el, this.settings.get().windowRestoreEffect);
    this.onWindowsChange();
  }

  centerWindow(key: string): void {
    const window = this.windows.get(key);
    if (window === undefined) return;
    const area = this.workAreaFor(this.displayForWindow(window));
    const wasFullscreen = window.fullscreen;
    if (window.fullscreen) {
      window.fullscreen = false;
      window.el.classList.remove("fullscreen");
    }
    if (this.settings.get().tilingMode) window.floating = true;
    if (window.maximized || wasFullscreen) {
      window.maximized = false;
      // Center the normal size, not the fullscreen/work-area rectangle.
      const normal = this.normalBox(window, area);
      window.width = normal.width;
      window.height = normal.height;
    }
    window.preFullscreen = undefined;
    window.snap = null;
    const width = Math.min(window.width, area.width);
    const height = Math.min(window.height, area.height);
    window.width = width;
    window.height = height;
    window.x = Math.round(area.x + (area.width - width) / 2);
    window.y = Math.round(area.y + (area.height - height) / 2);
    window.restore = undefined;
    this.focus(key);
    this.applyLayout();
    this.animations.restore(window.el, this.settings.get().windowRestoreEffect);
    this.onWindowsChange();
  }

  /**
   * Keep the active workspace and every window inside the workspace count
   * after the user shrinks it in Settings.
   */
  setWorkspaceCount(count: number): void {
    const limit = Math.max(1, Math.min(9, Math.round(count)));
    let changed = false;
    for (const window of this.windows.values()) {
      if (window.workspace > limit) {
        window.workspace = limit;
        changed = true;
      }
    }
    if (this.activeWorkspace > limit) {
      const previous = this.activeWorkspace;
      this.activeWorkspace = limit;
      this.onWorkspaceChange?.(previous, limit);
      changed = true;
    }
    if (!changed) return;
    if (this.overview) this.setOverview(false);
    this.applyLayout();
    const focused =
      this.focusedKey === undefined
        ? undefined
        : this.windows.get(this.focusedKey);
    if (focused === undefined || !this.focusable(focused)) this.restoreFocus();
    this.onWindowsChange();
  }

  switchWorkspace(workspace: number): void {
    const count = this.settings.get().workspaces;
    const next = clamp(workspace, 1, count);
    if (next === this.activeWorkspace) {
      // Pressing Meta+<current> after closing/minimizing the last window is a
      // natural "give me the keyboard back" gesture.
      if (this.focusedKey === undefined) this.restoreFocus();
      return;
    }
    this.finishWorkspaceTransition();
    const previous = this.activeWorkspace;
    const spec = this.workspaceEffect?.(previous, next);
    const exiting = new Set<string>();
    if (spec?.surface === "windows") {
      for (const window of this.windows.values()) {
        if (window.kind === "popup" || window.minimized || window.pinned) continue;
        if (window.workspace !== previous || window.el.style.display === "none") continue;
        exiting.add(window.key);
      }
    }
    this.workspaceTransition = spec === undefined
      ? null
      : {
          spec,
          from: previous,
          to: next,
          exiting,
          zIndex: new Map(),
          animations: [],
          finished: false,
        };
    this.activeWorkspace = next;
    const wasOverview = this.overview;
    this.overview = false;
    if (wasOverview) this.onOverviewChange?.(false);
    this.scrollX = 0;
    this.focusedKey = undefined;
    this.onWorkspaceChange?.(previous, next);
    // Show the target workspace and hand the keyboard to its top window.  The
    // old code only called focusShell(), so the old window kept focus or the
    // desk was left without any focused window.
    this.restoreFocus();
    this.onWindowsChange();
    if (this.workspaceTransition !== null) {
      this.runWorkspaceTransition(this.workspaceTransition);
    }
  }

  /**
   * Animate the switch. Window effects keep the outgoing cards on screen until
   * their slide ends; layer effects (cube) filter the whole WM layer instead.
   * All animations are optional and cancel back to the normal layout.
   */
  private runWorkspaceTransition(active: ActiveWorkspaceTransition): void {
    if (active.finished) return;
    const { spec } = active;
    try {
      if (spec.surface === "layer") {
        active.animations.push(
          this.layer.animate(
            [
              { filter: spec.filter(1) },
              { filter: spec.filter(0) },
            ],
            { duration: spec.duration, easing: spec.easing, fill: "both" },
          ),
        );
      } else {
        const direction = active.to > active.from ? 1 : -1;
        for (const key of [...active.exiting]) {
          const window = this.windows.get(key);
          if (window === undefined || window.el.style.display === "none") {
            active.exiting.delete(key);
            continue;
          }
          active.zIndex.set(key, window.el.style.zIndex);
          window.el.style.zIndex = "80";
          window.el.classList.add("workspace-exiting");
          active.animations.push(
            window.el.animate(
              [
                { transform: "translateX(0)", filter: "none", opacity: 1 },
                {
                  transform: `translateX(${-direction * spec.shift}px)`,
                  filter: spec.filter(1),
                  opacity: 0,
                },
              ],
              { duration: spec.duration, easing: spec.easing, fill: "both" },
            ),
          );
        }
        for (const window of this.windows.values()) {
          if (window.kind === "popup" || window.minimized || window.pinned) continue;
          if (window.workspace !== active.to || window.el.style.display === "none") continue;
          window.el.classList.add("workspace-entering");
          active.animations.push(
            window.el.animate(
              [
                {
                  transform: `translateX(${direction * spec.shift}px)`,
                  filter: spec.filter(1),
                  opacity: 0.2,
                },
                { transform: "translateX(0)", filter: "none", opacity: 1 },
              ],
              { duration: spec.duration, easing: spec.easing, fill: "both" },
            ),
          );
        }
      }
    } catch {
      if (this.workspaceTransition === active) this.finishWorkspaceTransition();
      return;
    }
    if (active.animations.length === 0) {
      if (this.workspaceTransition === active) this.finishWorkspaceTransition();
      return;
    }
    void Promise.allSettled(active.animations.map((animation) => animation.finished)).then(() => {
      if (this.workspaceTransition === active) this.finishWorkspaceTransition();
    });
  }

  /** Cancel or complete the active workspace slide without leaving stale cards. */
  private finishWorkspaceTransition(): void {
    const active = this.workspaceTransition;
    if (active === null || active.finished) return;
    active.finished = true;
    this.workspaceTransition = null;
    for (const animation of active.animations) {
      try {
        animation.cancel();
      } catch {
        // The element may already be gone.
      }
    }
    for (const key of active.exiting) {
      const window = this.windows.get(key);
      if (window === undefined) continue;
      window.el.classList.remove("workspace-exiting");
      const stillHidden =
        window.minimized ||
        (!window.pinned && window.workspace !== this.activeWorkspace) ||
        window.el.classList.contains("is-hidden");
      if (stillHidden) {
        window.el.style.display = "none";
        window.el.classList.add("is-hidden");
        this.reportBounds(window, true);
      }
      const zIndex = active.zIndex.get(key);
      if (zIndex !== undefined) window.el.style.zIndex = zIndex;
      else window.el.style.removeProperty("z-index");
    }
    for (const window of this.windows.values()) {
      window.el.classList.remove("workspace-entering");
    }
    if (active.spec.surface === "layer") {
      this.layer.style.removeProperty("filter");
    }
  }

  private overviewWindows(): ManagedWindow[] {
    return [...this.windows.values()]
      .filter(
        (window) =>
          window.kind !== "popup" &&
          (window.pinned || window.workspace === this.activeWorkspace),
      )
      .sort((first, second) => first.z - second.z);
  }

  setOverview(open: boolean): void {
    this.finishWorkspaceTransition();
    if (open && !this.overview) this.overviewReturnKey = this.focusedKey;
    this.overview = open;
    this.overviewScroll = 0;
    this.overviewReveal = true;
    if (open) {
      try {
        this.domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
      const visible = this.overviewWindows();
      this.overviewSelection =
        visible.find((window) => window.key === this.focusedKey)?.key ??
        visible[0]?.key;
    } else {
      this.overviewSelection = undefined;
    }
    this.applyLayout();
    this.onWindowsChange();
    this.onOverviewChange?.(open);
    // Escape/click on the background closes the overview without choosing a
    // card.  Return the keyboard to the window that had it before the overlay.
    if (!open && this.focusedKey === undefined) {
      const returnKey = this.overviewReturnKey;
      this.overviewReturnKey = undefined;
      const returnWindow =
        returnKey === undefined ? undefined : this.windows.get(returnKey);
      // The previously focused window may have been minimized, moved or put
      // in a close request while the overview was open; do not pull a hidden
      // window back just to give the keyboard a home.
      if (returnWindow !== undefined && this.focusable(returnWindow)) {
        this.focus(returnWindow.key);
      } else {
        this.restoreFocus();
      }
    }
  }

  /** Move the highlighted card in the overview without giving focus away. */
  cycleOverview(direction: 1 | -1): void {
    if (!this.overview) {
      this.setOverview(true);
      return;
    }
    const visible = this.overviewWindows();
    if (visible.length === 0) return;
    const current = visible.findIndex((window) => window.key === this.overviewSelection);
    const next = visible[(current + direction + visible.length) % visible.length];
    if (next === undefined) return;
    this.overviewSelection = next.key;
    this.overviewReveal = true;
    this.applyLayout();
  }

  /** Close the overview and raise the highlighted window. */
  activateOverview(): void {
    const key = this.overviewSelection ?? this.focusedKey;
    const wasOverview = this.overview;
    this.overview = false;
    this.overviewSelection = undefined;
    this.overviewReturnKey = undefined;
    if (wasOverview) this.onOverviewChange?.(false);
    this.applyLayout();
    if (key !== undefined && this.windows.has(key)) this.focus(key);
    this.onWindowsChange();
  }

  focusNext(direction: 1 | -1): void {
    const visible = [...this.windows.values()]
      .filter((window) => this.focusable(window))
      .sort((first, second) => first.z - second.z);
    if (visible.length === 0) return;
    const current = visible.findIndex((window) => window.key === this.focusedKey);
    const next = visible[(current + direction + visible.length) % visible.length];
    if (next !== undefined) this.focus(next.key);
  }

  cycleWorkspace(direction: 1 | -1): void {
    const count = this.settings.get().workspaces;
    const next = ((this.activeWorkspace - 1 + direction + count) % count) + 1;
    this.switchWorkspace(next);
  }

  workspaceOf(key: string): number | undefined {
    return this.windows.get(key)?.workspace;
  }

  /** Point a drag at the edge of a display, or return no zone. */
  private snapZoneAt(clientX: number, clientY: number): SnapZone | null {
    const settings = this.settings.get();
    if (!settings.snapEnabled) return null;
    const display =
      displayAt(this.displays(), clientX, clientY) ??
      nearestDisplay(this.displays(), clientX, clientY) ??
      this.primaryDisplay();
    const area =
      display === undefined
        ? { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }
        : { x: display.x, y: display.y, width: display.width, height: display.height };
    const edge = settings.snapThreshold;
    const left = clientX - area.x <= edge;
    const right = area.x + area.width - clientX <= edge;
    const top = clientY - area.y <= edge;
    const bottom = area.y + area.height - clientY <= edge;
    if (left && top) return "tl";
    if (right && top) return "tr";
    if (left && bottom) return "bl";
    if (right && bottom) return "br";
    if (left) return "left";
    if (right) return "right";
    if (top) return "top";
    return null;
  }

  private applySnap(window: ManagedWindow, zone: SnapZone | null, display?: DisplayLike): void {
    if (zone === null) {
      window.snap = null;
      return;
    }
    const target = display ?? this.displayForWindow(window);
    const area = this.workAreaFor(target);
    if (target !== undefined) window.display = target.name;
    // Capture the floating bounds only when entering a snap from normal
    // state; re-snapping keeps the original restore rectangle.
    if (window.snap === null && !window.maximized && window.restore === undefined) {
      window.restore = { x: window.x, y: window.y, width: window.width, height: window.height };
    }
    window.maximized = false;
    window.snap = zone;
    const halfW = Math.round((area.width - this.settings.get().gaps) / 2);
    const halfH = Math.round((area.height - this.settings.get().gaps) / 2);
    switch (zone) {
      case "left":
        Object.assign(window, { x: area.x, y: area.y, width: halfW, height: area.height });
        break;
      case "right":
        Object.assign(window, {
          x: area.x + halfW + this.settings.get().gaps,
          y: area.y,
          width: area.width - halfW - this.settings.get().gaps,
          height: area.height,
        });
        break;
      case "top":
        window.maximized = true;
        Object.assign(window, { x: area.x, y: area.y, width: area.width, height: area.height });
        break;
      case "tl":
        Object.assign(window, { x: area.x, y: area.y, width: halfW, height: halfH });
        break;
      case "tr":
        Object.assign(window, {
          x: area.x + halfW + this.settings.get().gaps,
          y: area.y,
          width: area.width - halfW - this.settings.get().gaps,
          height: halfH,
        });
        break;
      case "bl":
        Object.assign(window, {
          x: area.x,
          y: area.y + halfH + this.settings.get().gaps,
          width: halfW,
          height: area.height - halfH - this.settings.get().gaps,
        });
        break;
      case "br":
        Object.assign(window, {
          x: area.x + halfW + this.settings.get().gaps,
          y: area.y + halfH + this.settings.get().gaps,
          width: area.width - halfW - this.settings.get().gaps,
          height: area.height - halfH - this.settings.get().gaps,
        });
        break;
    }
    this.applyLayout();
  }

  private startDrag(event: PointerEvent, window: ManagedWindow): void {
    if (event.button !== 0) return;
    // A tiled window belongs to the layout.  Dragging it used to mark it
    // floating, which produced the overlapping, movable windows.  Float the
    // window explicitly (context menu) if it really needs to leave the tiles.
    if (this.settings.get().tilingMode && !window.floating) return;
    // Never leave two gestures alive: a lost pointerup would otherwise make
    // every later mouse move drag two windows at once.
    this.cancelPointerGesture?.();
    const pointerId = event.pointerId;
    let offsetX = event.clientX - window.x;
    let offsetY = event.clientY - window.y;
    if (window.maximized || window.fullscreen || window.snap !== null) {
      const dragArea = this.workAreaFor(this.displayForWindow(window));
      const restore = window.restore ?? {
        x: window.x,
        y: window.y,
        width: Math.max(MIN_WIDTH, Math.round((dragArea.width - this.settings.get().gaps) / 2)),
        height: window.height,
      };
      window.maximized = false;
      window.fullscreen = false;
      window.el.classList.remove("fullscreen");
      window.preFullscreen = undefined;
      window.snap = null;
      window.width = restore.width;
      window.height = restore.height;
      offsetX = (event.clientX - dragArea.x) / Math.max(1, dragArea.width) * window.width;
      offsetY = this.titlebarHeight() / 2;
      window.x = event.clientX - offsetX;
      window.y = event.clientY - offsetY;
      window.restore = undefined;
      this.applyLayout();
    }
    window.el.classList.add("dragging");
    this.animations.dragStart(window.el, this.settings.get().windowDragEffect, event);
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = window.x;
    const originY = window.y;
    let lastX = event.clientX;
    let lastY = event.clientY;
    let zone: SnapZone | null = null;
    let frame: number | null = null;
    let pending: PointerEvent | null = null;
    let finished = false;
    const applyMove = (moved: PointerEvent): void => {
      lastX = moved.clientX;
      lastY = moved.clientY;
      window.x = originX + (moved.clientX - startX);
      window.y = Math.max(this.virtualBounds().y, originY + (moved.clientY - startY));
      window.el.style.left = `${Math.round(window.x)}px`;
      window.el.style.top = `${Math.round(window.y)}px`;
      this.animations.dragMove(window.el, moved.movementX || moved.clientX - startX);
      zone = this.snapZoneAt(moved.clientX, moved.clientY);
      this.layer.dataset.snap = zone ?? "";
    };
    const flushMove = (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      const moved = pending;
      pending = null;
      if (moved !== null) applyMove(moved);
    };
    const cleanup = (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      pending = null;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      globalThis.removeEventListener("blur", onBlur);
      window.el.classList.remove("dragging");
      this.animations.dragEnd(window.el);
      this.layer.dataset.snap = "";
      if (this.cancelPointerGesture === cleanup) this.cancelPointerGesture = null;
    };
    const cancel = (ended?: PointerEvent): void => {
      if (ended !== undefined && ended.pointerId !== pointerId) return;
      if (finished) return;
      finished = true;
      cleanup();
      this.applyLayout();
      this.onWindowsChange();
    };
    const onBlur = (): void => cancel();
    const up = (ended?: PointerEvent): void => {
      if (ended !== undefined && ended.pointerId !== pointerId) return;
      if (finished) return;
      finished = true;
      flushMove();
      cleanup();
      const display = this.displayAtPoint(lastX, lastY) ?? this.displayForWindow(window);
      if (display !== undefined) window.display = display.name;
      this.applySnap(window, zone, display);
      this.applyLayout();
      this.onWindowsChange();
    };
    const move = (moved: PointerEvent): void => {
      if (moved.pointerId !== pointerId) return;
      // Pointerup can be lost over a webview/guest surface.  A move with no
      // button held means the drag is already over.
      if (moved.buttons === 0) {
        cancel(moved);
        return;
      }
      lastX = moved.clientX;
      lastY = moved.clientY;
      pending = moved;
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const latest = pending;
        pending = null;
        if (latest !== null && !finished) applyMove(latest);
      });
    };
    this.cancelPointerGesture = cleanup;
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    globalThis.addEventListener("blur", onBlur);
  }

  private startResize(event: PointerEvent, window: ManagedWindow, direction: string): void {
    if (event.button !== 0) return;
    if (this.settings.get().tilingMode && !window.floating) return;
    this.cancelPointerGesture?.();
    const pointerId = event.pointerId;
    window.maximized = false;
    window.fullscreen = false;
    window.el.classList.remove("fullscreen");
    window.preFullscreen = undefined;
    window.snap = null;
    window.restore = undefined;
    window.el.classList.add("resizing");
    window.surface.setAttribute("resizing", "");
    (window.surface as HTMLElement & { resizing?: boolean }).resizing = true;
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: window.x,
      top: window.y,
      width: window.width,
      height: window.height,
    };
    let frame: number | null = null;
    let pending: PointerEvent | null = null;
    let finished = false;
    const applyMove = (moved: PointerEvent): void => {
      const dx = moved.clientX - start.x;
      const dy = moved.clientY - start.y;
      let { left, top } = start;
      let width = start.width;
      let height = start.height;
      if (direction.includes("e")) width = start.width + dx;
      if (direction.includes("s")) height = start.height + dy;
      if (direction.includes("w")) {
        width = start.width - dx;
        left = start.left + dx;
      }
      if (direction.includes("n")) {
        height = start.height - dy;
        top = start.top + dy;
      }
      const minWidth = Math.max(MIN_WIDTH, window.minWidth);
      const minHeight = Math.max(MIN_HEIGHT, window.minHeight);
      if (width < minWidth) {
        if (direction.includes("w")) left -= minWidth - width;
        width = minWidth;
      }
      if (height < minHeight) {
        if (direction.includes("n")) top -= minHeight - height;
        height = minHeight;
      }
      window.x = left;
      window.y = top;
      window.width = width;
      window.height = height;
      window.el.style.left = `${Math.round(left)}px`;
      window.el.style.top = `${Math.round(top)}px`;
      window.el.style.width = `${Math.round(width)}px`;
      window.el.style.height = `${Math.round(height)}px`;
      this.reportBounds(window, false);
    };
    const flushMove = (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      const moved = pending;
      pending = null;
      if (moved !== null) applyMove(moved);
    };
    const cleanup = (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      pending = null;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      globalThis.removeEventListener("blur", onBlur);
      window.el.classList.remove("resizing");
      window.surface.removeAttribute("resizing");
      (window.surface as HTMLElement & { resizing?: boolean }).resizing = false;
      if (this.cancelPointerGesture === cleanup) this.cancelPointerGesture = null;
    };
    const cancel = (ended?: PointerEvent): void => {
      if (ended !== undefined && ended.pointerId !== pointerId) return;
      if (finished) return;
      finished = true;
      cleanup();
      this.applyLayout();
      this.onWindowsChange();
    };
    const onBlur = (): void => cancel();
    const up = (ended?: PointerEvent): void => {
      if (ended !== undefined && ended.pointerId !== pointerId) return;
      if (finished) return;
      finished = true;
      flushMove();
      cleanup();
      this.applyLayout();
      this.onWindowsChange();
    };
    const move = (moved: PointerEvent): void => {
      if (moved.pointerId !== pointerId) return;
      if (moved.buttons === 0) {
        cancel(moved);
        return;
      }
      pending = moved;
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const latest = pending;
        pending = null;
        if (latest !== null && !finished) applyMove(latest);
      });
    };
    this.cancelPointerGesture = cleanup;
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    globalThis.addEventListener("blur", onBlur);
  }

  /** Visible, non-popup windows on the active workspace, front to back. */
  visibleWindows(): ManagedWindow[] {
    return [...this.windows.values()]
      .filter(
        (window) =>
          window.kind !== "popup" &&
          !window.minimized &&
          (window.pinned || window.workspace === this.activeWorkspace),
      )
      .sort((first, second) => second.z - first.z);
  }

  operations(): { key: string; title: string; kind: ManagedKind; appId?: string }[] {
    return [...this.windows.values()]
      .filter((window) => window.kind !== "popup")
      .map(({ key, title, kind, appId }) => ({ key, title, kind, appId }));
  }
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const hashHue = (text: string): number => {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash % 360;
};
