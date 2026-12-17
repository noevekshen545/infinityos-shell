import type { Settings } from "./core";
import { h, icon, replace } from "./dom";
import type { ModalOptions, PromptOptions } from "./modal";
import {
  appendHistory,
  loadHistory,
  makeHistoryEntry,
  saveHistory,
  type FileHistoryKind,
} from "./files-history";
import { planTrashEntry, trashPaths as xdgTrashPaths } from "./files-trash";
import { WallpaperFilePicker, urlForPath } from "./wallpaper-picker";
import "./desktop-icons.css";

type CustomIcon =
  | { kind: "builtin"; icon: string }
  | { kind: "image"; path: string };

const CUSTOM_ICONS_KEY = "infinityos.domicile.desktop.icons.v1";

/**
 * Windows-class desktop icon layer.
 *
 * The layer is deliberately self contained: file discovery goes through the
 * shell command runner, all paths are single-quoted for `sh`, and every visual
 * piece lives in `desktop-icons.css`. Positions are stored per absolute path so
 * they survive refreshes, restarts and new files appearing on the desktop.
 */

export type DesktopSettings = Pick<
  Settings,
  "language" | "desktopAllowModify" | "desktopIconSize" | "desktopSort" | "shellDesign"
> &
  Partial<
    Pick<
      Settings,
      | "panelPosition"
      | "panelHeight"
      | "panelSideWidth"
      | "panelAutoHide"
      | "panelDesign"
      | "dock"
      | "dockSize"
      | "dockOffset"
      | "dockAutoHide"
      | "dockDesign"
      | "gaps"
    >
  >;

export type DesktopMenuItem = {
  label: string;
  icon?: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
  submenu?: readonly DesktopMenuItem[];
  action?: () => void;
};

type AppOption = {
  key: string;
  name: string;
  command: readonly string[];
  iconUrl?: string;
  mimeTypes?: readonly string[];
};

type DesktopEntry = {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  mtimeMs: number | undefined;
  extension: string;
};

type Point = { x: number; y: number };

type ClipboardState = {
  paths: string[];
  cut: boolean;
};

type InternalDrag = {
  paths: string[];
  startX: number;
  startY: number;
};

export type DesktopIconsOptions = {
  /** Full-size mount point between the wallpaper and the regular layers. */
  host: HTMLElement;
  /** The desktop root used for empty-area clicks, drops and focus checks. */
  surface: HTMLElement;
  run: (argv: string[]) => Promise<string>;
  /** Write a small text file (used for `.trashinfo`). */
  writeText?: (path: string, text: string) => Promise<unknown>;
  notify: (message: string) => void;
  confirm: (options: ModalOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
  openFile: (path: string) => void | Promise<void>;
  openFolder: (path: string) => void;
  openWith: (path: string) => void;
  getSettings: () => DesktopSettings;
  setSettings: (patch: Partial<DesktopSettings>) => void;
  openSettings: () => void;
  openDesktopSettings?: () => void;
  apps?: () => readonly AppOption[];
  launch?: (argv: readonly string[]) => void;
  /** Visible desktop rectangle, already inset by the panel and dock. */
  workArea?: () => { x: number; y: number; width: number; height: number };
  contextMenu: (event: MouseEvent, items: readonly DesktopMenuItem[]) => void;
  /** Let other surfaces (the Files window) refresh after a desktop mutation. */
  onChanged?: () => void;
};

const POSITIONS_KEY = "infinityos.domicile.desktop.positions.v1";
// One-time migration flag: older macOS builds saved left-anchored grid slots
// for sorted desktops because CSS pushed the icons to the right edge. Reflow
// those saved slots into the real right-anchored grid once.
const ANCHOR_MIGRATION_KEY = "infinityos.domicile.desktop.anchor.v1";
const FILES_MIME = "application/x-infinity-files";
const DESKTOP_MIME = "application/x-infinity-desktop-files";
const SORT_VALUES = ["name", "size", "type", "date", "none"] as const;
const ICON_SIZES = [40, 56, 72, 96] as const;

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".avif", ".ico"]);
const BUILTIN_ICONS = new Set([
  "folder",
  "file",
  "doc",
  "star",
  "spark",
  "code",
  "cloud",
  "download",
  "home",
  "terminal",
  "settings",
  "grid",
  "layers",
  "monitor",
  "globe",
  "database",
  "shield",
  "lock",
  "camera",
  "play",
  "clock",
  "calendar",
  "calculator",
  "user",
]);
const AUDIO_VIDEO_EXT = new Set([
  ".mp3", ".ogg", ".flac", ".wav", ".m4a", ".opus", ".mp4", ".mkv", ".webm", ".mov", ".avi", ".ts",
]);
const ARCHIVE_EXT = new Set([".zip", ".tar", ".gz", ".xz", ".7z", ".rar", ".zst", ".bz2", ".iso"]);
const CODE_EXT = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".json", ".css", ".html", ".py", ".rs", ".go", ".c", ".h", ".cpp",
  ".sh", ".toml", ".yaml", ".yml", ".md",
]);
const DOC_EXT = new Set([".txt", ".pdf", ".doc", ".docx", ".odt", ".rtf", ".xls", ".xlsx", ".csv", ".ppt", ".pptx"]);

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

const join = (base: string, name: string): string =>
  base === "/" ? `/${name}` : `${base.replace(/\/+$/, "")}/${name}`;

const parent = (path: string): string => {
  if (path === "/") return "/";
  const trimmed = path.replace(/\/+$/, "");
  const index = trimmed.lastIndexOf("/");
  return index <= 0 ? "/" : trimmed.slice(0, index);
};

const baseName = (path: string): string => path.replace(/\/+$/, "").split("/").pop() ?? path;

const extensionOf = (name: string): string => {
  const index = name.lastIndexOf(".");
  return index > 0 && index < name.length - 1 ? name.slice(index).toLowerCase() : "";
};

const splitExtension = (name: string): { stem: string; extension: string } => {
  const extension = extensionOf(name);
  return {
    stem: extension === "" ? name : name.slice(0, -extension.length),
    extension,
  };
};

const formatSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

const fileKind = (entry: DesktopEntry): string => {
  if (entry.directory) return "folder";
  if (IMAGE_EXT.has(entry.extension)) return "image";
  if (AUDIO_VIDEO_EXT.has(entry.extension)) return "media";
  if (ARCHIVE_EXT.has(entry.extension)) return "archive";
  if (CODE_EXT.has(entry.extension)) return "code";
  if (DOC_EXT.has(entry.extension)) return "doc";
  return "file";
};

const isDesktopDrag = (data: DataTransfer | null): boolean =>
  data !== null && data.types.includes(DESKTOP_MIME);

const hasFileDrag = (data: DataTransfer | null): boolean =>
  data !== null &&
  (data.types.includes(FILES_MIME) || data.types.includes(DESKTOP_MIME));

export class DesktopIcons {
  private readonly options: DesktopIconsOptions;
  private readonly layer: HTMLElement;
  private readonly surface: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly dropHighlight: HTMLElement;
  private readonly disposers: (() => void)[] = [];

  private entries: DesktopEntry[] = [];
  private readonly iconElements = new Map<string, HTMLElement>();
  private selected = new Set<string>();
  private anchorPath: string | null = null;
  private positions = new Map<string, Point>();
  private clipboard: ClipboardState | null = null;
  private internalDrag: InternalDrag | null = null;
  private home = "/home/infinity";
  private desktopPath = "/home/infinity/Desktop";
  private settingsSignature = "";
  private refreshSeq = 0;
  private refreshTimer: number | null = null;
  private resizeTimer: number | null = null;
  private dropTimer: number | null = null;
  private desktopActive = false;
  private destroyed = false;
  private propertiesClose: (() => void) | null = null;
  private readonly customIcons = new Map<string, CustomIcon>();
  private iconFilePicker: WallpaperFilePicker | null = null;

  constructor(options: DesktopIconsOptions) {
    this.options = options;
    this.layer = options.host;
    this.surface = options.surface;
    this.layer.classList.add("desktop-icons-layer");
    this.grid = h("div", {
      class: "desktop-icons-grid",
      attrs: { role: "listbox", "aria-multiselectable": "true" },
    });
    this.dropHighlight = h("div", { class: "desktop-drop-highlight", attrs: { "aria-hidden": "true" } });
    this.layer.append(this.grid, this.dropHighlight);
    this.loadPositions();
    this.loadCustomIcons();
    this.settingsSignature = this.signature();

    this.listen(this.surface, "pointerdown", (event) =>
      this.onSurfacePointerDown(event as PointerEvent),
    );
    this.listen(this.surface, "contextmenu", (event) =>
      this.onSurfaceContextMenu(event as MouseEvent),
    );
    this.listen(this.surface, "dragenter", (event) => this.onSurfaceDragEnter(event as DragEvent));
    this.listen(this.surface, "dragover", (event) => this.onSurfaceDragOver(event as DragEvent));
    this.listen(this.surface, "dragleave", (event) => this.onSurfaceDragLeave(event as DragEvent));
    this.listen(this.surface, "drop", (event) => this.onSurfaceDrop(event as DragEvent));
    this.listen(document, "pointerdown", (event) => this.trackDesktopFocus(event as PointerEvent), true);
    this.listen(document, "keydown", (event) => this.onKeyDown(event as KeyboardEvent), true);
    this.listen(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") this.refreshSoon();
    });
    this.listen(window, "focus", () => this.refreshSoon());
    this.listen(window, "resize", () => this.resizeSoon());
    this.listen(this.surface, "wheel", (event) => this.onWheel(event as WheelEvent));

    void this.refresh();
  }

  /** Close dialogs owned by the desktop layer (properties, menus). */
  closeOverlays(): void {
    this.propertiesClose?.();
    this.propertiesClose = null;
  }

  destroy(): void {
    this.destroyed = true;
    this.refreshSeq += 1;
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    if (this.dropTimer !== null) window.clearTimeout(this.dropTimer);
    this.refreshTimer = null;
    this.resizeTimer = null;
    this.dropTimer = null;
    this.closeOverlays();
    for (const off of this.disposers) off();
    this.disposers.length = 0;
    this.iconElements.clear();
    this.layer.replaceChildren();
  }

  /** Called by the shell whenever settings are applied. */
  updateSettings(): void {
    const signature = this.signature();
    if (signature === this.settingsSignature) return;
    const previous = this.signatureParts(this.settingsSignature);
    const next = this.signatureParts(signature);
    this.settingsSignature = signature;
    const sizeChanged = previous[2] !== next[2];
    const sortChanged = previous[3] !== next[3];
    const designChanged = previous[4] !== next[4];
    const layoutChanged = previous[5] !== next[5];
    const sort = this.settings().desktopSort;
    if (sortChanged) this.sortEntries(this.entries);
    if (sort !== "none" && (sortChanged || designChanged || layoutChanged || sizeChanged)) {
      // Choosing a sort command, switching packs or moving the panel/dock
      // rearranges the grid once, like Windows. Refreshes afterwards honour
      // the saved positions.
      this.reconcilePositions(true);
      this.savePositions();
    } else if (sizeChanged || layoutChanged) {
      for (const [path, point] of this.positions) {
        this.positions.set(path, this.clampPosition(point));
      }
      this.reconcilePositions(false);
      this.savePositions();
    }
    this.render();
  }

  /** Debounced refresh used by window focus and files-app callbacks. */
  refreshSoon(): void {
    if (this.destroyed) return;
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refresh();
    }, 1500);
  }

  async refresh(): Promise<void> {
    if (this.destroyed) return;
    const seq = ++this.refreshSeq;
    const homeOutput = await this.options.run(["sh", "-c", 'printf %s "$HOME"']);
    const home = homeOutput.trim() || this.home;
    this.home = home;
    const desktop = join(home, "Desktop");
    this.desktopPath = desktop;
    await this.options.run(["sh", "-c", `mkdir -p ${shq(desktop)} 2>/dev/null`]);
    const marker = "__INFINITY_DESKTOP_OK__";
    const script = `d=${shq(desktop)}; find "$d" -mindepth 1 -maxdepth 1 ! -name ".*" -printf "%f\\000%y\\000%s\\000%T@\\000%p\\000" 2>/dev/null && printf "${marker}\\000"`;
    const raw = await this.options.run(["sh", "-c", script]);
    if (this.destroyed || seq !== this.refreshSeq) return;

    const markerIndex = raw.lastIndexOf(marker);
    if (markerIndex < 0) return;
    const entries = this.parseEntries(raw.slice(0, markerIndex));
    this.sortEntries(entries);
    this.entries = entries;
    const live = new Set(entries.map((entry) => entry.path));
    for (const path of [...this.selected]) if (!live.has(path)) this.selected.delete(path);
    if (this.anchorPath !== null && !live.has(this.anchorPath)) this.anchorPath = null;
    const sort = this.settings().desktopSort;
    if (sort !== "none" && this.rightAnchoredIcons() && !this.anchorMigrationDone()) {
      this.reconcilePositions(true);
      this.markAnchorMigrationDone();
    } else {
      this.reconcilePositions(false);
    }
    this.savePositions();
    this.render();
  }

  /* ---------------------------------------------------------------- */
  /* Discovery and layout                                             */
  /* ---------------------------------------------------------------- */

  private parseEntries(raw: string): DesktopEntry[] {
    const parts = raw.split("\0");
    const entries: DesktopEntry[] = [];
    for (let index = 0; index + 4 < parts.length; index += 5) {
      const name = parts[index] ?? "";
      const kind = parts[index + 1] ?? "";
      const size = Number.parseFloat(parts[index + 2] ?? "0");
      const seconds = Number.parseFloat(parts[index + 3] ?? "0");
      const path = parts[index + 4] ?? "";
      if (name === "" || path === "") continue;
      entries.push({
        name,
        path,
        directory: kind === "d",
        size: Number.isFinite(size) ? size : 0,
        mtimeMs: Number.isFinite(seconds) ? seconds * 1000 : undefined,
        extension: extensionOf(name),
      });
    }
    return entries;
  }

  private sortEntries(entries: DesktopEntry[]): void {
    const language = this.settings().language;
    const collator = new Intl.Collator(language === "ru" ? "ru" : "en", {
      numeric: true,
      sensitivity: "base",
    });
    const sort = this.settings().desktopSort;
    entries.sort((left, right) => {
      if (left.directory !== right.directory) return left.directory ? -1 : 1;
      switch (sort) {
        case "size":
          return left.size - right.size || collator.compare(left.name, right.name);
        case "type":
          return (
            collator.compare(left.extension, right.extension) ||
            collator.compare(left.name, right.name)
          );
        case "date":
          return (right.mtimeMs ?? 0) - (left.mtimeMs ?? 0) || collator.compare(left.name, right.name);
        case "name":
        case "none":
        default:
          return collator.compare(left.name, right.name);
      }
    });
  }

  private tileSize(): { width: number; height: number; icon: number } {
    const iconSize = Math.max(40, Math.min(96, Math.round(this.settings().desktopIconSize)));
    return {
      icon: iconSize,
      width: Math.max(84, iconSize + 32),
      height: iconSize + 50,
    };
  }

  private metrics(): { width: number; height: number } {
    const width = this.layer.clientWidth || window.innerWidth || 1;
    const height = this.layer.clientHeight || window.innerHeight || 1;
    return { width: Math.max(1, width), height: Math.max(1, height) };
  }

  private workArea(): { x: number; y: number; width: number; height: number } {
    const override = this.options.workArea?.();
    if (override !== undefined) return override;
    const { width, height } = this.metrics();
    return { x: 0, y: 0, width, height };
  }

  private gridLayout(): {
    area: { x: number; y: number; width: number; height: number };
    tile: { width: number; height: number; icon: number };
    pad: number;
    columns: number;
    rows: number;
  } {
    const area = this.workArea();
    const tile = this.tileSize();
    const pad = 16;
    const usableWidth = Math.max(tile.width, area.width - pad * 2);
    const usableHeight = Math.max(tile.height, area.height - pad * 2);
    const columns = Math.max(1, Math.floor(usableWidth / tile.width));
    const visibleRows = Math.max(1, Math.floor(usableHeight / tile.height));
    // Overflow goes into extra rows inside the scrollable grid instead of
    // stacking every extra icon on the last visible slot.
    const rows = Math.max(visibleRows, Math.ceil(this.entries.length / columns), 1);
    return { area, tile, pad, columns, rows };
  }

  /** macOS mirrors the desktop grid to the right edge; other packs fill left. */
  private rightAnchoredIcons(): boolean {
    return this.settings().shellDesign === "macos";
  }

  private gridSlots(): Point[] {
    const layout = this.gridLayout();
    const slots: Point[] = [];
    // Every pack fills a column top-to-bottom, then moves to the next column;
    // macOS starts at the right edge and flows left, keeping all computed
    // columns inside the measured work area without overlapping.
    const rightAnchored = this.rightAnchoredIcons();
    const firstX = rightAnchored
      ? Math.max(
          layout.area.x + layout.pad,
          layout.area.x + layout.area.width - layout.pad - layout.tile.width,
        )
      : layout.area.x + layout.pad;
    const stepX = rightAnchored ? -layout.tile.width : layout.tile.width;
    for (let column = 0; column < layout.columns; column += 1) {
      const x = firstX + column * stepX;
      for (let row = 0; row < layout.rows; row += 1) {
        slots.push({
          x,
          y: layout.area.y + layout.pad + row * layout.tile.height,
        });
      }
    }
    return slots;
  }

  private clampPosition(position: Point): Point {
    const layout = this.gridLayout();
    const { area, tile, pad, rows } = layout;
    const minX = area.x + 8;
    const minY = area.y + 8;
    const maxX = Math.max(minX, area.x + area.width - tile.width - 8);
    const maxY = Math.max(
      minY,
      area.y + area.height - tile.height - 8,
      area.y + pad + (rows - 1) * tile.height,
    );
    return {
      x: Math.max(minX, Math.min(maxX, position.x)),
      y: Math.max(minY, Math.min(maxY, position.y)),
    };
  }

  private reconcilePositions(forceGrid: boolean): void {
    const slots = this.gridSlots();
    const tile = this.tileSize();
    if (forceGrid) {
      const next = new Map<string, Point>();
      this.entries.forEach((entry, index) => {
        const slot = slots[index] ?? slots[slots.length - 1] ?? { x: 16, y: 58 };
        next.set(entry.path, this.clampPosition(slot));
      });
      this.positions = next;
      return;
    }

    const used: Point[] = [];
    const next = new Map<string, Point>();
    for (const entry of this.entries) {
      const saved = this.positions.get(entry.path);
      if (saved === undefined) continue;
      const clamped = this.clampPosition(saved);
      if (used.some((point) =>
        Math.abs(point.x - clamped.x) < tile.width &&
        Math.abs(point.y - clamped.y) < tile.height
      )) {
        continue;
      }
      next.set(entry.path, clamped);
      used.push(clamped);
    }
    let slotIndex = 0;
    for (const entry of this.entries) {
      if (next.has(entry.path)) continue;
      while (
        slotIndex < slots.length &&
        used.some(
          (point) =>
            Math.abs(point.x - (slots[slotIndex]?.x ?? 0)) < tile.width &&
            Math.abs(point.y - (slots[slotIndex]?.y ?? 0)) < tile.height,
        )
      ) {
        slotIndex += 1;
      }
      const slot = slots[slotIndex] ?? slots[slots.length - 1] ?? { x: 16, y: 58 };
      const point = this.clampPosition(slot);
      next.set(entry.path, point);
      used.push(point);
      slotIndex += 1;
    }
    this.positions = next;
  }

  private loadPositions(): void {
    try {
      const parsed = JSON.parse(localStorage.getItem(POSITIONS_KEY) ?? "{}") as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      for (const [path, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!value || typeof value !== "object") continue;
        const point = value as { x?: unknown; y?: unknown };
        if (typeof point.x !== "number" || typeof point.y !== "number") continue;
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        this.positions.set(path, { x: point.x, y: point.y });
      }
    } catch {
      // Local storage is optional in previews.
    }
  }

  private savePositions(): void {
    try {
      const plain: Record<string, Point> = {};
      for (const entry of this.entries) {
        const point = this.positions.get(entry.path);
        if (point !== undefined) plain[entry.path] = { x: Math.round(point.x), y: Math.round(point.y) };
      }
      localStorage.setItem(POSITIONS_KEY, JSON.stringify(plain));
    } catch {
      // Ignore quota or disabled storage.
    }
  }

  private anchorMigrationDone(): boolean {
    try {
      return localStorage.getItem(ANCHOR_MIGRATION_KEY) === "1";
    } catch {
      return true;
    }
  }

  private markAnchorMigrationDone(): void {
    try {
      localStorage.setItem(ANCHOR_MIGRATION_KEY, "1");
    } catch {
      // Ignore quota or disabled storage.
    }
  }

  private resizeSoon(): void {
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = null;
      for (const [path, point] of this.positions) {
        this.positions.set(path, this.clampPosition(point));
      }
      this.reconcilePositions(false);
      this.savePositions();
      this.render();
    }, 140);
  }

  private onWheel(event: WheelEvent): void {
    if (event.deltaY === 0) return;
    if (!this.isSurfaceTarget(event.target)) return;
    const maximum = this.grid.scrollHeight - this.grid.clientHeight;
    if (maximum <= 0) return;
    const before = this.grid.scrollTop;
    this.grid.scrollTop = Math.max(0, Math.min(maximum, before + event.deltaY));
    if (this.grid.scrollTop !== before) event.preventDefault();
  }

  /* ---------------------------------------------------------------- */
  /* Rendering and selection                                          */
  /* ---------------------------------------------------------------- */

  private render(): void {
    const settings = this.settings();
    const layout = this.gridLayout();
    const { area, tile } = layout;
    this.layer.style.setProperty("--desk-icon-size", `${tile.icon}px`);
    this.layer.style.setProperty("--desk-tile-width", `${tile.width}px`);
    this.layer.style.setProperty("--desk-tile-height", `${tile.height}px`);
    this.layer.dataset.sort = settings.desktopSort;
    this.layer.classList.toggle("desktop-read-only", !settings.desktopAllowModify);

    // Keep the grid inside the work area so overflow scrolls instead of
    // drawing over the panel or dock. Icons are positioned relative to it.
    this.grid.style.left = `${area.x}px`;
    this.grid.style.top = `${area.y}px`;
    this.grid.style.width = `${area.width}px`;
    this.grid.style.height = `${area.height}px`;
    this.grid.style.overflowX = "auto";
    this.grid.style.overflowY = "auto";
    this.grid.style.pointerEvents = "auto";
    this.grid.style.setProperty("scrollbar-width", "none");

    const scrollTop = this.grid.scrollTop;
    const scrollLeft = this.grid.scrollLeft;
    this.iconElements.clear();
    const nodes = this.entries.map((entry) => this.renderIcon(entry, tile, area));
    replace(this.grid, ...nodes);
    this.grid.scrollTop = scrollTop;
    this.grid.scrollLeft = scrollLeft;
    this.updateSelectionClasses();
  }

  private renderIcon(
    entry: DesktopEntry,
    tile: { width: number; height: number; icon: number },
    origin: Point,
  ): HTMLElement {
    const position = this.positions.get(entry.path) ?? {
      x: origin.x + 16,
      y: origin.y + 16,
    };
    const draggable = this.settings().desktopAllowModify;
    const element = h("div", {
      class: "desktop-icon",
      attrs: {
        role: "option",
        tabindex: "0",
        title: entry.name,
        "aria-label": entry.name,
        draggable: draggable ? "true" : undefined,
      },
      dataset: { path: entry.path, kind: fileKind(entry) },
      style: {
        left: `${position.x - origin.x}px`,
        top: `${position.y - origin.y}px`,
        width: `${tile.width}px`,
        height: `${tile.height}px`,
      },
    });
    const visual = h(
      "div",
      { class: "desktop-icon-visual" },
      this.iconElement(entry, Math.round(tile.icon * 0.9)),
    );
    const label = h("span", { class: "desktop-icon-label", text: entry.name });
    element.append(visual, label);

    element.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      this.desktopActive = true;
      this.selectFromIcon(entry, event);
      if (event.currentTarget instanceof HTMLElement) {
        event.currentTarget.focus({ preventScroll: true });
      }
    });
    element.addEventListener("focus", () => {
      this.desktopActive = true;
      if (!this.selected.has(entry.path)) {
        this.selected.clear();
        this.selected.add(entry.path);
        this.anchorPath = entry.path;
        this.updateSelectionClasses();
      }
    });
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      this.openEntry(entry);
    });
    element.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openEntry(entry);
    });
    element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.onIconContextMenu(event, entry);
    });
    element.addEventListener("dragstart", (event) => this.onIconDragStart(event, entry));
    element.addEventListener("dragend", () => this.endDrag());
    this.iconElements.set(entry.path, element);
    return element;
  }

  private selectFromIcon(entry: DesktopEntry, event: PointerEvent | MouseEvent): void {
    const control = event.ctrlKey || event.metaKey;
    const shift = event.shiftKey;
    if (shift && this.anchorPath !== null) {
      const anchor = this.entries.findIndex((item) => item.path === this.anchorPath);
      const index = this.entries.findIndex((item) => item.path === entry.path);
      if (anchor >= 0 && index >= 0) {
        if (!control) this.selected.clear();
        const start = Math.min(anchor, index);
        const end = Math.max(anchor, index);
        for (let position = start; position <= end; position += 1) {
          const item = this.entries[position];
          if (item !== undefined) this.selected.add(item.path);
        }
        this.updateSelectionClasses();
        return;
      }
    }
    if (control) {
      if (this.selected.has(entry.path)) {
        this.selected.delete(entry.path);
      } else {
        this.selected.add(entry.path);
      }
      this.anchorPath = entry.path;
    } else if (!this.selected.has(entry.path)) {
      this.selected.clear();
      this.selected.add(entry.path);
      this.anchorPath = entry.path;
    } else {
      this.anchorPath = entry.path;
    }
    this.updateSelectionClasses();
  }

  private updateSelectionClasses(): void {
    for (const [path, node] of this.iconElements) {
      const active = this.selected.has(path);
      node.classList.toggle("selected", active);
      node.setAttribute("aria-selected", active ? "true" : "false");
      node.classList.toggle(
        "cut",
        active && this.clipboard !== null && this.clipboard.cut && this.clipboard.paths.includes(path),
      );
    }
  }

  private tileFor(path: string): HTMLElement | null {
    return this.iconElements.get(path) ?? null;
  }

  private selectedEntries(): DesktopEntry[] {
    return this.entries.filter((entry) => this.selected.has(entry.path));
  }

  private selectAll(): void {
    this.selected = new Set(this.entries.map((entry) => entry.path));
    this.anchorPath = this.entries[0]?.path ?? null;
    this.updateSelectionClasses();
  }

  private clearSelection(): void {
    if (this.selected.size === 0) return;
    this.selected.clear();
    this.anchorPath = null;
    this.updateSelectionClasses();
  }

  /* ---------------------------------------------------------------- */
  /* Empty desktop: rubber band, context menu, drag and drop          */
  /* ---------------------------------------------------------------- */

  private isSurfaceTarget(target: EventTarget | null): target is Element {
    if (!(target instanceof Element)) return false;
    return (
      target === this.surface ||
      target === this.layer ||
      target.classList.contains("desktop-icons-layer") ||
      target.closest(".wallpaper") !== null ||
      this.grid.contains(target)
    );
  }

  private onSurfacePointerDown(event: PointerEvent): void {
    this.desktopActive = true;
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".desktop-icon") !== null) return;
    if (!this.isSurfaceTarget(target)) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) active.blur();
    event.preventDefault();

    const control = event.ctrlKey || event.metaKey || event.shiftKey;
    const base = control ? new Set(this.selected) : new Set<string>();
    if (!control) {
      this.selected.clear();
      this.anchorPath = null;
      this.updateSelectionClasses();
    }

    const layerRect = this.layer.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const band = h("div", { class: "desktop-selection-band", attrs: { "aria-hidden": "true" } });
    this.layer.append(band);
    let moved = false;
    let finished = false;
    let frame: number | null = null;
    let pending: PointerEvent | null = null;

    // Measure the tiles once, when the band starts.  Doing a full
    // querySelectorAll + getBoundingClientRect pass for every icon on every
    // pointermove forced a layout per icon and made the cursor stutter.
    type BandTile = { path: string; left: number; top: number; right: number; bottom: number };
    let tilesDirty = false;
    let tiles: BandTile[] = [];
    const measureTiles = (): void => {
      tilesDirty = false;
      tiles = [];
      for (const entry of this.entries) {
        const tile = this.tileFor(entry.path);
        if (tile === null) continue;
        const rect = tile.getBoundingClientRect();
        tiles.push({
          path: entry.path,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
        });
      }
    };
    measureTiles();
    const onScroll = (): void => {
      tilesDirty = true;
    };
    this.grid.addEventListener("scroll", onScroll, { passive: true });

    const applyPointer = (pointer: PointerEvent): void => {
      if (tilesDirty) measureTiles();
      const dx = pointer.clientX - startX;
      const dy = pointer.clientY - startY;
      if (!moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      moved = true;
      const left = Math.min(startX, pointer.clientX);
      const top = Math.min(startY, pointer.clientY);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      band.style.left = `${left - layerRect.left}px`;
      band.style.top = `${top - layerRect.top}px`;
      band.style.width = `${width}px`;
      band.style.height = `${height}px`;
      const next = new Set(base);
      for (const tile of tiles) {
        const intersects =
          tile.right >= left &&
          tile.left <= left + width &&
          tile.bottom >= top &&
          tile.top <= top + height;
        if (intersects) next.add(tile.path);
      }
      this.selected = next;
      this.updateSelectionClasses();
    };

    const flush = (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      const pointer = pending;
      pending = null;
      if (pointer !== null) applyPointer(pointer);
    };

    const finish = (pointer?: PointerEvent): void => {
      if (finished) return;
      if (pointer !== undefined && pointer.pointerId !== pointerId) return;
      finished = true;
      flush();
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", finish);
      document.removeEventListener("pointercancel", finish);
      this.grid.removeEventListener("scroll", onScroll);
      window.removeEventListener("blur", onBlur);
      band.remove();
      if (!moved && !control) this.clearSelection();
    };

    const onBlur = (): void => finish();

    const move = (pointer: PointerEvent): void => {
      if (pointer.pointerId !== pointerId) return;
      // A lost pointerup (for example over a webview guest) leaves these
      // document listeners installed.  Once no button is held, the gesture is
      // over; otherwise every later mouse move would keep scanning tiles.
      if (pointer.buttons === 0) {
        finish(pointer);
        return;
      }
      pending = pointer;
      if (frame === null) {
        frame = requestAnimationFrame(() => {
          frame = null;
          const latest = pending;
          pending = null;
          if (latest !== null && !finished) applyPointer(latest);
        });
      }
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    window.addEventListener("blur", onBlur);
  }

  private onSurfaceContextMenu(event: MouseEvent): void {
    if (document.body.classList.contains("inspector-active")) return;
    if (document.body.classList.contains("constructor-active")) return;
    if (document.querySelector(".modal-backdrop, .customization") !== null) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".desktop-icon") !== null) return;
    if (!this.isSurfaceTarget(target)) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) active.blur();
    event.preventDefault();
    event.stopPropagation();
    this.desktopActive = true;
    if (this.selected.size > 0) this.clearSelection();
    this.showDesktopMenu(event);
  }

  private showDesktopMenu(event: MouseEvent): void {
    const settings = this.settings();
    const modify = settings.desktopAllowModify;
    const canPaste = this.clipboard !== null && this.clipboard.paths.length > 0;
    const sortItems = SORT_VALUES.map((value) => ({
      label: this.sortLabel(value),
      checked: settings.desktopSort === value,
      action: () => {
        this.options.setSettings({ desktopSort: value });
        this.updateSettings();
      },
    }));
    const sizeItems = ICON_SIZES.map((value) => ({
      label: this.sizeLabel(value),
      checked: Math.round(settings.desktopIconSize) === value,
      action: () => {
        this.options.setSettings({ desktopIconSize: value });
        this.updateSettings();
      },
    }));
    const items: DesktopMenuItem[] = [
      {
        label: this.text("Создать папку", "New folder"),
        icon: "folder",
        disabled: !modify,
        action: () => void this.createFolder(),
      },
      {
        label: this.text("Создать файл", "New file"),
        icon: "file",
        disabled: !modify,
        action: () => void this.createFile(),
      },
      { label: "", separator: true },
      {
        label: this.text("Вставить", "Paste"),
        icon: "paste",
        shortcut: "Ctrl+V",
        disabled: !modify || !canPaste,
        action: () => void this.paste(),
      },
      {
        label: this.text("Выделить всё", "Select all"),
        icon: "check",
        shortcut: "Ctrl+A",
        action: () => this.selectAll(),
      },
      {
        label: this.text("Обновить", "Refresh"),
        icon: "refresh",
        shortcut: "F5",
        action: () => void this.refresh(),
      },
      { label: "", separator: true },
      {
        label: this.text("Сортировка", "Sort by"),
        icon: "layers",
        disabled: !modify,
        submenu: sortItems,
      },
      {
        label: this.text("Размер значков", "Icon size"),
        icon: "grid",
        disabled: !modify,
        submenu: sizeItems,
      },
      { label: "", separator: true },
      {
        label: this.text("Открыть терминал", "Open terminal"),
        icon: "terminal",
        action: () => void this.options.run(["foot", "--working-directory", this.desktopPath]),
      },
      {
        label: this.text("Настройки экрана", "Display settings"),
        icon: "monitor",
        action: () => this.options.openSettings(),
      },
      {
        label: this.text("Настройки рабочего стола", "Desktop settings"),
        icon: "settings",
        action: () => (this.options.openDesktopSettings ?? this.options.openSettings)(),
      },
      { label: "", separator: true },
      {
        label: this.text("Свойства", "Properties"),
        icon: "info",
        action: () => this.openProperties([this.desktopPath]),
      },
    ];
    this.options.contextMenu(event, items);
  }

  private onSurfaceDragEnter(event: DragEvent): void {
    if (!hasFileDrag(event.dataTransfer) || isDesktopDrag(event.dataTransfer)) return;
    const target = event.target;
    if (!this.isSurfaceTarget(target)) return;
    this.showDropHighlight();
  }

  private onSurfaceDragOver(event: DragEvent): void {
    const data = event.dataTransfer;
    if (!hasFileDrag(data)) return;
    const internal = isDesktopDrag(data);
    if (!internal) {
      const target = event.target;
      if (!this.isSurfaceTarget(target)) return;
    }
    event.preventDefault();
    if (data !== null) data.dropEffect = internal ? "move" : "copy";
    if (!internal) this.showDropHighlight();
  }

  private onSurfaceDragLeave(event: DragEvent): void {
    if (!hasFileDrag(event.dataTransfer) || isDesktopDrag(event.dataTransfer)) return;
    const related = event.relatedTarget;
    if (related instanceof Node && this.surface.contains(related)) return;
    this.hideDropHighlight();
  }

  private showDropHighlight(): void {
    this.dropHighlight.classList.add("visible");
    if (this.dropTimer !== null) window.clearTimeout(this.dropTimer);
    this.dropTimer = window.setTimeout(() => {
      this.dropTimer = null;
      this.dropHighlight.classList.remove("visible");
    }, 220);
  }

  private hideDropHighlight(): void {
    if (this.dropTimer !== null) window.clearTimeout(this.dropTimer);
    this.dropTimer = null;
    this.dropHighlight.classList.remove("visible");
  }

  private onSurfaceDrop(event: DragEvent): void {
    this.hideDropHighlight();
    const data = event.dataTransfer;
    if (data === null) return;
    if (isDesktopDrag(data)) {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(".window, .panel, .dock, .popover, .modal-backdrop, .customization") !== null
      ) {
        return;
      }
      event.preventDefault();
      if (!this.settings().desktopAllowModify) {
        this.blocked();
        return;
      }
      const drag = this.internalDrag;
      this.internalDrag = null;
      if (drag === null) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      const points = drag.paths
        .map((path) => this.positions.get(path))
        .filter((point): point is Point => point !== undefined);
      if (points.length === 0) return;
      const layout = this.gridLayout();
      const { area, tile, pad, rows } = layout;
      const minX = Math.min(...points.map((point) => point.x));
      const minY = Math.min(...points.map((point) => point.y));
      const maxX = Math.max(...points.map((point) => point.x));
      const maxY = Math.max(...points.map((point) => point.y));
      const minTopX = area.x + 8;
      const minTopY = area.y + 8;
      const maxTopX = Math.max(minTopX, area.x + area.width - tile.width - 8);
      const maxTopY = Math.max(
        minTopY,
        area.y + area.height - tile.height - 8,
        area.y + pad + (rows - 1) * tile.height,
      );
      const minDx = minTopX - minX;
      const maxDx = maxTopX - maxX;
      const minDy = minTopY - minY;
      const maxDy = maxTopY - maxY;
      const limit = (value: number, minimum: number, maximum: number): number =>
        minimum <= maximum ? Math.max(minimum, Math.min(maximum, value)) : value;
      const finalDx = limit(dx, minDx, maxDx);
      const finalDy = limit(dy, minDy, maxDy);
      for (const path of drag.paths) {
        const point = this.positions.get(path);
        if (point === undefined) continue;
        this.positions.set(path, { x: point.x + finalDx, y: point.y + finalDy });
      }
      this.savePositions();
      this.render();
      return;
    }
    if (!data.types.includes(FILES_MIME)) return;
    const target = event.target;
    if (!this.isSurfaceTarget(target)) return;
    event.preventDefault();
    const paths = this.parsePathPayload(data.getData(FILES_MIME));
    if (paths.length > 0) void this.copyIntoDesktop(paths);
  }

  /* ---------------------------------------------------------------- */
  /* Icon dragging                                                    */
  /* ---------------------------------------------------------------- */

  private onIconDragStart(event: DragEvent, entry: DesktopEntry): void {
    if (!this.settings().desktopAllowModify) {
      event.preventDefault();
      this.blocked();
      return;
    }
    if (!this.selected.has(entry.path)) {
      this.selected.clear();
      this.selected.add(entry.path);
      this.anchorPath = entry.path;
      this.updateSelectionClasses();
    }
    const paths = this.entries
      .filter((item) => this.selected.has(item.path))
      .map((item) => item.path);
    const data = event.dataTransfer;
    if (data === null || paths.length === 0) {
      event.preventDefault();
      return;
    }
    this.internalDrag = { paths, startX: event.clientX, startY: event.clientY };
    data.effectAllowed = "copyMove";
    const payload = JSON.stringify(paths);
    data.setData(DESKTOP_MIME, payload);
    data.setData(FILES_MIME, payload);
    data.setData("text/plain", paths.join("\n"));
    data.setData(
      "text/uri-list",
      paths.map((path) => `file://${path.split("/").map(encodeURIComponent).join("/")}`).join("\r\n"),
    );
    const ghost = h(
      "div",
      { class: "desktop-drag-ghost" },
      icon(paths.length > 1 ? "layers" : entry.directory ? "folder" : "file", 20),
      h("span", {
        text:
          paths.length > 1
            ? this.text(`Элементов: ${paths.length}`, `${paths.length} items`)
            : entry.name,
      }),
    );
    document.body.append(ghost);
    try {
      data.setDragImage(ghost, 18, 18);
    } catch {
      // Older WebKit builds may not support custom drag images.
    }
    window.setTimeout(() => ghost.remove(), 160);
    for (const path of paths) this.tileFor(path)?.classList.add("dragging-source");
  }

  private endDrag(): void {
    this.internalDrag = null;
    for (const node of this.grid.querySelectorAll(".desktop-icon.dragging-source")) {
      node.classList.remove("dragging-source");
    }
  }

  /* ---------------------------------------------------------------- */
  /* Icon context menu                                                */
  /* ---------------------------------------------------------------- */

  private onIconContextMenu(event: MouseEvent, entry: DesktopEntry): void {
    this.desktopActive = true;
    if (!this.selected.has(entry.path)) {
      this.selected.clear();
      this.selected.add(entry.path);
      this.anchorPath = entry.path;
      this.updateSelectionClasses();
    }
    const selected = this.selectedEntries();
    const targets = selected.length > 0 ? selected : [entry];
    const modify = this.settings().desktopAllowModify;
    const single = targets.length === 1 ? targets[0] : undefined;
    const items: DesktopMenuItem[] = [
      {
        label: this.text("Открыть", "Open"),
        icon: entry.directory ? "folder" : "file",
        action: () => this.openEntry(entry),
      },
    ];
    if (!entry.directory) {
      const apps = this.options.apps?.() ?? [];
      const submenu: DesktopMenuItem[] =
        apps.length > 0
          ? apps.map((app) => ({
              label: app.name,
              icon: "apps",
              action: () => this.launchApp(app, entry.path),
            }))
          : [
              {
                label: this.text("Системное приложение", "System default"),
                icon: "apps",
                action: () => this.options.openWith(entry.path),
              },
            ];
      items.push({
        label: this.text("Открыть с помощью…", "Open with…"),
        icon: "apps",
        submenu,
      });
    }
    items.push({ label: "", separator: true });
    items.push({
      label: this.text("Вырезать", "Cut"),
      shortcut: "Ctrl+X",
      disabled: !modify,
      action: () => this.copySelection(true),
    });
    items.push({
      label: this.text("Копировать", "Copy"),
      icon: "clipboard",
      shortcut: "Ctrl+C",
      action: () => this.copySelection(false),
    });
    items.push({
      label: this.text("Переименовать…", "Rename…"),
      icon: "pointer",
      shortcut: "F2",
      disabled: !modify || single === undefined,
      action: () => {
        if (single !== undefined) void this.rename(single);
      },
    });
    items.push({
      label: this.text("Переместить в корзину", "Move to Trash"),
      icon: "trash",
      shortcut: "Delete",
      disabled: !modify,
      action: () => void this.removeEntries(targets, false),
    });
    items.push({
      label: this.text("Удалить навсегда…", "Delete permanently…"),
      icon: "warning",
      danger: true,
      disabled: !modify,
      action: () => void this.removeEntries(targets, true),
    });

    const sendTargets = [
      { label: this.text("Рабочий стол", "Desktop"), path: this.desktopPath },
      { label: this.text("Документы", "Documents"), path: join(this.home, "Documents") },
      { label: this.text("Домашняя папка", "Home"), path: this.home },
    ]
      .filter((item) => targets.some((target) => parent(target.path) !== item.path))
      .map((item) => ({
        label: item.label,
        icon: "folder",
        action: () => void this.copyPaths(targets.map((target) => target.path), item.path),
      }));
    if (sendTargets.length > 0) {
      items.push({
        label: this.text("Отправить", "Send to"),
        icon: "download",
        submenu: sendTargets,
      });
    }
    items.push({ label: "", separator: true });
    items.push({
      label: this.text("Свойства", "Properties"),
      icon: "info",
      action: () => this.openProperties(targets.map((target) => target.path)),
    });
    this.options.contextMenu(event, items);
  }

  private launchApp(app: AppOption, path: string): void {
    const command = app.command
      .map((argument) => argument.replace(/%[fFuU]/g, path))
      .filter((argument) => !/^%[a-zA-Z]$/.test(argument));
    if (!app.command.some((argument) => /%[fFuU]/.test(argument))) command.push(path);
    try {
      if (this.options.launch !== undefined) this.options.launch(command);
      else void this.options.run([...command]).catch((error) => {
        this.options.notify(error instanceof Error ? error.message : String(error));
      });
    } catch (error) {
      this.options.notify(error instanceof Error ? error.message : String(error));
    }
  }

  private openEntry(entry: DesktopEntry): void {
    if (entry.directory) this.options.openFolder(entry.path);
    else void this.options.openFile(entry.path);
  }

  /* ---------------------------------------------------------------- */
  /* Keyboard                                                         */
  /* ---------------------------------------------------------------- */

  private trackDesktopFocus(event: PointerEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) {
      this.desktopActive = false;
      return;
    }
    this.desktopActive =
      target.closest(".desktop-icon") !== null ||
      target === this.surface ||
      target.classList.contains("desktop-icons-layer") ||
      this.grid.contains(target) ||
      target.closest(".wallpaper") !== null;
  }

  private keyboardAllowed(event: KeyboardEvent): boolean {
    if (!this.desktopActive) return false;
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    ) {
      return false;
    }
    if (document.querySelector(".modal-backdrop, .customization, .context-menu, .desktop-props-backdrop") !== null) return false;
    if (document.body.classList.contains("inspector-active")) return false;
    if (document.body.classList.contains("constructor-active")) return false;
    if (this.surface.classList.contains("launcher-open")) return false;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest(".window, .panel, .dock, .popover") !== null) {
      return false;
    }
    return true;
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (!this.keyboardAllowed(event)) return;
    const control = event.ctrlKey || event.metaKey;
    const key = event.key;
    const focusedIcon =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>(".desktop-icon")
        : null;
    if (
      focusedIcon !== null &&
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)
    ) {
      const icons = [...this.grid.querySelectorAll<HTMLElement>(".desktop-icon")];
      const index = icons.indexOf(focusedIcon);
      if (index >= 0 && icons.length > 0) {
        event.preventDefault();
        const next =
          key === "Home"
            ? 0
            : key === "End"
              ? icons.length - 1
              : (index + (key === "ArrowRight" || key === "ArrowDown" ? 1 : -1) + icons.length) %
                icons.length;
        icons[next]?.focus();
        return;
      }
    }
    if (key === "Escape") {
      if (this.selected.size > 0) {
        event.preventDefault();
        this.clearSelection();
      }
      return;
    }
    if (key === "F5") {
      event.preventDefault();
      void this.refresh();
      return;
    }
    if (control && key.toLowerCase() === "a") {
      event.preventDefault();
      this.selectAll();
      return;
    }
    if (control && key.toLowerCase() === "c") {
      if (this.selected.size > 0) {
        event.preventDefault();
        this.copySelection(false);
      }
      return;
    }
    if (control && key.toLowerCase() === "x") {
      if (this.selected.size > 0) {
        event.preventDefault();
        this.copySelection(true);
      }
      return;
    }
    if (control && key.toLowerCase() === "v") {
      if (this.clipboard !== null) {
        event.preventDefault();
        void this.paste();
      }
      return;
    }
    if (key === "Delete") {
      if (this.selected.size > 0) {
        event.preventDefault();
        if (!this.settings().desktopAllowModify) this.blocked();
        else void this.removeEntries(this.selectedEntries());
      }
      return;
    }
    if (key === "F2") {
      if (this.selected.size === 0) return;
      event.preventDefault();
      if (!this.settings().desktopAllowModify) {
        this.blocked();
        return;
      }
      const entries = this.selectedEntries();
      if (entries.length !== 1) {
        this.options.notify(
          this.text("Переименовать можно только один элемент", "Select one item to rename"),
        );
        return;
      }
      const entry = entries[0];
      if (entry !== undefined) void this.rename(entry);
      return;
    }
    if (key === "Enter") {
      const entries = this.selectedEntries();
      const entry = entries[0];
      if (entry === undefined) return;
      event.preventDefault();
      this.openEntry(entry);
    }
  }

  /* ---------------------------------------------------------------- */
  /* File operations                                                  */
  /* ---------------------------------------------------------------- */

  private selectedPaths(): string[] {
    return this.selectedEntries().map((entry) => entry.path);
  }

  private copySelection(cut: boolean): void {
    const paths = this.selectedPaths();
    if (paths.length === 0) return;
    if (cut && !this.settings().desktopAllowModify) {
      this.blocked();
      return;
    }
    this.clipboard = { paths, cut };
    this.options.notify(
      cut
        ? this.text(`Вырезано: ${paths.length}`, `Cut: ${paths.length}`)
        : this.text(`Скопировано: ${paths.length}`, `Copied: ${paths.length}`),
    );
    this.updateSelectionClasses();
  }

  private async paste(): Promise<void> {
    if (!this.settings().desktopAllowModify) {
      this.blocked();
      return;
    }
    const clipboard = this.clipboard;
    if (clipboard === null || clipboard.paths.length === 0) return;
    let done = 0;
    let failed = 0;
    for (const source of clipboard.paths) {
      if (!(await this.pathExists(source))) continue;
      if (this.desktopPath === source || this.desktopPath.startsWith(`${source}/`)) continue;
      if (clipboard.cut && parent(source) === this.desktopPath) {
        done += 1;
        continue;
      }
      const directory = await this.isDirectory(source);
      const target = await this.uniqueTarget(this.desktopPath, baseName(source), directory);
      const command = clipboard.cut
        ? `mv -- ${shq(source)} ${shq(target)} 2>&1`
        : `cp -a -- ${shq(source)} ${shq(target)} 2>&1`;
      const output = await this.options.run(["sh", "-c", command]);
      if (output.trim() === "") done += 1;
      else failed += 1;
    }
    this.recordHistory(clipboard.cut ? "move" : "copy", clipboard.paths, {
      target: this.desktopPath,
      ok: failed === 0,
      detail: failed > 0 ? `${failed}` : undefined,
    });
    if (clipboard.cut) this.clipboard = null;
    await this.refresh();
    this.options.onChanged?.();
    if (done > 0) this.options.notify(this.text(`Вставлено: ${done}`, `Pasted: ${done}`));
    if (failed > 0) {
      this.options.notify(this.text(`Не удалось вставить: ${failed}`, `Could not paste: ${failed}`));
    }
  }

  private async copyIntoDesktop(paths: readonly string[]): Promise<void> {
    if (!this.settings().desktopAllowModify) {
      this.blocked();
      return;
    }
    const unique = [...new Set(paths)].filter(
      (path) =>
        path !== this.desktopPath &&
        !path.startsWith(`${this.desktopPath}/`) &&
        path !== this.home &&
        !this.desktopPath.startsWith(`${path}/`),
    );
    if (unique.length === 0) return;
    await this.options.run(["sh", "-c", `mkdir -p ${shq(this.desktopPath)} 2>/dev/null`]);
    let done = 0;
    let failed = 0;
    for (const source of unique) {
      if (!(await this.pathExists(source))) continue;
      const directory = await this.isDirectory(source);
      const target = await this.uniqueTarget(this.desktopPath, baseName(source), directory);
      const output = await this.options.run([
        "sh",
        "-c",
        `cp -a -- ${shq(source)} ${shq(target)} 2>&1`,
      ]);
      if (output.trim() === "") done += 1;
      else failed += 1;
    }
    this.recordHistory("copy", unique, {
      target: this.desktopPath,
      ok: failed === 0,
      detail: failed > 0 ? `${failed}` : undefined,
    });
    await this.refresh();
    this.options.onChanged?.();
    if (done > 0) {
      this.options.notify(
        this.text(`Скопировано на рабочий стол: ${done}`, `Copied to Desktop: ${done}`),
      );
    }
    if (failed > 0) {
      this.options.notify(this.text(`Не удалось скопировать: ${failed}`, `Could not copy: ${failed}`));
    }
  }

  private async copyPaths(paths: readonly string[], destination: string): Promise<void> {
    const sources = [...new Set(paths)].filter(
      (path) =>
        path !== destination &&
        parent(path) !== destination &&
        !destination.startsWith(`${path}/`),
    );
    if (sources.length === 0) return;
    await this.options.run(["sh", "-c", `mkdir -p ${shq(destination)} 2>/dev/null`]);
    let done = 0;
    let failed = 0;
    for (const source of sources) {
      if (!(await this.pathExists(source))) continue;
      const directory = await this.isDirectory(source);
      const target = await this.uniqueTarget(destination, baseName(source), directory);
      const output = await this.options.run([
        "sh",
        "-c",
        `cp -a -- ${shq(source)} ${shq(target)} 2>&1`,
      ]);
      if (output.trim() === "") done += 1;
      else failed += 1;
    }
    this.recordHistory("copy", sources, {
      target: destination,
      ok: failed === 0,
      detail: failed > 0 ? `${failed}` : undefined,
    });
    if (destination === this.desktopPath) await this.refresh();
    this.options.onChanged?.();
    if (done > 0) {
      this.options.notify(this.text(`Скопировано: ${done}`, `Copied: ${done}`));
    }
    if (failed > 0) {
      this.options.notify(this.text(`Не удалось скопировать: ${failed}`, `Could not copy: ${failed}`));
    }
  }

  private async createFolder(): Promise<void> {
    if (!this.settings().desktopAllowModify) {
      this.blocked();
      return;
    }
    const name = await this.askName(
      this.text("Новая папка", "New folder"),
      this.text("Имя новой папки", "New folder name"),
      "",
    );
    if (name === null) return;
    const target = await this.uniqueTarget(this.desktopPath, name, true);
    const output = await this.options.run(["sh", "-c", `mkdir -p -- ${shq(target)} 2>&1`]);
    if (output.trim() !== "") {
      this.options.notify(this.text(`Не удалось создать папку: ${output.trim()}`, `Could not create the folder: ${output.trim()}`));
    } else {
      this.selected = new Set([target]);
      this.anchorPath = target;
      this.recordHistory("create", [target], { ok: true });
    }
    await this.refresh();
    this.options.onChanged?.();
  }

  private async createFile(): Promise<void> {
    if (!this.settings().desktopAllowModify) {
      this.blocked();
      return;
    }
    const name = await this.askName(
      this.text("Новый файл", "New file"),
      this.text("Имя нового файла", "New file name"),
      "",
    );
    if (name === null) return;
    const target = await this.uniqueTarget(this.desktopPath, name, false);
    const output = await this.options.run(["sh", "-c", `touch -- ${shq(target)} 2>&1`]);
    if (output.trim() !== "") {
      this.options.notify(this.text(`Не удалось создать файл: ${output.trim()}`, `Could not create the file: ${output.trim()}`));
    } else {
      this.selected = new Set([target]);
      this.anchorPath = target;
      this.recordHistory("create", [target], { ok: true });
    }
    await this.refresh();
    this.options.onChanged?.();
  }

  private async rename(entry: DesktopEntry): Promise<void> {
    if (!this.settings().desktopAllowModify) {
      this.blocked();
      return;
    }
    const requested = await this.askName(
      this.text("Переименовать", "Rename"),
      this.text("Новое имя", "New name"),
      entry.name,
      this.text("Переименовать", "Rename"),
    );
    if (requested === null || requested === entry.name) return;
    const target = join(parent(entry.path), requested);
    if (target !== entry.path && (await this.pathExists(target))) {
      this.options.notify(
        this.text("Файл с таким именем уже существует", "An item with that name already exists"),
      );
      return;
    }
    const output = await this.options.run([
      "sh",
      "-c",
      `mv -- ${shq(entry.path)} ${shq(target)} 2>&1`,
    ]);
    if (output.trim() !== "") {
      this.options.notify(this.text(`Не удалось переименовать: ${output.trim()}`, `Could not rename: ${output.trim()}`));
      return;
    }
    const point = this.positions.get(entry.path);
    if (point !== undefined) {
      this.positions.delete(entry.path);
      this.positions.set(target, point);
    }
    this.selected.delete(entry.path);
    this.selected.add(target);
    this.anchorPath = target;
    this.recordHistory("rename", [entry.path], { target, ok: true });
    await this.refresh();
    this.options.onChanged?.();
  }

  /** Mirror desktop mutations into the shared Files operation history. */
  private recordHistory(
    kind: FileHistoryKind,
    sources: readonly string[],
    options: { target?: string; ok?: boolean; detail?: string } = {},
  ): void {
    if (sources.length === 0) return;
    const entries = loadHistory(localStorage);
    saveHistory(localStorage, appendHistory(entries, makeHistoryEntry(kind, sources, options)));
  }

  private async removeEntries(
    entries: readonly DesktopEntry[],
    permanent = false,
  ): Promise<void> {
    if (entries.length === 0) return;
    if (!this.settings().desktopAllowModify) {
      this.blocked();
      return;
    }
    const first = entries[0];
    const name = entries.length === 1 && first !== undefined ? first.name : String(entries.length);
    const confirmed = await this.options.confirm({
      title: permanent
        ? this.text("Удалить навсегда?", "Delete permanently?")
        : this.text("Переместить в корзину?", "Move to Trash?"),
      message:
        entries.length === 1
          ? permanent
            ? this.text(`Удалить «${name}» навсегда?`, `Permanently delete “${name}”?`)
            : this.text(`Переместить «${name}» в корзину?`, `Move “${name}” to Trash?`)
          : permanent
            ? this.text(`Удалить элементов навсегда: ${name}?`, `Permanently delete ${name} items?`)
            : this.text(`Переместить элементов в корзину: ${name}?`, `Move ${name} items to Trash?`),
      detail: permanent
        ? this.text(
            "Файлы будут удалены без возможности восстановления.",
            "The files will be permanently deleted.",
          )
        : this.text(
            "Файлы можно восстановить из корзины.",
            "The files can be restored from Trash.",
          ),
      confirmText: permanent
        ? this.text("Удалить навсегда", "Delete permanently")
        : this.text("Переместить в корзину", "Move to Trash"),
      cancelText: this.text("Отмена", "Cancel"),
      danger: true,
    });
    if (!confirmed) return;
    const paths = entries.map((entry) => entry.path);
    const gio = (await this.options.run([
      "sh",
      "-c",
      "command -v gio >/dev/null 2>&1 && printf yes || printf no",
    ])).trim() === "yes";
    // Handle each path on its own.  A partial `gio trash` failure must not
    // turn into a permanent delete: fall back to the XDG Trash layout.
    const failures: string[] = [];
    let deleted = 0;
    for (const path of paths) {
      if (permanent) {
        const removeError = (await this.options.run([
          "sh",
          "-c",
          `rm -rf -- ${shq(path)} 2>&1`,
        ])).trim();
        if (removeError === "") deleted += 1;
        else failures.push(`${path}: ${removeError}`);
        continue;
      }
      let trashError = "gio unavailable";
      if (gio) {
        trashError = (await this.options.run([
          "sh",
          "-c",
          `gio trash -- ${shq(path)} 2>&1`,
        ])).trim();
        if (trashError === "") {
          deleted += 1;
          continue;
        }
      }
      const fallback = await this.trashPathXdg(path);
      if (fallback === "") {
        deleted += 1;
      } else {
        failures.push(`${path}: ${trashError || fallback}`);
      }
    }
    if (failures.length > 0) {
      this.options.notify(
        this.text(
          `Не удалось удалить: ${failures.join("; ")}`,
          `Could not delete: ${failures.join("; ")}`,
        ),
      );
    } else {
      this.options.notify(
        permanent
          ? this.text(`Удалено: ${deleted}`, `Deleted: ${deleted}`)
          : this.text(`Перемещено в корзину: ${deleted}`, `Moved to Trash: ${deleted}`),
      );
    }
    this.recordHistory(permanent ? "delete" : "trash", paths, {
      target: permanent ? undefined : xdgTrashPaths(this.home).files,
      ok: failures.length === 0,
      detail: failures.length === 0 ? undefined : failures.join("; "),
    });
    for (const path of paths) this.selected.delete(path);
    this.anchorPath = null;
    await this.refresh();
    this.options.onChanged?.();
  }

  /**
   * Desktop fallback for hosts without gio.  It writes the same
   * `Trash/files` + `Trash/info/*.trashinfo` pair that the freedesktop spec
   * (and the Files app) use, so restores keep working.
   */
  private async trashPathXdg(path: string): Promise<string> {
    const locations = xdgTrashPaths(this.home);
    const prepared = (await this.options.run([
      "sh",
      "-c",
      `mkdir -p ${shq(locations.files)} ${shq(locations.info)} 2>&1`,
    ])).trim();
    if (prepared !== "") return prepared;
    const taken = new Set<string>();
    let plan = planTrashEntry(path, locations, taken);
    let guard = 0;
    while (
      (await this.pathExists(plan.filesPath)) ||
      (await this.pathExists(plan.infoPath))
    ) {
      taken.add(plan.name);
      plan = planTrashEntry(path, locations, taken);
      guard += 1;
      if (guard > 200) break;
    }
    let writeError = "";
    if (this.options.writeText !== undefined) {
      try {
        await this.options.writeText(plan.infoPath, plan.info);
      } catch (error) {
        writeError = error instanceof Error ? error.message : String(error);
      }
    } else {
      writeError = (await this.options.run([
        "sh",
        "-c",
        `printf %s ${shq(plan.info)} > ${shq(plan.infoPath)} 2>&1`,
      ])).trim();
    }
    if (writeError !== "") return writeError;
    const moved = (await this.options.run([
      "sh",
      "-c",
      `mv -- ${shq(path)} ${shq(plan.filesPath)} 2>&1`,
    ])).trim();
    if (moved !== "") {
      await this.options.run(["sh", "-c", `rm -f -- ${shq(plan.infoPath)} 2>/dev/null`]);
      return moved;
    }
    return "";
  }

  private loadCustomIcons(): void {
    try {
      const raw = window.localStorage.getItem(CUSTOM_ICONS_KEY);
      if (raw === null) return;
      const parsed = JSON.parse(raw) as unknown;
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return;
      for (const [path, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (path === "" || value === null || typeof value !== "object") continue;
        const record = value as Record<string, unknown>;
        if (record.kind === "builtin" && typeof record.icon === "string" && record.icon !== "") {
          this.customIcons.set(path, { kind: "builtin", icon: record.icon });
        } else if (record.kind === "image" && typeof record.path === "string" && record.path !== "") {
          this.customIcons.set(path, { kind: "image", path: record.path });
        }
      }
    } catch {
      this.customIcons.clear();
    }
  }

  private saveCustomIcons(): void {
    try {
      window.localStorage.setItem(
        CUSTOM_ICONS_KEY,
        JSON.stringify(Object.fromEntries(this.customIcons)),
      );
    } catch {
      // A full/blocked storage only loses the custom icon on the next boot.
    }
  }

  private iconElement(
    entry: Pick<DesktopEntry, "path" | "directory">,
    size: number,
  ): HTMLElement {
    const custom = this.customIcons.get(entry.path);
    if (custom?.kind === "image") {
      const image = h("img", {
        class: "desktop-icon-image",
        attrs: {
          src: urlForPath(custom.path),
          alt: "",
          draggable: "false",
        },
      });
      image.addEventListener(
        "error",
        () => image.replaceWith(icon(entry.directory ? "folder" : "file", size)),
        { once: true },
      );
      return image;
    }
    if (custom?.kind === "builtin" && BUILTIN_ICONS.has(custom.icon)) {
      return icon(custom.icon, size);
    }
    return icon(entry.directory ? "folder" : "file", size);
  }

  private setCustomIcon(
    path: string,
    iconValue: CustomIcon | undefined,
  ): void {
    if (iconValue === undefined) this.customIcons.delete(path);
    else this.customIcons.set(path, iconValue);
    this.saveCustomIcons();
    const entry = this.entries.find((item) => item.path === path);
    if (entry === undefined) return;
    const element = this.iconElements.get(path);
    const visual = element?.querySelector<HTMLElement>(".desktop-icon-visual");
    if (visual !== null && visual !== undefined) {
      replace(visual, this.iconElement(entry, Math.round(this.tileSize().icon * 0.9)));
    }
  }

  private chooseIconImage(onPick: (path: string) => void): void {
    if (this.iconFilePicker === null) {
      this.iconFilePicker = new WallpaperFilePicker({
        host:
          document.querySelector<HTMLElement>(".dialog-layer") ??
          document.querySelector<HTMLElement>(".overlay-layer") ??
          document.body,
        lang: this.settings().language,
        run: (argv) => this.options.run(argv),
      });
    }
    this.iconFilePicker.open("image", onPick, "~/Pictures");
  }

  /* ---------------------------------------------------------------- */
  /* Properties                                                       */
  /* ---------------------------------------------------------------- */

  private openProperties(paths: readonly string[]): void {
    const unique = [...new Set(paths)];
    if (unique.length === 0) return;
    this.propertiesClose?.();
    this.propertiesClose = null;
    const overlayRoot =
      document.querySelector<HTMLElement>(".overlay-layer") ?? document.body;
    const title =
      unique.length === 1 && unique[0] === this.desktopPath
        ? this.text("Свойства рабочего стола", "Desktop properties")
        : this.text("Свойства", "Properties");
    const card = h("div", {
      class: "desktop-props-card",
      attrs: { role: "dialog", "aria-modal": "true", "aria-label": title },
    });
    const heading = h("div", { class: "desktop-props-head" }, h("h2", { text: title }));
    const closeButton = h(
      "button",
      {
        class: "desktop-props-close",
        attrs: { type: "button", "aria-label": this.text("Закрыть", "Close") },
        on: { click: () => close() },
      },
      icon("close", 16),
    );
    heading.append(closeButton);
    const body = h("div", { class: "desktop-props-body" });
    card.append(heading, body);
    const backdrop = h("div", { class: "desktop-props-backdrop" }, card);
    overlayRoot.append(backdrop);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    const close = (): void => {
      backdrop.remove();
      document.removeEventListener("keydown", onKey, true);
      if (this.propertiesClose === close) this.propertiesClose = null;
    };
    this.propertiesClose = close;
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) close();
    });
    document.addEventListener("keydown", onKey, true);
    requestAnimationFrame(() => backdrop.classList.add("visible"));
    closeButton.focus({ preventScroll: true });

    if (unique.length === 1) {
      const path = unique[0] ?? "";
      const entry = this.entries.find((item) => item.path === path);
      const directory = entry?.directory ?? path === this.desktopPath;
      const name =
        path === this.desktopPath
          ? this.text("Рабочий стол", "Desktop")
          : entry?.name ?? baseName(path) ?? path;
      const rows: { label: string; value: HTMLElement }[] = [];
      const addRow = (label: string, value: string): HTMLElement => {
        const valueEl = h("span", { class: "desktop-props-value", text: value });
        rows.push({ label, value: valueEl });
        return valueEl;
      };
      const iconEntry = { path, directory };
      const iconHost = h(
        "button",
        {
          class: "desktop-props-icon",
          attrs: {
            type: "button",
            title: this.text("Сменить значок", "Change icon"),
          },
        },
        this.iconElement(iconEntry, 38),
      );
      const iconPicker = h("div", {
        class: "desktop-icon-picker",
        attrs: { hidden: "true" },
      });
      const refreshHero = (): void => {
        replace(iconHost, this.iconElement(iconEntry, 38));
      };
      const fillIconPicker = (): void => {
        iconPicker.replaceChildren();
        iconPicker.append(
          h(
            "div",
            { class: "desktop-icon-picker-head" },
            h("strong", { text: this.text("Значок", "Icon") }),
            h("span", {
              text: this.text(
                "Встроенный значок или изображение",
                "Built-in icon or image",
              ),
            }),
          ),
        );
        const choices = h("div", { class: "desktop-icon-picker-grid" });
        const selected = this.customIcons.get(path);
        for (const name of BUILTIN_ICONS) {
          const active =
            selected?.kind === "builtin" && selected.icon === name ? " active" : "";
          choices.append(
            h(
              "button",
              {
                class: `desktop-icon-choice${active}`,
                attrs: { type: "button", title: name },
              },
              icon(name, 24),
            ),
          );
        }
        choices.addEventListener("click", (event) => {
          const button = (event.target as Element | null)?.closest<HTMLElement>(
            ".desktop-icon-choice",
          );
          const name = button?.title;
          if (name === undefined || name === "") return;
          this.setCustomIcon(path, { kind: "builtin", icon: name });
          refreshHero();
          iconPicker.hidden = true;
        });
        iconPicker.append(choices);
        iconPicker.append(
          h(
            "div",
            { class: "desktop-icon-picker-actions" },
            h(
              "button",
              {
                class: "secondary-button",
                attrs: { type: "button" },
                on: {
                  click: () =>
                    this.chooseIconImage((picked) => {
                      this.setCustomIcon(path, { kind: "image", path: picked });
                      refreshHero();
                      iconPicker.hidden = true;
                    }),
                },
              },
              h("span", { text: this.text("Выбрать изображение…", "Choose image…") }),
            ),
            h(
              "button",
              {
                class: "secondary-button",
                attrs: { type: "button" },
                on: {
                  click: () => {
                    this.setCustomIcon(path, undefined);
                    refreshHero();
                    iconPicker.hidden = true;
                  },
                },
              },
              h("span", { text: this.text("Сбросить значок", "Reset icon") }),
            ),
          ),
        );
      };
      iconHost.addEventListener("click", () => {
        iconPicker.hidden = !iconPicker.hidden;
        if (!iconPicker.hidden) fillIconPicker();
      });
      body.append(
        h(
          "div",
          { class: "desktop-props-hero" },
          iconHost,
          h(
            "div",
            { class: "desktop-props-name" },
            h("strong", { text: name }),
            h("span", { text: directory ? this.text("Папка", "Folder") : this.text("Файл", "File") }),
          ),
        ),
        iconPicker,
      );
      const grid = h("div", { class: "desktop-props-grid" });
      const add = (label: string, value: string): HTMLElement => {
        const valueEl = addRow(label, value);
        grid.append(h("div", { class: "desktop-props-label", text: label }), valueEl);
        return valueEl;
      };
      add(this.text("Имя", "Name"), name);
      add(this.text("Путь", "Path"), path);
      add(this.text("Тип", "Type"), directory ? this.text("Папка", "Folder") : this.text("Файл", "File"));
      const sizeValue = add(
        this.text("Размер", "Size"),
        directory ? "…" : formatSize(entry?.size ?? 0),
      );
      add(this.text("Изменён", "Modified"), this.formatDate(entry?.mtimeMs));
      const permissionsValue = add(this.text("Права и владелец", "Permissions and owner"), "…");
      if (path === this.desktopPath) {
        add(this.text("Элементов", "Items"), String(this.entries.length));
      }
      body.append(grid);
      void this.options
        .run(["sh", "-c", `stat -c '%A|%U|%G|%s|%y' -- ${shq(path)} 2>/dev/null`])
        .then((output) => {
          const [permissions, owner, group, size, modified] = output.trim().split("|");
          if (permissions !== undefined && permissions !== "") {
            permissionsValue.textContent = `${permissions} · ${owner ?? "—"}:${group ?? "—"}`;
          }
          if (!directory) {
            const bytes = Number(size);
            if (Number.isFinite(bytes)) sizeValue.textContent = formatSize(bytes);
          }
          if (modified !== undefined && modified !== "") {
            const row = rows.find((item) => item.label === this.text("Изменён", "Modified"));
            if (row !== undefined) row.value.textContent = modified;
          }
        });
      if (directory) {
        void this.options
          .run(["sh", "-c", `du -sh -- ${shq(path)} 2>/dev/null`])
          .then((output) => {
            const text = output.trim().split(/\s+/)[0];
            if (text !== undefined && text !== "") sizeValue.textContent = text;
          });
      }
    } else {
      const total = this.entries
        .filter((entry) => this.selected.has(entry.path))
        .reduce((sum, entry) => sum + (entry.directory ? 0 : entry.size), 0);
      body.append(
        h("div", {
          class: "desktop-props-summary",
          text: this.text(
            `Выбрано элементов: ${unique.length} · ${formatSize(total)}`,
            `${unique.length} items selected · ${formatSize(total)}`,
          ),
        }),
      );
      const list = h("div", { class: "desktop-props-list" });
      for (const path of unique) {
        const entry = this.entries.find((item) => item.path === path);
        list.append(
          h(
            "div",
            { class: "desktop-props-list-row" },
            icon(entry?.directory === true ? "folder" : "file", 15),
            h("span", { text: entry?.name ?? baseName(path) }),
            h("small", { text: path }),
          ),
        );
      }
      body.append(list);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Helpers                                                          */
  /* ---------------------------------------------------------------- */

  private settings(): DesktopSettings {
    return this.options.getSettings();
  }

  private signature(): string {
    const settings = this.settings();
    return JSON.stringify([
      settings.language,
      settings.desktopAllowModify,
      settings.desktopIconSize,
      settings.desktopSort,
      settings.shellDesign,
      // Geometry inputs that change the measured panel/dock work area.
      [
        settings.panelPosition,
        settings.panelHeight,
        settings.panelSideWidth,
        settings.panelAutoHide,
        settings.panelDesign,
        settings.dock,
        settings.dockSize,
        settings.dockOffset,
        settings.dockAutoHide,
        settings.dockDesign,
        settings.gaps,
      ],
    ]);
  }

  /** Parses the JSON settings signature for layout comparisons. */
  private signatureParts(signature: string): unknown[] {
    try {
      const parsed = JSON.parse(signature) as unknown;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private text(ru: string, en: string): string {
    return this.settings().language === "ru" ? ru : en;
  }

  private sortLabel(value: (typeof SORT_VALUES)[number]): string {
    switch (value) {
      case "size":
        return this.text("Размер", "Size");
      case "type":
        return this.text("Тип", "Type");
      case "date":
        return this.text("Дата", "Date");
      case "none":
        return this.text("Вручную", "Manual");
      case "name":
      default:
        return this.text("Имя", "Name");
    }
  }

  private sizeLabel(value: number): string {
    switch (value) {
      case 40:
        return this.text("Мелкие (40)", "Small (40)");
      case 56:
        return this.text("Средние (56)", "Medium (56)");
      case 72:
        return this.text("Крупные (72)", "Large (72)");
      case 96:
      default:
        return this.text("Очень крупные (96)", "Extra large (96)");
    }
  }

  private formatDate(value: number | undefined): string {
    if (value === undefined || !Number.isFinite(value)) return "—";
    try {
      return new Intl.DateTimeFormat(this.settings().language === "ru" ? "ru-RU" : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value));
    } catch {
      return new Date(value).toLocaleString();
    }
  }

  private validateName(raw: string): string | null {
    const value = raw.trim();
    if (value === "" || value === "." || value === "..") return null;
    if (value.includes("/") || value.includes("\0")) return null;
    return value;
  }

  private async askName(
    title: string,
    message: string,
    value: string,
    confirmText = this.text("Создать", "Create"),
  ): Promise<string | null> {
    const raw = await this.options.prompt({
      title,
      message,
      value,
      placeholder: message,
      confirmText,
      cancelText: this.text("Отмена", "Cancel"),
    });
    if (raw === null) return null;
    const name = this.validateName(raw);
    if (name === null) {
      this.options.notify(this.text("Недопустимое имя", "Invalid name"));
      return null;
    }
    return name;
  }

  private async pathExists(path: string): Promise<boolean> {
    const output = await this.options.run([
      "sh",
      "-c",
      `test -e ${shq(path)} && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
  }

  private async isDirectory(path: string): Promise<boolean> {
    const output = await this.options.run([
      "sh",
      "-c",
      `test -d ${shq(path)} && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
  }

  private async uniqueTarget(
    directory: string,
    name: string,
    isDirectory: boolean,
  ): Promise<string> {
    const { stem, extension } = splitExtension(name);
    const base = isDirectory ? name : stem;
    const suffix = isDirectory ? "" : extension;
    let candidate = join(directory, name);
    for (let index = 2; index < 1000; index += 1) {
      if (!(await this.pathExists(candidate))) return candidate;
      candidate = join(directory, `${base} (${index})${suffix}`);
    }
    return join(directory, `${base} (${Date.now()})${suffix}`);
  }

  private parsePathPayload(raw: string): string[] {
    if (raw === "") return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((value): value is string => typeof value === "string" && value !== "");
    } catch {
      return [];
    }
  }

  private blocked(): void {
    this.options.notify(
      this.text(
        "Изменение рабочего стола отключено в настройках",
        "Desktop changes are disabled in settings",
      ),
    );
  }

  private listen(target: EventTarget, type: string, listener: EventListener, capture = false): void {
    target.addEventListener(type, listener, capture);
    this.disposers.push(() => target.removeEventListener(type, listener, capture));
  }
}
