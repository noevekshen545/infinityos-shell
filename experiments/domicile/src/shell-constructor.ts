/**
 * Shell constructor — the visual, model-first shell builder.
 *
 * The live shell stays untouched: this overlay renders a serialisable layout
 * document and gives the user a library, layers tree, drag/drop canvas,
 * resize handles, popover previews, an inspector and undo/redo.  A saved
 * layout is an ordinary JSON document, so it can later be applied by the
 * shell without teaching the builder about runtime DOM.
 */

import { h, icon } from "./dom";
import "./shell-constructor.css";
import { EXTRA_LIBRARY } from "./shell-constructor-extra";
import { LOCK_TEMPLATES, createLockTemplateDoc } from "./shell-constructor-lock";
import {
  MAX_CONSTRUCTOR_THEME_BYTES,
  readConstructorThemes,
  saveConstructorTheme,
  type SavedConstructorTheme,
} from "./constructor-themes";
import type {
  ConstructorLiveApp,
  ConstructorLiveBridge,
  ConstructorLiveDisplay,
} from "./constructor-live";
import {
  MAX_CONSTRUCTOR_LAYOUTS,
  MAX_CONSTRUCTOR_LAYOUT_BYTES,
  layoutLibraryFileJson,
  newLayoutId,
  normaliseLayoutLibrary,
  readLayoutLibraryCache,
  writeLayoutLibraryCache,
  type SavedConstructorLayout,
} from "./constructor-layouts";
import { STYLE_FIELDS, STYLE_GROUPS, type StyleField } from "./shell-constructor-css-fields";
import {
  SCRIPT_PRESETS,
  SCRIPT_PRESET_GROUPS,
  type ScriptPreset,
} from "./shell-constructor-script-presets";
import {
  ACTIONS,
  BINDINGS,
  CONDITIONS,
  DEFAULT_DISPLAY,
  DEFAULT_LOCK_SETTINGS,
  ICON_NAMES,
  LIBRARY,
  TEMPLATES,
  canAccept,
  canContain,
  cloneNode,
  createDefaultDoc,
  createNode,
  duplicateNode,
  findNode,
  findParent,
  insertNode,
  isDescendant,
  makeBluetoothPopover,
  makeCalendarPopover,
  makeControlPopover,
  makeLauncherOverlay,
  makeMediaPopover,
  makeNotificationsPopover,
  makePowerPopover,
  makeVolumePopover,
  makeWifiPopover,
  moveNode,
  nodeCount,
  nodeIconName,
  nodeLabel,
  nodePath,
  parseDoc,
  regenerateIds,
  removeNode,
  requireNode,
  sanitiseDoc,
  serialiseDoc,
  walkNodes,
  type ScDisplay,
  type ScDoc,
  type ScLibraryGroup,
  type ScLibraryItem,
  type ScLockSettings,
  type ScNode,
  type ScNodeType,
  type ScProps,
  type ScStyle,
} from "./shell-constructor-model";

const STORAGE_KEY = "infinityos.domicile.shell-constructor.v1";
const BACKUP_KEY = "infinityos.domicile.shell-constructor.backup.v1";
const LOCK_STORAGE_KEY = "infinityos.domicile.shell-constructor.lock.v1";
const LOCK_BACKUP_KEY = "infinityos.domicile.shell-constructor.lock.backup.v1";
const PREFS_KEY = "infinityos.domicile.shell-constructor.prefs.v1";
const OUTPUTS_KEY = "infinityos.domicile.shell-constructor.outputs.v1";
const MAX_LIVE_LAYOUT_BYTES = 500_000;
const baseGroup = (key: string) => LIBRARY.find((group) => group.key === key);
const extraGroup = (key: string) => EXTRA_LIBRARY.find((group) => group.key === key);
const mergedGroup = (
  key: string,
  nameRu: string,
  nameEn: string,
  baseKey: string,
  extraKey: string,
): ScLibraryGroup => ({
  key,
  nameRu,
  nameEn,
  items: [...(baseGroup(baseKey)?.items ?? []), ...(extraGroup(extraKey)?.items ?? [])],
});
const SHELL_LIBRARY: readonly ScLibraryGroup[] = [
  mergedGroup("panels", "Панели и доки", "Panels & docks", "panels", "extra-panels"),
  mergedGroup("containers", "Контейнеры", "Containers", "containers", "extra-containers"),
  mergedGroup("controls", "Виджеты", "Widgets", "controls", "extra-widgets"),
  mergedGroup("popovers", "Поповеры", "Popovers", "popovers", "extra-popovers"),
  ...(extraGroup("extra-windows") === undefined ? [] : [extraGroup("extra-windows") as ScLibraryGroup]),
];

const DISPLAY_PRESETS: readonly { key: string; name: string; width: number; height: number }[] = [
  { key: "laptop", name: "Laptop · 1440×900", width: 1440, height: 900 },
  { key: "laptop-hd", name: "Laptop HD · 1366×768", width: 1366, height: 768 },
  { key: "fhd", name: "Full HD · 1920×1080", width: 1920, height: 1080 },
  { key: "ultrawide", name: "Ultrawide · 2560×1080", width: 2560, height: 1080 },
  { key: "compact", name: "Compact · 1280×800", width: 1280, height: 800 },
  { key: "tablet", name: "Tablet · 1024×768", width: 1024, height: 768 },
  { key: "phone", name: "Phone · 390×844", width: 390, height: 844 },
];

const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;

const LAUNCHER_APPS: readonly { name: string; icon: string; hint: string }[] = [
  { name: "Terminal", icon: "terminal", hint: "Терминал · командная строка" },
  { name: "Browser", icon: "globe", hint: "Браузер · интернет" },
  { name: "Files", icon: "folder", hint: "Файлы · проводник" },
  { name: "Settings", icon: "settings", hint: "Настройки · параметры" },
  { name: "Notes", icon: "text", hint: "Заметки · блокнот" },
  { name: "Calculator", icon: "calculator", hint: "Калькулятор" },
  { name: "Snapshots", icon: "camera", hint: "Снимки системы · бэкапы" },
  { name: "Store", icon: "apps", hint: "Магазин приложений" },
  { name: "Security", icon: "shield", hint: "Безопасность · защита" },
  { name: "Optimizer", icon: "gauge", hint: "Оптимизация · производительность" },
  { name: "Media", icon: "play", hint: "Медиа · музыка" },
  { name: "Infinity AI", icon: "spark", hint: "Ассистент · искусственный интеллект" },
];

const TYPE_NAMES: Record<ScNodeType, [string, string]> = {
  desktop: ["Рабочий стол", "Desktop"],
  panel: ["Панель", "Panel"],
  dock: ["Док", "Dock"],
  free: ["Свободная область", "Free area"],
  row: ["Строка", "Row"],
  column: ["Колонка", "Column"],
  grid: ["Сетка", "Grid"],
  button: ["Кнопка", "Button"],
  label: ["Надпись", "Label"],
  spacer: ["Распорка", "Spacer"],
  separator: ["Разделитель", "Separator"],
  slider: ["Слайдер", "Slider"],
  popover: ["Поповер", "Popover"],
  launcher: ["Меню лаунчера", "Launcher menu"],
};

const TOGGLE_KINDS = new Set(["wifi", "bluetooth", "theme", "dnd", "night", "media"]);

type Options = {
  host: HTMLElement;
  notify?: (message: string) => void;
  language?: () => "ru" | "en";
  layout?: ConstructorLiveBridge;
};

type SimState = {
  wifi: boolean;
  bluetooth: boolean;
  dnd: boolean;
  night: boolean;
  media: boolean;
  charging: boolean;
  theme: "dark" | "light";
  volume: number;
  brightness: number;
  battery: number;
  notifications: number;
  ssid: string;
  mediaTitle: string;
  weather: string;
};

type DesignRect = { left: number; top: number; width: number; height: number };
type DesignPoint = { x: number; y: number };

type DropTarget = {
  parentId: string;
  index: number;
  mode: "inside" | "before" | "after";
  hitId: string;
  rect: DesignRect;
  horizontal: boolean;
  point: DesignPoint;
};

type DragSession = {
  nodeId: string;
  element: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
  startRect: DesignRect;
  startNodeX: number;
  startNodeY: number;
  parentId: string;
  parentType: ScNodeType;
  originalIndex: number;
  mode: "move" | "resize" | "reorder";
  handle: string;
  moved: boolean;
  undoPushed: boolean;
  redoBackup: ScDoc[];
  lastX: number;
  lastY: number;
  lastWidth: number;
  lastHeight: number;
  lastValidTarget: DropTarget | null;
  detachAnchored: boolean;
};

type LeftTab = "library" | "layers";
type RightTab = "content" | "style" | "css" | "behavior";
type ConstructorTarget = "shell" | "lock";

const freshSim = (): SimState => ({
  wifi: true,
  bluetooth: false,
  dnd: false,
  night: false,
  media: true,
  charging: false,
  theme: "dark",
  volume: 45,
  brightness: 68,
  battery: 76,
  notifications: 3,
  ssid: "HomeNet",
  mediaTitle: "Infinity Dreams",
  weather: "☀ —°",
});

const clampNumber = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const colourFallback = (value: string | undefined): string => {
  if (value === undefined) return "#7aa2ff";
  const short = /^#([0-9a-f]{3})$/i.exec(value.trim());
  if (short !== null) {
    const [r, g, b] = (short[1] ?? "").split("");
    return `#${r ?? "0"}${r ?? "0"}${g ?? "0"}${g ?? "0"}${b ?? "0"}${b ?? "0"}`;
  }
  if (/^#[0-9a-f]{6}$/i.test(value.trim())) return value.trim();
  return "#7aa2ff";
};

const alignValue = (value: string | undefined): string => {
  switch (value) {
    case "center":
      return "center";
    case "end":
      return "flex-end";
    case "between":
      return "space-between";
    case "around":
      return "space-around";
    default:
      return "flex-start";
  }
};

export class ShellConstructor {
  private readonly host: HTMLElement;
  private readonly notify: ((message: string) => void) | undefined;
  private readonly language: () => "ru" | "en";
  private readonly layout: ConstructorLiveBridge | undefined;

  private active = false;
  private previousFocus: HTMLElement | null = null;
  private root: HTMLElement | null = null;
  private sceneEl: HTMLElement | null = null;
  private desktopEl: HTMLElement | null = null;
  private canvasEl: HTMLElement | null = null;
  private scrollEl: HTMLElement | null = null;
  private popoverLayer: HTMLElement | null = null;
  private selectionEl: HTMLElement | null = null;
  private dropEl: HTMLElement | null = null;
  private guidesEl: HTMLElement | null = null;
  private crumbEl: HTMLElement | null = null;
  private statusCount: HTMLElement | null = null;
  private statusSelection: HTMLElement | null = null;
  private statusZoom: HTMLElement | null = null;
  private zoomLabel: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private leftBody: HTMLElement | null = null;
  private libraryList: HTMLElement | null = null;
  private leftTab: LeftTab = "library";
  private leftTabButtons = new Map<LeftTab, HTMLButtonElement>();
  private rightSummary: HTMLElement | null = null;
  private rightBody: HTMLElement | null = null;
  private rightTab: RightTab = "content";
  private rightTabButtons = new Map<RightTab, HTMLButtonElement>();
  private templateSelect: HTMLSelectElement | null = null;
  private displaySelect: HTMLSelectElement | null = null;
  private outputSelect: HTMLSelectElement | null = null;
  private layoutSelect: HTMLSelectElement | null = null;
  private layoutNote: HTMLElement | null = null;
  private layoutsMenu: HTMLElement | null = null;
  private previewBadge: HTMLElement | null = null;
  private livePreviewBtn: HTMLButtonElement | null = null;
  private undoBtn: HTMLButtonElement | null = null;
  private redoBtn: HTMLButtonElement | null = null;
  private gridBtn: HTMLButtonElement | null = null;
  private snapBtn: HTMLButtonElement | null = null;
  private popoverBtn: HTMLButtonElement | null = null;
  private interactBtn: HTMLButtonElement | null = null;
  private fileInput: HTMLInputElement | null = null;
  private focusBtn: HTMLButtonElement | null = null;
  private chromeTheme: "dark" | "light" = "dark";
  private systemThemeObserver: MutationObserver | null = null;
  private target: ConstructorTarget = "shell";
  private targetButtons = new Map<ConstructorTarget, HTMLButtonElement>();
  private brandTitle: HTMLElement | null = null;
  private brandSubtitle: HTMLElement | null = null;
  private themeSaveBtn: HTMLButtonElement | null = null;
  private liveLayoutBtn: HTMLButtonElement | null = null;
  private liveRevertBtn: HTMLButtonElement | null = null;
  private codeOpen = false;
  private codeDirty = false;
  private codeOverlay: HTMLElement | null = null;
  private codeEditor: HTMLTextAreaElement | null = null;
  private codeScope: "doc" | "node" = "doc";
  private codeScopeSelect: HTMLSelectElement | null = null;
  private toastTimer = 0;
  private clockTimer = 0;
  private saveTimer = 0;
  private hoverEl: HTMLElement | null = null;
  private dropHighlightEl: HTMLElement | null = null;

  private doc: ScDoc = createDefaultDoc();
  private selectedId: string | null = null;
  private templateKey = "default";
  private shellTemplateKey = "default";
  private lockTemplateKey = "lock-infinity";
  private search = "";
  private zoom = 0.62;
  private autoFit = true;
  private showGrid = true;
  private snap = true;
  private showPopovers = false;
  private interact = false;
  private openPopovers = new Set<string>();
  private openLaunchers = new Set<string>();
  private collapsedLayers = new Set<string>();
  private focusMode = false;
  private sim: SimState = freshSim();
  private scriptVars = new Map<string, unknown>();
  private undoStack: ScDoc[] = [];
  private redoStack: ScDoc[] = [];
  private clipboard: ScNode | null = null;
  private styleClipboard: ScStyle | null = null;
  private fieldSnapshot: ScDoc | null = null;
  private fieldUndoPending = false;
  private pendingDrag: {
    nodeId: string;
    element: HTMLElement;
    pointerId: number;
    startX: number;
    startY: number;
  } | null = null;
  private dragSession: DragSession | null = null;
  private dragOverlayRoot: string | null = null;
  private dropTarget: DropTarget | null = null;
  private dragGhost: HTMLElement | null = null;
  private launcherEl: HTMLElement | null = null;
  private launcherOpen = false;
  private launcherSource: ScNode | null = null;
  private launcherSuppressUntil = 0;
  private launcherReturnFocus: HTMLElement | null = null;
  private libraryDragKey: string | null = null;
  private sliderDrag: { nodeId: string; element: HTMLElement; pointerId: number; redoBackup: ScDoc[] } | null = null;
  private suppressClick = false;
  private scriptTimers = new Set<number>();
  private sessionToken = 0;
  private loadedFallback = false;
  private mutated = false;
  private outputs: ConstructorLiveDisplay[] = [];
  private outputKey = "";
  private outputDocs = new Map<string, ScDoc>();
  private savedLayouts: SavedConstructorLayout[] = [];
  private layoutId = "";
  private layoutsLoaded = false;
  private layoutsDurable = false;
  private layoutEdits = 0;
  private livePreview = false;

  private readonly onDocPointerMove = (event: PointerEvent): void => this.handlePointerMove(event);
  private readonly onDocPointerUp = (event: PointerEvent): void => this.handlePointerUp(event);
  private readonly onDocKeyDown = (event: KeyboardEvent): void => this.handleKey(event);
  private readonly onDocPointerCancel = (): void => this.cancelDrag();
  private readonly onWindowBlur = (): void => this.cancelDrag();
  private readonly onSystemTheme = (): void => this.syncSystemTheme();
  private readonly onLiveLayoutChanged = (): void => {
    this.syncLiveLayoutButton();
    if (this.selectedId === null && this.active) this.renderInspectorBody();
  };
  private readonly onDocLauncherPointerDown = (event: PointerEvent): void => {
    if (!this.launcherOpen) return;
    const target = event.target;
    if (target instanceof Node && this.launcherEl?.contains(target) === true) return;
    if (target instanceof Element && target.closest(".sc-focus-button") !== null) return;
    if (target instanceof Element && target.closest(".shell-constructor") !== null) {
      this.launcherSuppressUntil = Date.now() + 400;
      this.closeLauncherPreview();
    }
  };
  private readonly onWindowResize = (): void => {
    if (this.dragSession !== null || this.pendingDrag !== null) return;
    if (this.autoFit) this.fit();
    else this.syncCanvas();
  };
  private readonly onScenePointerDown = (event: PointerEvent): void => this.handleScenePointerDown(event);
  private readonly onSceneClick = (event: MouseEvent): void => this.handleSceneClick(event);
  private readonly onSceneDoubleClick = (event: MouseEvent): void => this.handleSceneDoubleClick(event);
  private readonly onScenePointerOver = (event: PointerEvent): void => this.handleScenePointerOver(event);
  private readonly onScenePointerOut = (event: PointerEvent): void => this.handleScenePointerOut(event);
  private readonly onSceneDragOver = (event: DragEvent): void => this.handleLibraryDragOver(event);
  private readonly onSceneDragLeave = (event: DragEvent): void => this.handleLibraryDragLeave(event);
  private readonly onSceneDrop = (event: DragEvent): void => this.handleLibraryDrop(event);

  constructor(options: Options) {
    this.host = options.host;
    this.notify = options.notify;
    this.language = options.language ?? (() => "en");
    this.layout = options.layout;
  }

  get isOpen(): boolean {
    return this.active;
  }

  private constructorOutputs(): ConstructorLiveDisplay[] {
    let list: readonly ConstructorLiveDisplay[] = [];
    try {
      list = this.layout?.displays?.() ?? [];
    } catch {
      list = [];
    }
    const seen = new Set<string>();
    const outputs: ConstructorLiveDisplay[] = [];
    for (const display of list) {
      const name = typeof display.name === "string" ? display.name.trim().slice(0, 120) : "";
      if (name === "" || seen.has(name)) continue;
      if (
        !Number.isFinite(display.width) ||
        !Number.isFinite(display.height) ||
        display.width <= 0 ||
        display.height <= 0
      ) {
        continue;
      }
      seen.add(name);
      outputs.push({ ...display, name });
    }
    return outputs;
  }

  private validOutput(name: string): boolean {
    return name !== "" && this.outputs.some((display) => display.name === name);
  }

  private resolveOutput(): string {
    if (this.outputs.length === 0) return "";
    if (this.outputKey !== "" && this.validOutput(this.outputKey)) return this.outputKey;
    let active = "";
    try {
      active = this.layout?.activeDisplay?.() ?? "";
    } catch {
      active = "";
    }
    if (this.validOutput(active)) return active;
    return this.outputs.find((display) => display.primary === true)?.name ?? this.outputs[0]?.name ?? "";
  }

  private readOutputDocs(): void {
    this.outputDocs.clear();
    try {
      const raw = localStorage.getItem(OUTPUTS_KEY);
      if (raw === null) return;
      const parsed = JSON.parse(raw) as unknown;
      const docs =
        parsed !== null &&
        typeof parsed === "object" &&
        typeof (parsed as { docs?: unknown }).docs === "object" &&
        (parsed as { docs?: unknown }).docs !== null
          ? ((parsed as { docs: Record<string, unknown> }).docs)
          : (parsed as Record<string, unknown>);
      if (docs === null || typeof docs !== "object") return;
      for (const [name, value] of Object.entries(docs)) {
        if (this.outputDocs.size >= 16) break;
        const doc = sanitiseDoc(value);
        if (doc === null || doc.screen === "lock") continue;
        this.outputDocs.set(name.trim().slice(0, 120), doc);
      }
    } catch {
      // A corrupt cache is ignored; the named library and legacy draft remain.
    }
  }

  private writeOutputDocs(): boolean {
    try {
      localStorage.setItem(
        OUTPUTS_KEY,
        JSON.stringify({
          version: 1,
          docs: Object.fromEntries(this.outputDocs),
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  private switchOutput(name: string): void {
    const next = this.validOutput(name) ? name : "";
    if (next === this.outputKey) return;
    if (!this.flushSave()) {
      this.toast(this.t("Не удалось сохранить текущий макет — переключение отменено", "Could not save the current layout — switch cancelled"));
      return;
    }
    this.outputKey = next;
    this.loadedFallback = false;
    this.doc = this.readDoc();
    this.undoStack = [];
    this.redoStack = [];
    this.selectedId = null;
    this.openPopovers.clear();
    this.openLaunchers.clear();
    this.collapsedLayers.clear();
    walkNodes(this.doc.root, (node) => {
      if (node.type === "popover") this.collapsedLayers.add(node.id);
    });
    this.closeLauncherPreview();
    this.fillTemplateSelect();
    this.renderAll();
    this.fit();
    this.writePrefs();
    this.syncPreviewBadge();
    this.updateLayoutControls();
    this.toast(
      this.t(
        `Макет вывода «${next === "" ? "по умолчанию" : next}» загружен`,
        `Layout for output “${next === "" ? "default" : next}” loaded`,
      ),
    );
  }

  private readonly onDisplaysChanged = (): void => {
    if (!this.active) return;
    const next = this.constructorOutputs();
    const signature = (list: readonly ConstructorLiveDisplay[]): string =>
      list
        .map((display) => `${display.name}:${display.x}:${display.y}:${display.width}:${display.height}`)
        .join("|");
    if (signature(next) === signature(this.outputs)) return;
    const previous = this.outputKey;
    if (previous !== "") this.flushSave();
    this.outputs = next;
    if (next.length === 0) {
      this.outputKey = "";
      if (this.doc.output !== undefined) delete this.doc.output;
    } else if (!this.validOutput(previous)) {
      this.outputKey = "";
      this.outputKey = this.resolveOutput();
      this.loadedFallback = false;
      this.doc = this.readDoc();
    }
    if (this.outputSelect !== null) this.syncOutputSelect();
    this.syncPreviewBadge();
    this.updateLayoutControls();
    this.renderAll();
    this.fit();
  };

  private launcherApps(): readonly ConstructorLiveApp[] {
    try {
      const live = this.layout?.apps?.() ?? [];
      if (live.length > 0) return live;
    } catch {
      // Fall through to the static preview catalog.
    }
    return LAUNCHER_APPS;
  }

  private syncPreviewBadge(): void {
    const badge = this.previewBadge;
    const live = this.layout !== undefined;
    const active = live && this.livePreview;
    if (badge !== null) {
      badge.textContent = active
        ? this.t("Живой мост · реальные действия", "Live bridge · real actions")
        : live
          ? this.t("Предпросмотр · данные симулированы", "Preview · simulated data")
          : this.t("Только предпросмотр · действия симулированы", "Preview only · actions simulated");
      badge.classList.toggle("is-live", active);
      badge.classList.toggle("is-preview", !active);
    }
    if (this.livePreviewBtn !== null) {
      this.livePreviewBtn.disabled = !live;
      this.livePreviewBtn.classList.toggle("is-active", active);
      this.livePreviewBtn.setAttribute("aria-pressed", String(active));
      this.livePreviewBtn.title = live
        ? active
          ? this.t("Выключить живые действия в предпросмотре", "Use simulated preview actions")
          : this.t("Выполнять действия через живую оболочку", "Run actions through the live shell")
        : this.t("Живой мост недоступен — предпросмотр симулирован", "The live bridge is unavailable — preview is simulated");
    }
  }

  private toggleLivePreview(): void {
    if (this.layout === undefined) {
      this.toast(this.t("Живой мост недоступен", "The live bridge is unavailable"));
      return;
    }
    this.livePreview = !this.livePreview;
    this.syncPreviewBadge();
    this.syncSimulation();
    this.toast(
      this.livePreview
        ? this.t("Предпросмотр использует живую оболочку", "Preview uses the live shell")
        : this.t("Предпросмотр симулирован и не меняет оболочку", "Preview is simulated and does not change the shell"),
    );
  }

  private t(ru: string, en: string): string {
    return this.language() === "ru" ? ru : en;
  }

  private typeName(node: ScNode): string {
    const [ru, en] = TYPE_NAMES[node.type];
    return this.t(ru, en);
  }

  open(): void {
    if (this.active) return;
    this.active = true;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.sessionToken += 1;
    this.scriptTimers.clear();
    this.loadedFallback = false;
    this.mutated = false;
    this.layoutEdits = 0;
    this.readPrefs();
    this.target = "shell";
    this.templateKey = this.shellTemplateKey;
    this.outputs = this.constructorOutputs();
    this.readOutputDocs();
    this.outputKey = this.resolveOutput();
    this.livePreview = this.layout !== undefined;
    this.syncSystemTheme();
    // Always open in Edit mode; Interact is a temporary preview state and
    // leaving it persisted makes widgets look undraggable on the next open.
    this.interact = false;
    this.doc = this.readDoc();
    this.undoStack = [];
    this.redoStack = [];
    this.selectedId = null;
    this.openPopovers.clear();
    this.openLaunchers.clear();
    this.collapsedLayers.clear();
    walkNodes(this.doc.root, (node) => {
      if (node.type === "popover") this.collapsedLayers.add(node.id);
    });
    this.sim = freshSim();
    this.scriptVars.clear();
    this.clipboard = null;
    this.styleClipboard = null;
    this.sliderDrag = null;
    this.libraryDragKey = null;
    this.suppressClick = false;
    this.dragSession = null;
    this.pendingDrag = null;
    this.dragGhost = null;
    this.launcherOpen = false;
    this.launcherReturnFocus = null;
    this.codeOpen = false;
    this.codeOverlay = null;
    this.codeEditor = null;
    this.search = "";
    this.zoom = 0.62;
    this.autoFit = true;
    this.focusMode = false;
    const root = this.build();
    this.root = root;
    this.host.append(root);
    document.body.classList.add("constructor-active");
    this.bind();
    this.renderAll();
    this.syncPreviewBadge();
    this.updateLayoutControls();
    void this.loadLayoutLibrary();
    this.startClock();
    root.tabIndex = -1;
    root.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      this.fit();
      this.renderSelection();
    });
    this.toast(this.t("Конструктор оболочки открыт", "Shell constructor opened"));
  }

  close(): void {
    if (!this.active) return;
    const saved = this.flushSave();
    if (!saved && this.mutated) {
      this.notify?.(this.t("Не удалось сохранить макет конструктора", "Could not save the constructor layout"));
    }
    this.active = false;
    this.sessionToken += 1;
    for (const timer of this.scriptTimers) window.clearTimeout(timer);
    this.scriptTimers.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.clipboard = null;
    this.styleClipboard = null;
    this.sliderDrag = null;
    this.libraryDragKey = null;
    this.suppressClick = false;
    this.launcherReturnFocus = null;
    document.removeEventListener("pointerdown", this.onDocLauncherPointerDown, true);
    this.unbind();
    this.stopClock();
    if (this.toastTimer !== 0) window.clearTimeout(this.toastTimer);
    if (this.saveTimer !== 0) window.clearTimeout(this.saveTimer);
    this.root?.remove();
    this.root = null;
    this.sceneEl = null;
    this.desktopEl = null;
    this.canvasEl = null;
    this.scrollEl = null;
    this.popoverLayer = null;
    this.selectionEl = null;
    this.dropEl = null;
    this.guidesEl = null;
    this.crumbEl = null;
    this.statusCount = null;
    this.statusSelection = null;
    this.statusZoom = null;
    this.zoomLabel = null;
    this.toastEl = null;
    this.leftBody = null;
    this.libraryList = null;
    this.leftTabButtons.clear();
    this.rightSummary = null;
    this.rightBody = null;
    this.rightTabButtons.clear();
    this.undoBtn = null;
    this.redoBtn = null;
    this.gridBtn = null;
    this.snapBtn = null;
    this.popoverBtn = null;
    this.interactBtn = null;
    this.fileInput = null;
    this.focusBtn = null;
    this.brandTitle = null;
    this.brandSubtitle = null;
    this.outputSelect = null;
    this.layoutSelect = null;
    this.layoutNote = null;
    this.layoutsMenu = null;
    this.previewBadge = null;
    this.livePreviewBtn = null;
    this.targetButtons.clear();
    this.codeOpen = false;
    this.codeOverlay?.remove();
    this.codeOverlay = null;
    this.codeEditor = null;
    this.codeScopeSelect = null;
    this.stopSystemThemeWatch();
    this.launcherOpen = false;
    this.launcherEl?.remove();
    this.launcherEl = null;
    this.openLaunchers.clear();
    this.dragSession = null;
    this.pendingDrag = null;
    this.dropTarget = null;
    this.dragGhost?.remove();
    this.dragGhost = null;
    this.hoverEl = null;
    this.dropHighlightEl = null;
    this.fieldSnapshot = null;
    this.fieldUndoPending = false;
    this.scriptVars.clear();
    document.body.classList.remove("constructor-active");
    const previous = this.previousFocus;
    this.previousFocus = null;
    if (previous !== null && previous.isConnected) previous.focus({ preventScroll: true });
  }

  toggle(): void {
    if (this.active) this.close();
    else this.open();
  }

  // ---------------------------------------------------------------------
  // Chrome
  // ---------------------------------------------------------------------

  private build(): HTMLElement {
    const root = h("div", {
      class: "shell-constructor sc-edit",
      attrs: {
        role: "dialog",
        "aria-modal": "true",
        "aria-label": this.t("Конструктор оболочки", "Shell constructor"),
      },
    });
    const body = h(
      "div",
      { class: "sc-body" },
      this.buildLeft(),
      this.buildStage(),
      this.buildRight(),
    );
    const toast = h("div", { class: "sc-toast", attrs: { role: "status", "aria-live": "polite" } });
    this.toastEl = toast;
    const icons = h("datalist", { attrs: { id: "sc-icons" } });
    for (const name of ICON_NAMES) icons.append(h("option", { attrs: { value: name } }));
    root.append(this.buildTopbar(), body, toast, icons);
    const file = h("input", {
      class: "sc-file",
      attrs: { type: "file", accept: ".json,application/json" },
    }) as HTMLInputElement;
    file.addEventListener("change", () => void this.importFile(file));
    root.append(file);
    this.fileInput = file;
    return root;
  }

  private buildTopbar(): HTMLElement {
    const title = h("b", {
      text:
        this.target === "lock"
          ? this.t("Конструктор блокировки", "Lock screen constructor")
          : this.t("Конструктор оболочки", "Shell constructor"),
    });
    const subtitle = h("small", {
      text:
        this.target === "lock"
          ? this.t("визуальная сборка · тема блокировки", "visual builder · lock theme")
          : this.t("визуальная сборка · черновик", "visual builder · draft"),
    });
    this.brandTitle = title;
    this.brandSubtitle = subtitle;
    const brand = h(
      "div",
      { class: "sc-brand" },
      h("span", { class: "sc-brand-mark" }, icon("infinity", 19)),
      h("div", { class: "sc-brand-copy" }, title, subtitle),
    );

    const targetSwitch = h("div", {
      class: "sc-target-switch",
      attrs: { role: "group", "aria-label": this.t("Что редактируем", "Editing target") },
    });
    for (const [id, ru, en] of [
      ["shell", "Оболочка", "Shell"],
      ["lock", "Блокировка", "Lock"],
    ] as const) {
      const button = h("button", {
        class: `sc-target-button ${this.target === id ? "active" : ""}`,
        attrs: {
          type: "button",
          "aria-pressed": String(this.target === id),
          title:
            id === "lock"
              ? this.t("Собрать экран блокировки", "Build the lock screen")
              : this.t("Собрать панели, доки и поповеры", "Build panels, docks and popovers"),
        },
      }) as HTMLButtonElement;
      button.append(
        icon(id === "lock" ? "lock" : "monitor", 13),
        h("span", { text: this.t(ru, en) }),
      );
      button.addEventListener("click", () => this.switchTarget(id));
      this.targetButtons.set(id, button);
      targetSwitch.append(button);
    }

    const template = h("select", {
      class: "sc-select sc-template",
      attrs: { "aria-label": this.t("Шаблон", "Template"), title: this.t("Готовый шаблон", "Ready-made template") },
    }) as HTMLSelectElement;
    for (const entry of this.visibleTemplates()) {
      template.append(
        h("option", {
          attrs: { value: entry.key },
          text: this.t(entry.nameRu, entry.nameEn),
        }),
      );
    }
    template.addEventListener("change", () => this.applyTemplate(template.value));
    template.value = this.currentTemplateKey();
    this.templateSelect = template;
    const layoutMenu = this.buildLayoutsMenu();

    const undo = this.iconButton("previous", this.t("Отменить (Ctrl+Z)", "Undo (Ctrl+Z)"), () => this.undo());
    const redo = this.iconButton("next", this.t("Повторить (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)"), () => this.redo());
    undo.disabled = true;
    redo.disabled = true;
    this.undoBtn = undo;
    this.redoBtn = redo;

    const gridToggle = this.toggleButton(
      "grid",
      this.t("Сетка", "Grid"),
      this.t("Показать модульную сетку", "Show layout grid"),
      this.showGrid,
      () => {
        this.showGrid = !this.showGrid;
        this.applyViewClasses();
        this.writePrefs();
      },
    );
    const snapToggle = this.toggleButton(
      "spark",
      this.t("Магнит", "Snap"),
      this.t("Привязка к сетке и центру", "Snap to grid and centre"),
      this.snap,
      () => {
        this.snap = !this.snap;
        this.applyViewClasses();
        this.writePrefs();
      },
    );
    const popoverToggle = this.toggleButton(
      "layers",
      this.t("Поповеры", "Popovers"),
      this.t("Показывать все прикреплённые поповеры", "Show every attached popover"),
      this.showPopovers,
      () => {
        this.showPopovers = !this.showPopovers;
        this.applyViewClasses();
        this.refreshPopovers();
        this.writePrefs();
      },
    );
    const interactToggle = this.toggleButton(
      "pointer",
      this.t("Интерактив", "Interact"),
      this.t("Проверить нажатия, поповеры и состояния", "Test clicks, popovers and states"),
      this.interact,
      () => {
        this.interact = !this.interact;
        if (!this.interact) {
          if (this.launcherOpen) {
            this.closeLauncherPreview();
            this.toast(
              this.t(
                "Демо-лаунчер закрыт. Для редактирования меню добавьте «Меню лаунчера» из библиотеки.",
                "The demo launcher closed. Add “Launcher menu” from the library to edit it.",
              ),
            );
          } else if (this.openPopovers.size > 0 || this.openLaunchers.size > 0) {
            this.toast(
              this.t(
                "Открытые меню зафиксированы — их можно выделять и редактировать.",
                "Open menus are frozen — select and edit them in place.",
              ),
            );
          }
        }
        this.applyViewClasses();
        this.renderScene();
        this.writePrefs();
      },
    );
    const livePreview = this.toggleButton(
      "monitor",
      this.t("Живой", "Live"),
      this.t("Использовать живую оболочку для предпросмотра", "Use the live shell for preview actions"),
      this.livePreview,
      () => this.toggleLivePreview(),
    );
    livePreview.disabled = this.layout === undefined;
    this.livePreviewBtn = livePreview;
    this.gridBtn = gridToggle;
    this.snapBtn = snapToggle;
    this.popoverBtn = popoverToggle;
    this.interactBtn = interactToggle;

    const zoomOut = this.iconButton("minus", this.t("Уменьшить", "Zoom out"), () => this.setZoom(this.zoom - 0.1, false));
    const zoomIn = this.iconButton("plus", this.t("Увеличить", "Zoom in"), () => this.setZoom(this.zoom + 0.1, false));
    const zoomFit = h("button", {
      class: "sc-mini-button",
      text: this.t("Вписать", "Fit"),
      attrs: { type: "button", title: this.t("Вписать холст в окно", "Fit canvas to window") },
      on: {
        click: () => {
          this.autoFit = true;
          this.fit();
        },
      },
    });
    const zoomLabel = h("span", { class: "sc-zoom-label", text: `${Math.round(this.zoom * 100)}%` });
    this.zoomLabel = zoomLabel;

    const sim = this.buildSimMenu();
    const code = this.iconButton(
      "code",
      this.t("Режим кода (JSON)", "Code mode (JSON)"),
      () => this.openCodeMode(),
    );
    const liveLayout = this.iconButton(
      "monitor",
      this.t("Применить макет к оболочке", "Apply layout to the shell"),
      () => this.applyLiveLayout(),
    );
    liveLayout.style.display = this.target === "lock" ? "none" : "";
    this.liveLayoutBtn = liveLayout;
    const liveRevert = this.iconButton(
      "restore",
      this.t("Отменить макет в оболочке", "Revert the live shell layout"),
      () => this.revertLiveLayout(),
    );
    liveRevert.style.display = "none";
    this.liveRevertBtn = liveRevert;
    this.syncLiveLayoutButton();
    const saveTheme = this.iconButton(
      "star",
      this.t("Сохранить тему блокировки", "Save lock theme"),
      () => this.saveCurrentTheme(),
    );
    saveTheme.style.display = this.target === "lock" ? "" : "none";
    this.themeSaveBtn = saveTheme;

    const importButton = h("button", {
      class: "sc-mini-button",
      text: this.t("Импорт", "Import"),
      attrs: { type: "button", title: this.t("Загрузить JSON-макет", "Load a JSON layout") },
      on: { click: () => this.fileInput?.click() },
    });
    const exportButton = h("button", {
      class: "sc-mini-button",
      text: this.t("Экспорт", "Export"),
      attrs: { type: "button", title: this.t("Скачать JSON-макет", "Download the JSON layout") },
      on: { click: () => this.exportDoc() },
    });
    const saveButton = h("button", {
      class: "sc-save",
      attrs: { type: "button", title: this.t("Сохранить макет локально (Ctrl+S)", "Save layout locally (Ctrl+S)") },
      on: { click: () => this.manualSave() },
    });
    saveButton.append(icon("check", 15), h("span", { text: this.t("Сохранить", "Save") }));
    const closeButton = this.iconButton("close", this.t("Закрыть конструктор", "Close constructor"), () => this.close());

    return h(
      "header",
      { class: "sc-top" },
      brand,
      h(
        "div",
        { class: "sc-top-group sc-top-design" },
        targetSwitch,
        h("span", { class: "sc-top-label", text: this.t("Шаблон", "Template") }),
        template,
        layoutMenu,
        h("span", { class: "sc-top-sep" }),
        undo,
        redo,
      ),
      h(
        "div",
        { class: "sc-top-group sc-top-view" },
        gridToggle,
        snapToggle,
        popoverToggle,
        interactToggle,
        livePreview,
      ),
      h(
        "div",
        { class: "sc-top-group sc-top-zoom" },
        zoomOut,
        zoomLabel,
        zoomIn,
        zoomFit,
      ),
      h(
        "div",
        { class: "sc-top-group sc-top-actions" },
        code,
        liveLayout,
        liveRevert,
        saveTheme,
        sim,
        importButton,
        exportButton,
        saveButton,
        closeButton,
      ),
    );
  }

  private buildSimMenu(): HTMLElement {
    const details = h("details", { class: "sc-sim" }) as HTMLDetailsElement;
    const summary = h(
      "summary",
      {
        class: "sc-sim-summary",
        attrs: { title: this.t("Данные предпросмотра", "Preview data") },
      },
      icon("gauge", 15),
      h("span", { class: "sc-sim-label", text: this.t("Данные", "Preview data") }),
    );
    const menu = h("div", { class: "sc-sim-menu" });
    const check = (label: string, value: boolean, onChange: (next: boolean) => void): HTMLElement => {
      const input = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
      input.checked = value;
      input.addEventListener("change", () => {
        onChange(input.checked);
        this.syncSimulation();
      });
      return h("label", { class: "sc-check" }, input, h("span", { text: label }));
    };
    const range = (label: string, value: number, min: number, max: number, onChange: (next: number) => void): HTMLElement => {
      const output = h("span", { class: "sc-sim-value", text: String(value) });
      const input = h("input", {
        class: "sc-range",
        attrs: { type: "range", min: String(min), max: String(max), step: "1", value: String(value) },
      }) as HTMLInputElement;
      input.addEventListener("input", () => {
        output.textContent = input.value;
        onChange(Number(input.value));
        this.syncSimulation();
      });
      return h("label", { class: "sc-sim-row" }, h("span", { text: label }), output, input);
    };
    menu.append(
      h("p", {
        class: "sc-note",
        text: this.t(
          "Эти значения только для холста. Живая оболочка показывает реальное состояние системы.",
          "These values belong to the canvas only. The live shell shows real system status.",
        ),
      }),
      h(
        "div",
        { class: "sc-sim-grid" },
        check(this.t("Wi-Fi", "Wi-Fi"), this.sim.wifi, (next) => (this.sim.wifi = next)),
        check(this.t("Bluetooth", "Bluetooth"), this.sim.bluetooth, (next) => (this.sim.bluetooth = next)),
        check(this.t("Медиа играет", "Media playing"), this.sim.media, (next) => (this.sim.media = next)),
        check(this.t("На зарядке", "Charging"), this.sim.charging, (next) => (this.sim.charging = next)),
        check("DND", this.sim.dnd, (next) => (this.sim.dnd = next)),
        check(this.t("Ночной свет", "Night light"), this.sim.night, (next) => (this.sim.night = next)),
      ),
      range(this.t("Заряд", "Battery"), this.sim.battery, 0, 100, (next) => (this.sim.battery = next)),
      range(this.t("Громкость", "Volume"), this.sim.volume, 0, 100, (next) => (this.sim.volume = next)),
      range(this.t("Яркость", "Brightness"), this.sim.brightness, 0, 100, (next) => (this.sim.brightness = next)),
      range(this.t("Уведомления", "Notifications"), this.sim.notifications, 0, 12, (next) => (this.sim.notifications = next)),
      h(
        "div",
        { class: "sc-sim-row" },
        h("span", { text: "SSID" }),
        h("input", {
          class: "sc-input",
          attrs: { type: "text", value: this.sim.ssid },
          on: {
            input: (event) => {
              this.sim.ssid = (event.target as HTMLInputElement).value;
              this.syncSimulation();
            },
          },
        }),
      ),
      h("button", {
        class: "sc-mini-button",
        text: this.t("Сбросить состояние", "Reset state"),
        attrs: { type: "button" },
        on: {
          click: () => {
            this.sim = freshSim();
            details.open = false;
            this.syncSimulation();
          },
        },
      }),
    );
    details.append(summary, menu);
    return details;
  }

  private buildLayoutsMenu(): HTMLElement {
    const details = h("details", { class: "sc-layouts" }) as HTMLDetailsElement;
    const summary = h(
      "summary",
      {
        class: "sc-mini-button sc-layouts-summary",
        attrs: { title: this.t("Именованные макеты", "Named layouts") },
      },
      icon("layers", 14),
      h("span", { text: this.t("Макеты", "Layouts") }),
    );
    const menu = h("div", { class: "sc-layouts-menu" });
    const select = h("select", {
      class: "sc-select",
      attrs: { "aria-label": this.t("Сохранённый макет", "Saved layout") },
    }) as HTMLSelectElement;
    select.addEventListener("change", () => {
      this.layoutId = select.value;
      this.updateLayoutControls();
    });
    this.layoutSelect = select;
    const button = (label: string, action: () => void): HTMLButtonElement =>
      h("button", {
        class: "sc-mini-button",
        text: label,
        attrs: { type: "button" },
        on: { click: action },
      }) as HTMLButtonElement;
    const save = button(this.t("Сохранить", "Save"), () => this.saveSelectedLayout());
    const saveAs = button(this.t("Сохранить как…", "Save as…"), () => this.saveLayoutAs());
    const load = button(this.t("Загрузить", "Load"), () => this.loadSelectedLayout());
    const rename = button(this.t("Переименовать", "Rename"), () => this.renameSelectedLayout());
    const remove = button(this.t("Удалить", "Delete"), () => this.deleteSelectedLayout());
    const note = h("p", { class: "sc-note sc-layout-note" });
    this.layoutNote = note;
    menu.append(
      select,
      h("div", { class: "sc-layout-actions" }, save, saveAs, load, rename, remove),
      note,
    );
    details.append(summary, menu);
    this.layoutsMenu = details;
    return details;
  }

  private updateLayoutControls(): void {
    const select = this.layoutSelect;
    if (select !== null) {
      const previous = this.layoutId;
      select.replaceChildren();
      if (this.savedLayouts.length === 0) {
        select.append(
          h("option", {
            attrs: { value: "" },
            text: this.t("Нет сохранённых макетов", "No saved layouts"),
          }),
        );
      } else {
        select.append(
          h("option", {
            attrs: { value: "" },
            text: this.t("Выберите макет…", "Choose a layout…"),
          }),
        );
        for (const layout of this.savedLayouts) {
          select.append(
            h("option", {
              attrs: { value: layout.id },
              text: `${layout.name}${layout.output !== "" ? ` · ${layout.output}` : ""}`,
            }),
          );
        }
      }
      select.value = this.savedLayouts.some((layout) => layout.id === previous) ? previous : "";
      this.layoutId = select.value;
    }
    if (this.layoutNote !== null) {
      this.layoutNote.textContent = this.layoutsDurable
        ? this.t(
            "Хранятся в ~/.config/infinityos/domicile/layouts.json",
            "Stored in ~/.config/infinityos/domicile/layouts.json",
          )
        : this.t(
            "Локальный кэш; файл появится после сохранения",
            "Local cache; the file is written on save",
          );
    }
  }

  private async loadLayoutLibrary(): Promise<void> {
    const cached = readLayoutLibraryCache();
    let layouts = cached;
    let durable = false;
    const bridge = this.layout;
    if (bridge?.loadLayouts !== undefined) {
      try {
        const raw = await bridge.loadLayouts();
        if (raw.trim() !== "") {
          const parsed = normaliseLayoutLibrary(JSON.parse(raw) as unknown);
          layouts = parsed;
          durable = true;
          writeLayoutLibraryCache(layouts);
        }
      } catch {
        // The cache below remains usable when the backend/file is unavailable.
      }
    }
    if (!this.active) return;
    if (this.layoutEdits > 0) {
      // A save/rename/delete landed while the file was loading; keep those
      // edits and add only file entries with different ids.
      const ids = new Set(this.savedLayouts.map((layout) => layout.id));
      this.savedLayouts = [
        ...this.savedLayouts,
        ...layouts.filter((layout) => !ids.has(layout.id)),
      ].sort((left, right) => right.updatedAt - left.updatedAt);
    } else {
      this.savedLayouts = layouts;
    }
    this.layoutsDurable = durable;
    this.layoutsLoaded = true;
    this.updateLayoutControls();
  }

  private persistLayoutLibrary(): void {
    writeLayoutLibraryCache(this.savedLayouts);
    const json = layoutLibraryFileJson(this.savedLayouts);
    const bridge = this.layout;
    if (bridge?.saveLayouts === undefined) {
      this.layoutsDurable = false;
      this.updateLayoutControls();
      return;
    }
    void bridge
      .saveLayouts(json)
      .then((ok) => {
        if (!this.active) return;
        this.layoutsDurable = ok;
        this.updateLayoutControls();
        if (!ok) {
          this.toast(
            this.t(
              "Макеты сохранены в локальном кэше — файл недоступен",
              "Layouts were saved to the local cache — the file is unavailable",
            ),
          );
        }
      })
      .catch(() => {
        if (!this.active) return;
        this.layoutsDurable = false;
        this.updateLayoutControls();
      });
  }

  private saveLayoutAs(): void {
    if (this.target !== "shell") {
      this.toast(this.t("Именованные макеты доступны в режиме «Оболочка»", "Named layouts are available in Shell mode"));
      return;
    }
    const suggested =
      this.savedLayouts.find((layout) => layout.id === this.layoutId)?.name ??
      this.t("Мой макет", "My layout");
    const entered = window.prompt(this.t("Название макета", "Layout name"), suggested);
    if (entered === null) return;
    const name = entered.trim().slice(0, 80);
    if (name === "") {
      this.toast(this.t("Введите название макета", "Enter a layout name"));
      return;
    }
    if (this.savedLayouts.length >= MAX_CONSTRUCTOR_LAYOUTS) {
      this.toast(this.t("Достигнут лимит сохранённых макетов", "The saved-layout limit was reached"));
      return;
    }
    const doc = cloneNode(this.doc);
    if (this.outputKey !== "") doc.output = this.outputKey;
    else delete doc.output;
    const serialised = serialiseDoc(doc);
    if (serialised.length > MAX_CONSTRUCTOR_LAYOUT_BYTES) {
      this.toast(this.t("Макет слишком большой для библиотеки", "The layout is too large for the library"));
      return;
    }
    const entry: SavedConstructorLayout = {
      id: newLayoutId(),
      name,
      updatedAt: Date.now(),
      output: this.outputKey,
      doc,
    };
    this.layoutEdits += 1;
    this.savedLayouts = [entry, ...this.savedLayouts].slice(0, MAX_CONSTRUCTOR_LAYOUTS);
    this.layoutId = entry.id;
    this.persistLayoutLibrary();
    this.updateLayoutControls();
    this.toast(this.t(`Макет «${name}» сохранён`, `Layout “${name}” saved`));
  }

  private saveSelectedLayout(): void {
    if (this.target !== "shell") return;
    const entry = this.savedLayouts.find((layout) => layout.id === this.layoutId);
    if (entry === undefined) {
      this.saveLayoutAs();
      return;
    }
    const doc = cloneNode(this.doc);
    if (this.outputKey !== "") doc.output = this.outputKey;
    else delete doc.output;
    if (serialiseDoc(doc).length > MAX_CONSTRUCTOR_LAYOUT_BYTES) {
      this.toast(this.t("Макет слишком большой для библиотеки", "The layout is too large for the library"));
      return;
    }
    entry.doc = doc;
    entry.output = this.outputKey;
    entry.updatedAt = Date.now();
    this.layoutEdits += 1;
    this.savedLayouts = [
      entry,
      ...this.savedLayouts.filter((layout) => layout.id !== entry.id),
    ];
    this.persistLayoutLibrary();
    this.updateLayoutControls();
    this.toast(this.t(`Макет «${entry.name}» обновлён`, `Layout “${entry.name}” updated`));
  }

  private loadSelectedLayout(): void {
    if (this.target !== "shell") return;
    const entry = this.savedLayouts.find((layout) => layout.id === this.layoutId);
    if (entry === undefined) {
      this.toast(this.t("Выберите сохранённый макет", "Choose a saved layout"));
      return;
    }
    if (!this.flushSave()) {
      this.toast(this.t("Не удалось сохранить текущий макет", "Could not save the current layout"));
      return;
    }
    if (entry.output !== "" && this.validOutput(entry.output)) {
      this.outputKey = entry.output;
    }
    this.pushUndo();
    this.doc = cloneNode(entry.doc);
    if (this.outputKey !== "") this.doc.output = this.outputKey;
    else delete this.doc.output;
    this.loadedFallback = false;
    this.mutated = true;
    this.selectedId = null;
    this.openPopovers.clear();
    this.openLaunchers.clear();
    this.collapsedLayers.clear();
    walkNodes(this.doc.root, (node) => {
      if (node.type === "popover") this.collapsedLayers.add(node.id);
    });
    this.closeLauncherPreview();
    this.fillTemplateSelect();
    this.renderAll();
    this.fit();
    this.saveNow();
    if (this.outputSelect !== null) this.syncOutputSelect();
    this.writePrefs();
    this.toast(this.t(`Макет «${entry.name}» загружен`, `Layout “${entry.name}” loaded`));
  }

  private renameSelectedLayout(): void {
    const entry = this.savedLayouts.find((layout) => layout.id === this.layoutId);
    if (entry === undefined) {
      this.toast(this.t("Выберите сохранённый макет", "Choose a saved layout"));
      return;
    }
    const entered = window.prompt(this.t("Новое название макета", "New layout name"), entry.name);
    if (entered === null) return;
    const name = entered.trim().slice(0, 80);
    if (name === "") return;
    entry.name = name;
    entry.updatedAt = Date.now();
    this.layoutEdits += 1;
    this.persistLayoutLibrary();
    this.updateLayoutControls();
    this.toast(this.t("Макет переименован", "Layout renamed"));
  }

  private deleteSelectedLayout(): void {
    const entry = this.savedLayouts.find((layout) => layout.id === this.layoutId);
    if (entry === undefined) return;
    if (!window.confirm(this.t(`Удалить макет «${entry.name}»?`, `Delete layout “${entry.name}”?`))) {
      return;
    }
    this.layoutEdits += 1;
    this.savedLayouts = this.savedLayouts.filter((layout) => layout.id !== entry.id);
    this.layoutId = "";
    this.persistLayoutLibrary();
    this.updateLayoutControls();
    this.toast(this.t("Макет удалён", "Layout deleted"));
  }

  private buildLeft(): HTMLElement {
    const tabs = h("div", { class: "sc-left-tabs" });
    const entries: readonly [LeftTab, string, string, string][] = [
      ["library", "Библиотека", "Library", "grid"],
      ["layers", "Слои", "Layers", "layers"],
    ];
    for (const [id, ru, en, glyph] of entries) {
      const button = h("button", {
        class: `sc-left-tab ${id === this.leftTab ? "active" : ""}`,
        attrs: { type: "button", "aria-selected": id === this.leftTab ? "true" : "false" },
        on: { click: () => this.setLeftTab(id) },
      }) as HTMLButtonElement;
      button.append(icon(glyph, 14), h("span", { text: this.t(ru, en) }));
      this.leftTabButtons.set(id, button);
      tabs.append(button);
    }
    const body = h("div", { class: "sc-left-body" });
    this.leftBody = body;
    this.renderLeft();
    return h("aside", { class: "sc-left" }, tabs, body);
  }

  private buildStage(): HTMLElement {
    const crumb = h("div", { class: "sc-crumbs" });
    this.crumbEl = crumb;
    const display = h("select", {
      class: "sc-select sc-display-select",
      attrs: { title: this.t("Размер холста", "Canvas size") },
    }) as HTMLSelectElement;
    for (const preset of DISPLAY_PRESETS) {
      display.append(h("option", { attrs: { value: preset.key }, text: preset.name }));
    }
    display.append(h("option", { attrs: { value: "custom" }, text: this.t("Свои размеры", "Custom") }));
    display.addEventListener("change", () => {
      const preset = DISPLAY_PRESETS.find((entry) => entry.key === display.value);
      if (preset === undefined) return;
      this.pushUndo();
      this.doc.display = { width: preset.width, height: preset.height, name: preset.key };
      this.applyDisplay();
      this.fit();
    });
    this.displaySelect = display;
    const output = h("select", {
      class: "sc-select sc-output-select",
      attrs: { title: this.t("Целевой экран / вывод", "Target display / output") },
    }) as HTMLSelectElement;
    output.addEventListener("change", () => this.switchOutput(output.value));
    output.style.display = this.outputs.length === 0 ? "none" : "";
    this.outputSelect = output;
    const modeBadge = h("span", { class: "sc-mode-badge is-preview" });
    this.previewBadge = modeBadge;
    const focus = h("button", {
      class: "sc-mini-button sc-focus-button",
      attrs: { type: "button", title: this.t("Фокус на холсте (F)", "Focus canvas (F)") },
      on: { click: () => this.toggleFocus() },
    }) as HTMLButtonElement;
    focus.append(
      icon("maximize", 14),
      h("span", { class: "sc-focus-label", text: this.t("Фокус", "Focus") }),
    );
    this.focusBtn = focus;

    const head = h(
      "div",
      { class: "sc-stage-head" },
      h("div", { class: "sc-stage-info" }, crumb, modeBadge),
      h(
        "div",
        { class: "sc-stage-head-right" },
        h("span", { class: "sc-hint", text: this.t("Ctrl+колесо — масштаб · Delete — удалить", "Ctrl+wheel — zoom · Delete — remove") }),
        output,
        focus,
        display,
      ),
    );

    const scroll = h("div", { class: "sc-scroll" });
    const canvas = h("div", { class: "sc-canvas" });
    const scene = h("div", { class: "sc-scene" });
    const guides = h(
      "div",
      { class: "sc-guides" },
      h("span", { class: "sc-guide sc-guide-v" }),
      h("span", { class: "sc-guide sc-guide-h" }),
    );
    const selection = this.buildSelection();
    selection.addEventListener("pointerdown", (event) => this.handleSelectionPointerDown(event));
    selection.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("[data-run-action]") === null) return;
      event.preventDefault();
      event.stopPropagation();
      this.testSelectedAction();
    });
    const drop = h("div", { class: "sc-drop-line" });
    const overlay = h("div", { class: "sc-canvas-overlay" }, guides, selection, drop);
    canvas.append(scene, overlay);
    scroll.append(canvas);
    this.scrollEl = scroll;
    this.canvasEl = canvas;
    this.sceneEl = scene;
    this.guidesEl = guides;
    this.selectionEl = selection;
    this.dropEl = drop;

    const statusCount = h("span", { class: "sc-status-item" });
    const statusSelection = h("span", { class: "sc-status-item sc-status-selection" });
    const statusZoom = h("span", { class: "sc-status-item" });
    this.statusCount = statusCount;
    this.statusSelection = statusSelection;
    this.statusZoom = statusZoom;
    const footer = h(
      "footer",
      { class: "sc-status" },
      statusCount,
      h("span", { class: "sc-status-sep" }),
      statusSelection,
      h("span", { class: "sc-status-spacer" }),
      h("span", { class: "sc-status-item", text: this.t("safe actions · local layout", "safe actions · local layout") }),
      h("span", { class: "sc-status-sep" }),
      statusZoom,
    );

    return h("main", { class: "sc-stage" }, head, scroll, footer);
  }

  private buildRight(): HTMLElement {
    const summary = h("div", { class: "sc-right-summary" });
    this.rightSummary = summary;
    const tabs = h("div", { class: "sc-right-tabs" });
    const entries: readonly [RightTab, string, string][] = [
      ["content", "Контент", "Content"],
      ["style", "Стиль", "Style"],
      ["css", "CSS", "CSS"],
      ["behavior", "Поведение", "Behavior"],
    ];
    for (const [id, ru, en] of entries) {
      const button = h("button", {
        class: `sc-right-tab ${id === this.rightTab ? "active" : ""}`,
        attrs: { type: "button", "aria-selected": id === this.rightTab ? "true" : "false" },
        text: this.t(ru, en),
        on: { click: () => this.setRightTab(id) },
      }) as HTMLButtonElement;
      this.rightTabButtons.set(id, button);
      tabs.append(button);
    }
    const body = h("div", { class: "sc-right-body" });
    this.rightBody = body;
    return h("aside", { class: "sc-right" }, summary, tabs, body);
  }

  private bind(): void {
    const scene = this.sceneEl;
    if (scene !== null) {
      scene.addEventListener("pointerdown", this.onScenePointerDown);
      scene.addEventListener("click", this.onSceneClick);
      scene.addEventListener("dblclick", this.onSceneDoubleClick);
      scene.addEventListener("pointerover", this.onScenePointerOver);
      scene.addEventListener("pointerout", this.onScenePointerOut);
      scene.addEventListener(
        "wheel",
        (event) => {
          if (!(event instanceof WheelEvent)) return;
          if (!event.ctrlKey && !event.metaKey && !event.altKey) return;
          event.preventDefault();
          this.setZoom(this.zoom + (event.deltaY < 0 ? 0.08 : -0.08), false);
        },
        { passive: false },
      );
    }
    const canvas = this.canvasEl;
    if (canvas !== null) {
      canvas.addEventListener("dragover", this.onSceneDragOver);
      canvas.addEventListener("dragleave", this.onSceneDragLeave);
      canvas.addEventListener("drop", this.onSceneDrop);
    }
    document.addEventListener("pointermove", this.onDocPointerMove, true);
    document.addEventListener("pointerup", this.onDocPointerUp, true);
    document.addEventListener("pointercancel", this.onDocPointerCancel, true);
    document.addEventListener("keydown", this.onDocKeyDown, true);
    window.addEventListener("blur", this.onWindowBlur);
    window.addEventListener("resize", this.onWindowResize);
    window.addEventListener("infinity-live-layout-changed", this.onLiveLayoutChanged);
    window.addEventListener("infinity-displays-changed", this.onDisplaysChanged);
    this.startSystemThemeWatch();
  }

  private unbind(): void {
    document.removeEventListener("pointermove", this.onDocPointerMove, true);
    document.removeEventListener("pointerup", this.onDocPointerUp, true);
    document.removeEventListener("pointercancel", this.onDocPointerCancel, true);
    document.removeEventListener("keydown", this.onDocKeyDown, true);
    window.removeEventListener("blur", this.onWindowBlur);
    window.removeEventListener("resize", this.onWindowResize);
    window.removeEventListener("infinity-live-layout-changed", this.onLiveLayoutChanged);
    window.removeEventListener("infinity-displays-changed", this.onDisplaysChanged);
  }

  private iconButton(name: string, title: string, action: () => void): HTMLButtonElement {
    const button = h("button", {
      class: "sc-icon-btn",
      attrs: { type: "button", title, "aria-label": title },
      on: { click: action },
    }) as HTMLButtonElement;
    button.append(icon(name, 15));
    return button;
  }

  private toggleButton(
    name: string,
    label: string,
    title: string,
    active: boolean,
    action: () => void,
  ): HTMLButtonElement {
    const button = h("button", {
      class: `sc-toggle ${active ? "is-active" : ""}`,
      attrs: { type: "button", title, "aria-pressed": String(active) },
      on: { click: action },
    }) as HTMLButtonElement;
    button.append(icon(name, 14), h("span", { class: "sc-toggle-label", text: label }));
    return button;
  }

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  private renderAll(): void {
    this.applyViewClasses();
    this.syncDisplaySelect();
    this.syncOutputSelect();
    this.renderScene();
    this.renderLayers();
    this.renderSummary();
    this.renderInspectorBody();
    this.syncHistory();
    this.updateBreadcrumb();
    this.updateStatus();
    this.syncCanvas();
  }

  private toggleFocus(): void {
    this.focusMode = !this.focusMode;
    this.applyViewClasses();
    requestAnimationFrame(() => {
      this.fit();
      this.renderSelection();
    });
  }

  private syncSystemTheme(): void {
    const theme = document.documentElement.dataset.theme;
    const scheme = document.documentElement.style.colorScheme;
    this.chromeTheme = theme === "light" || (theme !== "dark" && scheme === "light") ? "light" : "dark";
    this.root?.classList.toggle("sc-light", this.chromeTheme === "light");
  }

  private startSystemThemeWatch(): void {
    this.stopSystemThemeWatch();
    window.addEventListener("infinity-theme", this.onSystemTheme);
    if (typeof MutationObserver === "undefined") return;
    this.systemThemeObserver = new MutationObserver(this.onSystemTheme);
    this.systemThemeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "style"],
    });
  }

  private stopSystemThemeWatch(): void {
    window.removeEventListener("infinity-theme", this.onSystemTheme);
    this.systemThemeObserver?.disconnect();
    this.systemThemeObserver = null;
  }

  private visibleTemplates(): readonly (typeof TEMPLATES)[number][] {
    return this.target === "lock" ? LOCK_TEMPLATES : TEMPLATES;
  }

  private currentTemplateKey(): string {
    const entries = this.visibleTemplates();
    return entries.some((entry) => entry.key === this.templateKey)
      ? this.templateKey
      : (entries[0]?.key ?? "default");
  }

  private fillTemplateSelect(): void {
    const select = this.templateSelect;
    if (select === null) return;
    select.replaceChildren();
    for (const entry of this.visibleTemplates()) {
      select.append(
        h("option", { attrs: { value: entry.key }, text: this.t(entry.nameRu, entry.nameEn) }),
      );
    }
    select.value = this.currentTemplateKey();
  }

  private switchTarget(next: ConstructorTarget): void {
    if (next === this.target) return;
    if (!this.flushSave()) {
      this.toast(this.t("Не удалось сохранить текущий макет — переключение отменено", "Could not save the current layout — switch cancelled"));
      return;
    }
    if (this.target === "shell") this.shellTemplateKey = this.templateKey;
    else this.lockTemplateKey = this.templateKey;
    this.target = next;
    this.interact = false;
    this.sessionToken += 1;
    for (const timer of this.scriptTimers) window.clearTimeout(timer);
    this.scriptTimers.clear();
    this.scriptVars.clear();
    this.clipboard = null;
    this.styleClipboard = null;
    this.fieldSnapshot = null;
    this.fieldUndoPending = false;
    this.loadedFallback = false;
    this.mutated = false;
    this.doc = this.readDoc();
    this.templateKey = next === "lock" ? this.lockTemplateKey : this.shellTemplateKey;
    this.templateKey = this.currentTemplateKey();
    this.undoStack = [];
    this.redoStack = [];
    this.selectedId = null;
    this.openPopovers.clear();
    this.openLaunchers.clear();
    this.collapsedLayers.clear();
    walkNodes(this.doc.root, (node) => {
      if (node.type === "popover") this.collapsedLayers.add(node.id);
    });
    this.closeLauncherPreview();
    this.closeCodeMode(true);
    this.fillTemplateSelect();
    this.applyTargetChrome();
    this.renderLibraryList();
    this.renderAll();
    this.fit();
    this.writePrefs();
    this.toast(
      next === "lock"
        ? this.t("Экран блокировки: выберите шаблон или начните с нуля", "Lock screen: pick a template or start from scratch")
        : this.t("Оболочка: панели, доки и поповеры", "Shell: panels, docks and popovers"),
    );
  }

  private applyTargetChrome(): void {
    const lock = this.target === "lock";
    if (this.brandTitle !== null) {
      this.brandTitle.textContent = lock
        ? this.t("Конструктор блокировки", "Lock screen constructor")
        : this.t("Конструктор оболочки", "Shell constructor");
    }
    if (this.brandSubtitle !== null) {
      this.brandSubtitle.textContent = lock
        ? this.t("визуальная сборка · тема блокировки", "visual builder · lock theme")
        : this.t("визуальная сборка · черновик", "visual builder · draft");
    }
    for (const [id, button] of this.targetButtons) {
      button.classList.toggle("active", id === this.target);
      button.setAttribute("aria-pressed", String(id === this.target));
    }
    if (this.themeSaveBtn !== null) {
      this.themeSaveBtn.style.display = lock ? "" : "none";
      this.themeSaveBtn.disabled = !lock;
    }
    if (this.liveLayoutBtn !== null) {
      this.liveLayoutBtn.style.display = lock ? "none" : "";
      this.liveLayoutBtn.disabled = lock;
    }
    if (this.livePreviewBtn !== null) {
      this.livePreviewBtn.style.display = lock ? "none" : "";
    }
    if (this.layoutsMenu !== null) {
      this.layoutsMenu.style.display = lock ? "none" : "";
    }
    if (this.outputSelect !== null) {
      this.outputSelect.style.display = lock || this.outputs.length === 0 ? "none" : "";
    }
    this.syncPreviewBadge();
    this.syncLiveLayoutButton();
    if (this.root !== null) {
      this.root.classList.toggle("sc-target-lock", lock);
      this.root.setAttribute(
        "aria-label",
        lock
          ? this.t("Конструктор экрана блокировки", "Lock screen constructor")
          : this.t("Конструктор оболочки", "Shell constructor"),
      );
    }
  }

  private syncLiveLayoutButton(): void {
    const button = this.liveLayoutBtn;
    if (button === null) return;
    const applied = this.layout?.isEnabled(this.outputKey || undefined) === true;
    const title = applied
      ? this.t("Обновить макет в оболочке", "Update the live shell layout")
      : this.t("Применить макет к оболочке", "Apply layout to the shell");
    button.replaceChildren(icon("monitor", 15));
    button.title = title;
    button.setAttribute("aria-label", title);
    button.setAttribute("aria-pressed", String(applied));
    button.classList.toggle("is-active", applied);
    const revert = this.liveRevertBtn;
    if (revert !== null) {
      revert.style.display = applied && this.target === "shell" ? "" : "none";
      revert.disabled = !applied;
    }
  }

  private applyLiveLayout(): void {
    if (this.target !== "shell") {
      this.toast(this.t("Макеты оболочки применяются из режима «Оболочка»", "Shell layouts are applied in Shell mode"));
      return;
    }
    const bridge = this.layout;
    if (bridge === undefined) {
      this.toast(this.t("Применение к оболочке недоступно", "Live shell application is unavailable"));
      return;
    }
    const alreadyApplied = bridge.isEnabled(this.outputKey || undefined);
    const outputLabel = this.outputKey === "" ? this.t("основной экран", "the primary output") : this.outputKey;
    if (
      !alreadyApplied &&
      !window.confirm(
        this.t(
          `Применить этот макет к выводу «${outputLabel}»? Панель и док на этом экране будут заменены, но их можно вернуть кнопкой «Отменить макет».`,
          `Apply this layout to “${outputLabel}”? The panel and dock on that output will be replaced; use Revert layout to restore them.`,
        ),
      )
    ) {
      return;
    }
    if (
      !this.doc.root.children.some(
        (child) => child.hidden !== true && child.type !== "popover",
      )
    ) {
      this.toast(
        this.t(
          "Добавьте панель, док, лаунчер или свободную область",
          "Add a panel, dock, launcher or free area first",
        ),
      );
      return;
    }
    if (this.outputKey !== "") this.doc.output = this.outputKey;
    else delete this.doc.output;
    const serialised = serialiseDoc(this.doc);
    if (serialised.length > MAX_LIVE_LAYOUT_BYTES) {
      this.toast(this.t("Макет слишком большой для живой оболочки", "The layout is too large for the live shell"));
      return;
    }
    const applied = bridge.apply(serialised, true, this.outputKey || undefined);
    this.syncLiveLayoutButton();
    if (!applied) {
      this.toast(
        this.t(
          `Макет сохранён для вывода «${outputLabel}» — он применится при подключении.`,
          `The layout was saved for “${outputLabel}” — it will apply when the output connects.`,
        ),
      );
      return;
    }
    this.toast(
      alreadyApplied
        ? this.t(
            "Макет обновлён в живой оболочке.",
            "The live shell layout was updated.",
          )
        : this.t(
            `Макет применён к выводу «${outputLabel}». Кнопка «Отменить макет» вернёт стандарт.`,
            `Layout applied to “${outputLabel}”. Revert layout restores the native shell.`,
          ),
    );
  }

  private revertLiveLayout(): void {
    const bridge = this.layout;
    if (bridge === undefined || !bridge.isEnabled()) return;
    const reverted = bridge.apply("", false);
    this.syncLiveLayoutButton();
    if (!reverted) {
      this.toast(this.t("Не удалось вернуть стандартную оболочку", "Could not restore the native shell"));
      return;
    }
    this.toast(this.t("Макет отключён — возвращена стандартная оболочка", "Layout disabled - the native shell is back"));
  }

  private saveCurrentTheme(): void {
    if (this.target !== "lock") {
      this.toast(this.t("Темы сохраняются в режиме экрана блокировки", "Themes are saved in lock-screen mode"));
      return;
    }
    const suggested = this.t("Моя тема блокировки", "My lock theme");
    const entered = window.prompt(this.t("Название темы блокировки", "Lock theme name"), suggested);
    if (entered === null) return;
    const name = entered.trim().slice(0, 80);
    if (name === "") {
      this.toast(this.t("Введите название темы", "Enter a theme name"));
      return;
    }
    const lock: ScLockSettings = { ...DEFAULT_LOCK_SETTINGS, ...(this.doc.lock ?? {}) };
    this.doc.lock = lock;
    const design: SavedConstructorTheme["design"] =
      this.templateKey === "lock-minimal"
        ? "minimal"
        : this.templateKey === "lock-aurora"
          ? "aurora"
          : this.templateKey === "lock-photo"
            ? "photo"
            : "infinity";
    const draft = {
      name,
      kind: "lock" as const,
      doc: cloneNode(this.doc),
      lock,
      design,
    };
    if (JSON.stringify(draft).length > MAX_CONSTRUCTOR_THEME_BYTES) {
      this.toast(this.t("Тема слишком большая для локального хранилища", "The theme is too large for local storage"));
      return;
    }
    const saved = saveConstructorTheme(draft);
    if (saved === null) {
      this.toast(this.t("Не удалось сохранить тему", "Could not save the theme"));
      return;
    }
    window.dispatchEvent(new CustomEvent("infinity-constructor-themes-changed"));
    this.renderInspectorBody();
    this.toast(
      this.t(
        `Тема «${saved.name}» сохранена · доступна в «Блокировке» и «Дизайнах»`,
        `Theme “${saved.name}” saved · available in Lock and Designs`,
      ),
    );
  }

  // ---------------------------------------------------------------------
  // Code mode
  // ---------------------------------------------------------------------

  private openCodeMode(): void {
    if (this.codeOpen) {
      this.codeEditor?.focus();
      return;
    }
    this.codeOpen = true;
    this.codeDirty = false;
    this.codeScope = this.selectedId !== null && this.selectedNode()?.type !== "desktop" ? "node" : "doc";
    const overlay = h("div", {
      class: "sc-code-overlay",
      attrs: { role: "dialog", "aria-modal": "true", "aria-label": this.t("Режим кода", "Code mode") },
    });
    const panel = h("div", { class: "sc-code-panel" });
    const title = h("div", { class: "sc-code-title" }, icon("code", 16), h("b", { text: this.t("Режим кода", "Code mode") }));
    const scope = h("select", { class: "sc-select sc-code-scope" }) as HTMLSelectElement;
    scope.append(
      h("option", { attrs: { value: "doc" }, text: this.t("Весь макет (JSON)", "Whole layout (JSON)") }),
      h("option", { attrs: { value: "node" }, text: this.t("Выбранный элемент", "Selected element") }),
    );
    scope.value = this.codeScope;
    this.codeScopeSelect = scope;
    const close = this.iconButton("close", this.t("Закрыть режим кода", "Close code mode"), () => this.closeCodeMode());
    const editor = h("textarea", {
      class: "sc-code-editor",
      attrs: { spellcheck: "false", wrap: "off", "aria-label": this.t("JSON макета", "Layout JSON") },
    }) as HTMLTextAreaElement;
    this.codeEditor = editor;
    const status = h("span", { class: "sc-code-status", text: this.t("Редактирование JSON · применяется только по кнопке", "Editing JSON · applies only with the button") });
    const apply = h("button", {
      class: "sc-save",
      attrs: {
        type: "button",
        title: this.t("Применить JSON", "Apply JSON"),
        "aria-label": this.t("Применить JSON", "Apply JSON"),
      },
      on: { click: () => this.applyCode() },
    });
    apply.append(icon("check", 14), h("span", { text: this.t("Применить", "Apply") }));
    const format = h("button", {
      class: "sc-mini-button",
      text: this.t("Формат", "Format"),
      attrs: { type: "button" },
      on: {
        click: () => {
          try {
            editor.value = JSON.stringify(JSON.parse(editor.value), null, 2);
            this.codeDirty = true;
          } catch {
            this.toast(this.t("JSON не разобран", "JSON could not be parsed"));
          }
        },
      },
    });
    const copy = h("button", {
      class: "sc-mini-button",
      text: this.t("Копировать", "Copy"),
      attrs: { type: "button" },
      on: {
        click: () => {
          void navigator.clipboard?.writeText(editor.value).then(
            () => this.toast(this.t("JSON скопирован", "JSON copied")),
            () => this.toast(this.t("Не удалось скопировать", "Could not copy")),
          );
        },
      },
    });
    const refresh = (): void => {
      this.codeScope = scope.value === "node" ? "node" : "doc";
      editor.value = this.codeText();
      editor.scrollTop = 0;
      editor.selectionStart = 0;
      editor.selectionEnd = 0;
      this.codeDirty = false;
      status.textContent =
        this.codeScope === "doc"
          ? this.t("JSON всего макета", "Whole layout JSON")
          : this.t("JSON выбранного элемента", "Selected element JSON");
    };
    scope.addEventListener("change", () => {
      if (this.codeDirty && !window.confirm(this.t("Отменить правки в редакторе?", "Discard the editor changes?"))) {
        scope.value = this.codeScope;
        return;
      }
      refresh();
    });
    editor.addEventListener("input", () => {
      this.codeDirty = true;
    });
    refresh();
    panel.append(
      h("div", { class: "sc-code-head" }, title, h("div", { class: "sc-code-head-right" }, scope, close)),
      editor,
      h("div", { class: "sc-code-foot" }, status, h("div", { class: "sc-code-actions" }, copy, format, apply)),
    );
    overlay.append(panel);
    overlay.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      if (event.target === overlay) this.closeCodeMode();
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
        this.closeCodeMode();
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        this.applyCode();
      } else if (event.key === "Tab") {
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (first === undefined || last === undefined) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
    this.root?.append(overlay);
    this.codeOverlay = overlay;
    requestAnimationFrame(() => editor.focus());
  }

  private codeText(): string {
    if (this.codeScope === "node") {
      const node = this.selectedNode();
      if (node !== null && node.type !== "desktop") return JSON.stringify(node, null, 2);
    }
    return serialiseDoc(this.doc);
  }

  private applyCode(): void {
    const editor = this.codeEditor;
    if (editor === null) return;
    let raw: unknown;
    try {
      raw = JSON.parse(editor.value) as unknown;
    } catch {
      this.toast(this.t("JSON не разобран", "JSON could not be parsed"));
      return;
    }
    if (this.codeScope === "doc") {
      const doc = sanitiseDoc(raw);
      if (doc === null) {
        this.toast(this.t("JSON не похож на макет конструктора", "JSON is not a constructor layout"));
        return;
      }
      if (this.target === "lock" && doc.screen !== "lock") {
        this.toast(this.t("Этот JSON относится к оболочке, а не к блокировке", "This JSON is for the shell, not the lock screen"));
        return;
      }
      if (this.target === "shell" && doc.screen === "lock") {
        this.toast(this.t("Этот JSON относится к блокировке, а не к оболочке", "This JSON is for the lock screen, not the shell"));
        return;
      }
      this.pushUndo();
      this.doc = doc;
      if (this.doc.screen === "lock") this.doc.lock = { ...DEFAULT_LOCK_SETTINGS, ...(this.doc.lock ?? {}) };
      this.selectedId = null;
      this.openPopovers.clear();
      this.openLaunchers.clear();
      this.collapsedLayers.clear();
      this.renderAll();
      this.saveNow();
      this.toast(this.t("Код применён", "Code applied"));
      this.closeCodeMode(true);
      return;
    }
    const selected = this.selectedNode();
    if (selected === null || selected.type === "desktop") {
      this.toast(this.t("Сначала выберите элемент", "Select an element first"));
      return;
    }
    const wrapper = sanitiseDoc({
      version: 1,
      display: this.doc.display,
      screen: this.doc.screen,
      lock: this.doc.lock,
      root: {
        id: "code-root",
        type: "desktop",
        name: "Code root",
        style: {},
        props: {},
        children: [raw],
      },
    });
    const incoming = wrapper?.root.children[0];
    if (incoming === undefined) {
      this.toast(this.t("Код элемента не прошёл проверку", "The element code did not validate"));
      return;
    }
    if (selected.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    const parent = findParent(this.doc.root, selected.id);
    if (parent === null || !canAccept(parent, incoming)) {
      this.toast(this.t("Элемент нельзя вставить в это место", "The element cannot be placed here"));
      return;
    }
    const index = parent.children.findIndex((child) => child.id === selected.id);
    if (index < 0) return;
    this.pushUndo();
    // The wrapper only sanitised the incoming subtree. Regenerate its ids so
    // they cannot collide with existing nodes elsewhere in the document.
    regenerateIds(incoming);
    incoming.id = selected.id;
    parent.children[index] = incoming;
    this.selectedId = incoming.id;
    this.openPopovers.clear();
    this.openLaunchers.clear();
    this.renderAll();
    this.saveNow();
    this.toast(this.t("Элемент обновлён из кода", "Element updated from code"));
    this.closeCodeMode(true);
  }

  private closeCodeMode(force = false): void {
    if (!this.codeOpen && this.codeOverlay === null) return;
    if (!force && this.codeDirty && !window.confirm(this.t("Закрыть без применения правок?", "Close without applying the changes?"))) {
      return;
    }
    this.codeDirty = false;
    this.codeOpen = false;
    this.codeOverlay?.remove();
    this.codeOverlay = null;
    this.codeEditor = null;
    this.codeScopeSelect = null;
    this.root?.focus({ preventScroll: true });
  }

  private applyViewClasses(): void {
    const root = this.root;
    if (root === null) return;
    root.classList.toggle("sc-light", this.chromeTheme === "light");
    root.classList.toggle("sc-focus", this.focusMode);
    root.classList.toggle("sc-grid-on", this.showGrid);
    root.classList.toggle("sc-interact", this.interact);
    root.classList.toggle("sc-edit", !this.interact);
    root.classList.toggle("sc-target-lock", this.target === "lock");
    if (this.focusBtn !== null) {
      this.focusBtn.classList.toggle("is-active", this.focusMode);
      this.focusBtn.setAttribute("aria-pressed", String(this.focusMode));
    }
    for (const [button, active] of [
      [this.gridBtn, this.showGrid],
      [this.snapBtn, this.snap],
      [this.popoverBtn, this.showPopovers],
      [this.interactBtn, this.interact],
    ] as const) {
      if (button === null) continue;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  private renderScene(): void {
    const scene = this.sceneEl;
    if (scene === null) return;
    const root = this.doc.root;
    const desktop = h("div", { class: "sc-desktop" });
    desktop.dataset.scId = root.id;
    desktop.setAttribute("style", this.desktopStyle());
    if (root.children.length === 0) {
      desktop.append(
        h(
          "div",
          { class: "sc-empty-desktop" },
          h("b", { text: this.t("Чистый холст", "Blank canvas") }),
          h("span", { text: this.t("Перетащите панель, док или кнопку из библиотеки", "Drag a panel, dock or widget from the library") }),
        ),
      );
    }
    for (const child of root.children) {
      if (!this.shouldRender(child)) continue;
      desktop.append(this.renderNode(child, root));
    }
    const popLayer = h("div", { class: "sc-popover-layer" });
    const grid = h("div", { class: "sc-grid-overlay" });
    scene.replaceChildren(desktop, popLayer, grid);
    this.desktopEl = desktop;
    this.popoverLayer = popLayer;
    this.syncCanvas();
    this.refreshPopovers();
    this.renderLauncherPreview();
    this.renderSelection();
    this.updateStatus();
  }

  private openLauncherFor(node: ScNode): void {
    const launcher = node.children.find((child) => child.type === "launcher");
    if (launcher !== undefined) {
      if (this.openLaunchers.has(launcher.id)) this.openLaunchers.delete(launcher.id);
      else {
        this.openLaunchers.clear();
        this.openLaunchers.add(launcher.id);
        this.openPopovers.clear();
      }
      this.closeLauncherPreview();
      this.refreshPopovers();
      return;
    }
    this.openLauncherPreview(this.nodeElement(node.id) ?? undefined, node);
  }

  private openLauncherPreview(trigger?: HTMLElement, source?: ScNode): void {
    if (Date.now() < this.launcherSuppressUntil) return;
    if (this.launcherOpen) {
      this.closeLauncherPreview();
      return;
    }
    this.closeAllPopovers();
    this.launcherOpen = true;
    this.launcherSource = source ?? null;
    this.launcherReturnFocus =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    document.addEventListener("pointerdown", this.onDocLauncherPointerDown, true);
    this.renderLauncherPreview();
    if (this.zoom < 0.45) {
      this.toast(
        this.t(
          "Лаунчер открыт · кнопка «Фокус» увеличит предпросмотр",
          "Launcher opened · use the Focus button to zoom in",
        ),
      );
    }
  }

  private closeLauncherPreview(): void {
    this.launcherOpen = false;
    this.root?.classList.remove("sc-launcher-open");
    document.removeEventListener("pointerdown", this.onDocLauncherPointerDown, true);
    this.launcherEl?.remove();
    this.launcherEl = null;
    this.launcherSource = null;
    const target = this.launcherReturnFocus;
    this.launcherReturnFocus = null;
    if (target !== null && target.isConnected) target.focus({ preventScroll: true });
    else this.root?.focus({ preventScroll: true });
  }

  private makeLauncherEditable(): void {
    const source = this.launcherSource;
    this.closeLauncherPreview();
    if (source === null) {
      this.toast(this.t("Не удалось определить кнопку лаунчера", "Could not find the launcher button"));
      return;
    }
    const current = findNode(this.doc.root, source.id);
    if (current === null) {
      this.toast(this.t("Кнопка лаунчера больше не существует", "The launcher button no longer exists"));
      return;
    }
    const existing = current.children.find((child) => child.type === "launcher");
    if (existing !== undefined) {
      this.selectedId = existing.id;
      this.openLaunchers.clear();
      this.openLaunchers.add(existing.id);
      this.renderAll();
      this.toast(this.t("Меню лаунчера открыто для редактирования", "Launcher menu opened for editing"));
      return;
    }
    const launcher = makeLauncherOverlay();
    if (!canAccept(current, launcher)) {
      this.toast(this.t("К этой кнопке нельзя прикрепить меню", "This button cannot host a launcher menu"));
      return;
    }
    this.pushUndo();
    current.children.push(launcher);
    this.selectedId = launcher.id;
    this.openLaunchers.clear();
    this.openLaunchers.add(launcher.id);
    this.renderAll();
    this.saveNow();
    this.toast(
      this.t(
        "Демо-лаунчер заменён редактируемым меню. Выбирайте элементы и меняйте стиль.",
        "The demo launcher was replaced with an editable menu. Select elements and restyle it.",
      ),
    );
  }

  private renderLauncherPreview(): void {
    this.launcherEl?.remove();
    this.launcherEl = null;
    this.root?.classList.toggle("sc-launcher-open", this.launcherOpen);
    const scene = this.sceneEl;
    if (!this.launcherOpen || scene === null) return;
    const overlay = h("div", {
      class: "sc-launcher",
      attrs: {
        role: "dialog",
        "aria-modal": "true",
        "aria-label": this.t("Предпросмотр лаунчера", "Launcher preview"),
      },
    });
    const panel = h("div", { class: "sc-launcher-panel" });
    const search = h("input", {
      class: "sc-launcher-search",
      attrs: {
        type: "search",
        placeholder: this.t("Поиск приложений…", "Search applications…"),
        "aria-label": this.t("Поиск приложений", "Search applications"),
      },
    }) as HTMLInputElement;
    const grid = h("div", { class: "sc-launcher-grid" });
    const empty = h("div", {
      class: "sc-launcher-empty",
      text: this.t("Ничего не найдено", "Nothing found"),
    });
    const close = (): void => this.closeLauncherPreview();
    const openApp = (name: string): void => {
      if (this.livePreview && this.layout !== undefined) {
        const handled = this.layout.action("openApp", {
          id: "launcher-preview",
          type: "button",
          name,
          text: name,
          style: {},
          props: { app: name },
          children: [],
        });
        this.toast(
          handled
            ? this.t(`Живое приложение «${name}»`, `Live application “${name}”`)
            : this.t(
                `Живая оболочка не нашла «${name}»`,
                `The live shell did not find “${name}”`,
              ),
        );
      } else {
        this.toast(
          this.t(`Предпросмотр: приложение «${name}»`, `Preview: application “${name}”`),
        );
      }
      close();
    };
    const renderApps = (): void => {
      grid.replaceChildren();
      const query = search.value.trim().toLowerCase();
      let found = 0;
      for (const app of this.launcherApps()) {
        if (query !== "" && !`${app.name} ${app.hint}`.toLowerCase().includes(query)) continue;
        found += 1;
        const button = h("button", {
          class: "sc-launcher-app",
          attrs: { type: "button", title: app.hint },
        });
        button.append(
          h("span", { class: "sc-launcher-app-icon" }, icon(app.icon, 26)),
          h("b", { text: app.name }),
          h("small", { text: app.hint }),
        );
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          openApp(app.name);
        });
        grid.append(button);
      }
      empty.style.display = found === 0 ? "grid" : "none";
    };
    const closeButton = h("button", {
      class: "sc-launcher-close",
      attrs: { type: "button", title: this.t("Закрыть лаунчер", "Close launcher"), "aria-label": this.t("Закрыть лаунчер", "Close launcher") },
    });
    closeButton.append(icon("close", 16));
    closeButton.addEventListener("click", (event) => {
      event.stopPropagation();
      close();
    });
    const focusButton = h("button", {
      class: "sc-launcher-close",
      attrs: {
        type: "button",
        title: this.t("Увеличить предпросмотр", "Zoom the preview"),
        "aria-label": this.t("Увеличить предпросмотр", "Zoom the preview"),
      },
    });
    focusButton.append(icon("maximize", 15));
    focusButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleFocus();
    });
    const editButton = h("button", {
      class: "sc-launcher-close sc-launcher-edit",
      attrs: {
        type: "button",
        title: this.t("Редактировать меню", "Edit the menu"),
        "aria-label": this.t("Редактировать меню", "Edit the menu"),
      },
    });
    editButton.append(icon("code", 15));
    editButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.makeLauncherEditable();
    });
    const header = h(
      "div",
      { class: "sc-launcher-head" },
      h(
        "div",
        { class: "sc-launcher-brand" },
        h("span", { class: "sc-launcher-mark" }, icon("infinity", 18)),
        h(
          "div",
          {},
          h("b", { text: this.t("Все приложения", "All applications") }),
          h("small", {
            text:
              this.layout !== undefined
                ? this.t("InfinityOS · каталог оболочки", "InfinityOS · shell catalog")
                : this.t("InfinityOS · предпросмотр", "InfinityOS · preview"),
          }),
        ),
      ),
      h("div", { class: "sc-launcher-actions" }, editButton, focusButton, closeButton),
    );
    panel.append(
      header,
      search,
      h("div", { class: "sc-launcher-kicker", text: this.t("Приложения", "Applications") }),
      grid,
      empty,
      h(
        "div",
        { class: "sc-launcher-foot" },
        h("span", { text: this.t("Enter — открыть · Esc — закрыть", "Enter — open · Esc — close") }),
      ),
    );
    overlay.append(panel);
    overlay.addEventListener("pointerdown", (event) => event.stopPropagation());
    panel.addEventListener("pointerdown", (event) => event.stopPropagation());
    overlay.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.target === overlay && event.detail <= 1) close();
    });
    panel.addEventListener("click", (event) => event.stopPropagation());
    search.addEventListener("input", renderApps);
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
        close();
      } else if (event.key === "Enter") {
        event.stopPropagation();
        event.preventDefault();
        grid.querySelector<HTMLButtonElement>(".sc-launcher-app")?.click();
      }
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (first === undefined || last === undefined) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    renderApps();
    scene.append(overlay);
    this.launcherEl = overlay;
    requestAnimationFrame(() => search.focus());
  }

  private desktopStyle(): string {
    const style = this.doc.root.style;
    const parts = ["box-sizing:border-box", "overflow:hidden"];
    if (style.background !== undefined) parts.push(`background:${style.background}`);
    if (style.backgroundImage !== undefined) parts.push(`background-image:${style.backgroundImage}`);
    if (style.backgroundSize !== undefined) parts.push(`background-size:${style.backgroundSize}`);
    if (style.backgroundPosition !== undefined) parts.push(`background-position:${style.backgroundPosition}`);
    if (style.backgroundRepeat !== undefined) parts.push(`background-repeat:${style.backgroundRepeat}`);
    if (style.backgroundBlendMode !== undefined) parts.push(`background-blend-mode:${style.backgroundBlendMode}`);
    if (style.color !== undefined) parts.push(`color:${style.color}`);
    if (style.borderWidth !== undefined && style.borderWidth > 0) {
      parts.push(`border:${style.borderWidth}px ${style.borderStyle ?? "solid"} ${style.borderColor ?? "transparent"}`);
    }
    if (style.radius !== undefined) parts.push(`border-radius:${style.radius}px`);
    if (
      style.radiusTopLeft !== undefined ||
      style.radiusTopRight !== undefined ||
      style.radiusBottomRight !== undefined ||
      style.radiusBottomLeft !== undefined
    ) {
      const base = style.radius ?? 0;
      parts.push(
        `border-radius:${style.radiusTopLeft ?? base}px ${style.radiusTopRight ?? base}px ${style.radiusBottomRight ?? base}px ${style.radiusBottomLeft ?? base}px`,
      );
    }
    if (style.padding !== undefined) parts.push(`padding:${style.padding}px`);
    if (style.fontFamily !== undefined) parts.push(`font-family:${style.fontFamily}`);
    if (style.fontSize !== undefined) parts.push(`font-size:${style.fontSize}px`);
    if (style.fontWeight !== undefined) parts.push(`font-weight:${style.fontWeight}`);
    if (style.lineHeight !== undefined) parts.push(`line-height:${style.lineHeight}`);
    if (style.letterSpacing !== undefined) parts.push(`letter-spacing:${style.letterSpacing}px`);
    if (style.opacity !== undefined) parts.push(`opacity:${style.opacity}`);
    if (style.blur !== undefined && style.blur > 0) {
      parts.push(`backdrop-filter:blur(${style.blur}px)`);
      parts.push(`-webkit-backdrop-filter:blur(${style.blur}px)`);
    }
    if (style.shadow !== undefined) parts.push(`box-shadow:${style.shadow}`);
    if (style.textShadow !== undefined) parts.push(`text-shadow:${style.textShadow}`);
    if (style.filter !== undefined) parts.push(`filter:${style.filter}`);
    if (style.transform !== undefined) parts.push(`transform:${style.transform}`);
    if (style.transition !== undefined) parts.push(`transition:${style.transition}`);
    if (style.mixBlendMode !== undefined) parts.push(`mix-blend-mode:${style.mixBlendMode}`);
    if (style.extra !== undefined) parts.push(style.extra);
    return parts.join(";");
  }

  private shouldRender(node: ScNode): boolean {
    if (node.hidden && this.interact) return false;
    if (this.interact && !this.conditionVisible(node)) return false;
    return true;
  }

  private conditionVisible(node: ScNode): boolean {
    const state = this.previewData();
    switch (String(node.props.condition ?? "")) {
      case "wifi":
        return state.wifi;
      case "bluetooth":
        return state.bluetooth;
      case "media":
        return state.media;
      case "notifications":
        return state.notifications > 0;
      case "battery-low":
        return state.battery < 20;
      case "charging":
        return state.charging;
      default:
        return true;
    }
  }

  private renderNode(node: ScNode, parent: ScNode): HTMLElement {
    const typeClass = node.type === "launcher" ? "sc-launcher-menu" : `sc-${node.type}`;
    const element = h("div", {
      class: `sc-node ${typeClass}${this.isOn(node) ? " is-on" : ""}${node.hidden ? " is-hidden-node" : ""}${node.locked ? " is-locked" : ""}`,
    });
    element.dataset.scId = node.id;
    element.dataset.scType = node.type;
    if (node.id === this.selectedId) element.classList.add("is-selected");
    element.setAttribute("style", this.nodeStyleString(node, parent));
    if (node.locked) element.setAttribute("title", this.t("Заблокировано", "Locked"));

    if (node.type === "button") {
      this.renderButtonContent(element, node);
    } else if (node.type === "label") {
      const iconName = node.icon ?? (node.props.showIcon === false ? "" : this.bindIcon(node));
      if (iconName !== "") element.append(icon(iconName, this.iconSize(node)));
      const text = this.labelText(node);
      element.append(h("span", { class: "sc-label-text", text }));
      const bind = String(node.props.bind ?? "");
      if (bind !== "") element.dataset.scBind = bind;
    } else if (node.type === "slider") {
      const bind = String(node.props.bind ?? "");
      const state = this.previewData();
      const value =
        bind === "volume"
          ? state.volume
          : bind === "brightness"
            ? state.brightness
            : clampNumber(Number(node.props.value ?? 0), 0, 100);
      element.append(
        h(
          "div",
          { class: "sc-slider-head" },
          h("span", { text: node.text ?? node.name }),
          h("span", { class: "sc-slider-value", text: `${Math.round(value)}%` }),
        ),
        h(
          "div",
          { class: "sc-slider-track" },
          h("span", { class: "sc-slider-fill", style: { width: `${value}%` } }),
        ),
      );
    } else if (node.type === "separator") {
      element.setAttribute("aria-hidden", "true");
    } else if (node.type === "spacer") {
      element.setAttribute("aria-hidden", "true");
    } else if (node.type === "popover") {
      element.classList.add("sc-popover");
      if (node.children.length === 0) {
        element.append(h("span", { class: "sc-empty", text: this.t("Пустой поповер", "Empty popover") }));
      }
    } else if (node.type === "launcher") {
      element.classList.add("sc-launcher-sheet");
      if (node.children.length === 0) {
        element.append(h("span", { class: "sc-empty", text: this.t("Пустое меню лаунчера", "Empty launcher menu") }));
      }
    } else if (node.type === "free") {
      element.dataset.free = "true";
    }

    if (canContain(node) && node.type !== "button") {
      let rendered = 0;
      for (const child of node.children) {
        if (child.type === "popover" || child.type === "launcher") continue;
        if (!this.shouldRender(child)) continue;
        rendered += 1;
        element.append(this.renderNode(child, node));
      }
      if (rendered === 0 && node.type !== "popover" && node.type !== "launcher" && node.type !== "desktop") {
        element.append(h("span", { class: "sc-empty", text: this.t("Перетащите сюда", "Drop here") }));
      }
    }
    if (node.type === "button" && node.children.some((child) => child.type === "popover")) {
      element.classList.add("sc-has-popover");
    }
    if (node.type === "button" && node.children.some((child) => child.type === "launcher")) {
      element.classList.add("sc-has-launcher");
    }
    if (node.hidden) {
      element.append(h("span", { class: "sc-node-flag", text: this.t("скрыто", "hidden") }));
    }
    return element;
  }

  private renderButtonContent(element: HTMLElement, node: ScNode): void {
    const content = h("span", { class: "sc-button-content" });
    if (node.icon !== undefined && node.icon !== "") {
      content.append(icon(node.icon, this.iconSize(node)));
    }
    const text = this.labelText(node);
    const showLabel =
      node.props.showLabel === true ||
      (text !== "" && node.icon === undefined) ||
      (node.kind === "battery" && text !== "");
    const state = this.previewData();
    if (showLabel) content.append(h("span", { class: "sc-button-label", text }));
    if (node.kind === "battery") {
      content.append(h("span", { class: "sc-button-label", text: `${Math.round(state.battery)}%` }));
      if (state.battery < 20) element.classList.add("is-low");
      if (state.charging) element.classList.add("is-charging");
    }
    element.append(content);
    const count = node.kind === "notifications" ? state.notifications : Number(node.props.count ?? 0);
    if (node.kind === "notifications" && count > 0) {
      element.append(h("span", { class: "sc-badge", text: String(count) }));
    }
    if (TOGGLE_KINDS.has(node.kind ?? "") && this.isOn(node)) {
      element.append(h("span", { class: "sc-state-led" }));
    }
  }

  private iconSize(node: ScNode): number {
    const height = node.style.height ?? 40;
    return clampNumber(Math.round(height * 0.45), 10, 22);
  }

  private bindIcon(node: ScNode): string {
    switch (String(node.props.bind ?? "")) {
      case "clock":
        return "clock";
      case "date":
        return "calendar";
      case "battery":
        return "battery";
      case "volume":
        return "volume";
      case "wifi-ssid":
        return "wifi";
      case "notifications":
        return "bell";
      case "media-title":
        return "play";
      case "weather":
        if (this.livePreview && this.layout !== undefined) {
          try {
            return this.layout.snapshot().weatherIcon ?? "cloud";
          } catch {
            return "cloud";
          }
        }
        return "cloud";
      default:
        return "";
    }
  }

  private labelText(node: ScNode): string {
    const state = this.previewData();
    switch (String(node.props.bind ?? "")) {
      case "clock":
        return this.clockText();
      case "date":
        return this.dateText();
      case "battery":
        return `${Math.round(state.battery)}%`;
      case "volume":
        return `${Math.round(state.volume)}%`;
      case "wifi-ssid":
        return state.wifi ? state.ssid : this.t("Wi-Fi выключен", "Wi-Fi off");
      case "notifications":
        return String(state.notifications);
      case "media-title":
        return state.media ? state.mediaTitle : this.t("Нет медиа", "No media");
      case "weather":
        return state.weather;
      default:
        return node.text ?? "";
    }
  }

  private isOn(node: ScNode): boolean {
    const state = this.previewData();
    const action = String(node.props.action ?? "");
    switch (node.kind) {
      case "wifi":
        return state.wifi;
      case "bluetooth":
        return state.bluetooth;
      case "theme":
        return state.theme === "dark";
      case "dnd":
        return state.dnd;
      case "night":
        return state.night;
      case "media": {
        const action = String(node.props.action ?? "");
        return action !== "mediaPrev" && action !== "mediaNext" && state.media;
      }
      default:
        break;
    }
    if (action === "toggleWifi") return state.wifi;
    if (action === "toggleBluetooth") return state.bluetooth;
    if (action === "toggleTheme") return state.theme === "dark";
    if (action === "toggleDnd") return state.dnd;
    if (action === "toggleNightLight") return state.night;
    return node.props.on === true;
  }

  private nodeStyleString(node: ScNode, parent: ScNode): string {
    const style = node.style;
    const parts: string[] = ["box-sizing:border-box", "min-width:0", "min-height:0"];
    if (style.background !== undefined) parts.push(`background:${style.background}`);
    if (style.color !== undefined) parts.push(`color:${style.color}`);
    if (style.borderWidth !== undefined && style.borderWidth > 0) {
      parts.push(`border:${style.borderWidth}px solid ${style.borderColor ?? "transparent"}`);
    } else if (style.borderColor !== undefined) {
      parts.push("border:0");
    }
    if (style.radius !== undefined) parts.push(`border-radius:${style.radius}px`);
    if (
      style.radiusTopLeft !== undefined ||
      style.radiusTopRight !== undefined ||
      style.radiusBottomRight !== undefined ||
      style.radiusBottomLeft !== undefined
    ) {
      const base = style.radius ?? 0;
      parts.push(
        `border-radius:${style.radiusTopLeft ?? base}px ${style.radiusTopRight ?? base}px ${style.radiusBottomRight ?? base}px ${style.radiusBottomLeft ?? base}px`,
      );
    }
    if (style.borderStyle !== undefined) parts.push(`border-style:${style.borderStyle}`);
    if (style.padding !== undefined) parts.push(`padding:${style.padding}px`);
    if (style.paddingTop !== undefined) parts.push(`padding-top:${style.paddingTop}px`);
    if (style.paddingRight !== undefined) parts.push(`padding-right:${style.paddingRight}px`);
    if (style.paddingBottom !== undefined) parts.push(`padding-bottom:${style.paddingBottom}px`);
    if (style.paddingLeft !== undefined) parts.push(`padding-left:${style.paddingLeft}px`);
    if (style.margin !== undefined) parts.push(`margin:${style.margin}px`);
    if (style.marginTop !== undefined) parts.push(`margin-top:${style.marginTop}px`);
    if (style.marginRight !== undefined) parts.push(`margin-right:${style.marginRight}px`);
    if (style.marginBottom !== undefined) parts.push(`margin-bottom:${style.marginBottom}px`);
    if (style.marginLeft !== undefined) parts.push(`margin-left:${style.marginLeft}px`);
    if (style.backgroundImage !== undefined) parts.push(`background-image:${style.backgroundImage}`);
    if (style.backgroundSize !== undefined) parts.push(`background-size:${style.backgroundSize}`);
    if (style.backgroundPosition !== undefined) parts.push(`background-position:${style.backgroundPosition}`);
    if (style.backgroundRepeat !== undefined) parts.push(`background-repeat:${style.backgroundRepeat}`);
    if (style.backgroundBlendMode !== undefined) parts.push(`background-blend-mode:${style.backgroundBlendMode}`);
    if (style.width !== undefined) parts.push(`width:${style.width}px`);
    if (style.height !== undefined) parts.push(`height:${style.height}px`);
    if (style.minWidth !== undefined) parts.push(`min-width:${style.minWidth}px`);
    if (style.minHeight !== undefined) parts.push(`min-height:${style.minHeight}px`);
    if (style.maxWidth !== undefined) parts.push(`max-width:${style.maxWidth}px`);
    if (style.maxHeight !== undefined) parts.push(`max-height:${style.maxHeight}px`);
    if (style.aspectRatio !== undefined) parts.push(`aspect-ratio:${style.aspectRatio}`);
    if (style.fontSize !== undefined) parts.push(`font-size:${style.fontSize}px`);
    if (style.fontFamily !== undefined) parts.push(`font-family:${style.fontFamily}`);
    if (style.fontWeight !== undefined) parts.push(`font-weight:${style.fontWeight}`);
    if (style.lineHeight !== undefined) parts.push(`line-height:${style.lineHeight}`);
    if (style.letterSpacing !== undefined) parts.push(`letter-spacing:${style.letterSpacing}px`);
    if (style.textAlign !== undefined) parts.push(`text-align:${style.textAlign}`);
    if (style.textTransform !== undefined) parts.push(`text-transform:${style.textTransform}`);
    if (style.overflow !== undefined) parts.push(`overflow:${style.overflow}`);
    if (style.overflowX !== undefined) parts.push(`overflow-x:${style.overflowX}`);
    if (style.overflowY !== undefined) parts.push(`overflow-y:${style.overflowY}`);
    if (style.opacity !== undefined) parts.push(`opacity:${style.opacity}`);
    if (style.blur !== undefined && style.blur > 0) {
      parts.push(`backdrop-filter:blur(${style.blur}px)`);
      parts.push(`-webkit-backdrop-filter:blur(${style.blur}px)`);
    }
    if (style.shadow !== undefined) parts.push(`box-shadow:${style.shadow}`);
    if (style.textShadow !== undefined) parts.push(`text-shadow:${style.textShadow}`);
    if (style.filter !== undefined) parts.push(`filter:${style.filter}`);
    if (style.mixBlendMode !== undefined) parts.push(`mix-blend-mode:${style.mixBlendMode}`);
    if (style.transition !== undefined) parts.push(`transition:${style.transition}`);

    parts.push("display:flex");
    if (node.type === "panel" || node.type === "dock") {
      const position = String(node.props.position ?? (node.type === "panel" ? "top" : "bottom"));
      const vertical = position === "left" || position === "right";
      parts.push(vertical ? "flex-direction:column" : "flex-direction:row");
      parts.push("align-items:center");
      parts.push(`justify-content:${alignValue(String(node.props.align ?? (node.type === "dock" ? "center" : "start")))}`);
      parts.push("white-space:nowrap");
    } else if (node.type === "row") {
      parts.push("flex-direction:row");
      parts.push("align-items:center");
      parts.push(`justify-content:${alignValue(String(node.props.align ?? "start"))}`);
    } else if (node.type === "column") {
      parts.push("flex-direction:column");
      parts.push("align-items:stretch");
      parts.push(`justify-content:${alignValue(String(node.props.align ?? "start"))}`);
    } else if (node.type === "grid") {
      const columns = clampNumber(Number(node.props.columns ?? 3), 1, 12);
      parts.push("display:grid");
      parts.push(`grid-template-columns:repeat(${columns},minmax(0,1fr))`);
      parts.push("align-items:center");
      parts.push("justify-items:stretch");
    } else if (node.type === "free") {
      parts.push("display:block");
      parts.push("position:relative");
    } else if (node.type === "button") {
      parts.push("flex-direction:row");
      parts.push("align-items:center");
      parts.push("justify-content:center");
      parts.push("white-space:nowrap");
      parts.push("flex:0 0 auto");
      parts.push("cursor:pointer");
      parts.push("user-select:none");
    } else if (node.type === "label") {
      parts.push("align-items:center");
      parts.push("justify-content:center");
      parts.push("gap:5px");
      if (parent.type === "popover") {
        parts.push("white-space:normal");
        parts.push("overflow-wrap:anywhere");
      } else {
        parts.push("white-space:nowrap");
      }
      parts.push("flex:0 0 auto");
      parts.push("user-select:none");
    } else if (node.type === "slider") {
      parts.push("flex-direction:column");
      parts.push("justify-content:center");
      parts.push("flex:0 0 auto");
      parts.push("cursor:pointer");
    } else if (node.type === "popover") {
      parts.push("flex-direction:column");
      parts.push("align-items:stretch");
      parts.push("white-space:normal");
    } else if (node.type === "spacer") {
      parts.push("flex:1 1 auto");
    } else if (node.type === "separator") {
      parts.push("flex:0 0 auto");
    }

    if (node.type === "slider") {
      parts.push("user-select:none");
    }

    // Advanced CSS overrides come after the type defaults, so changing the
    // display/flex/grid/text model in the CSS tab wins over the node preset.
    if (style.gap !== undefined) parts.push(`gap:${style.gap}px`);
    if (style.rowGap !== undefined) parts.push(`row-gap:${style.rowGap}px`);
    if (style.columnGap !== undefined) parts.push(`column-gap:${style.columnGap}px`);
    if (style.whiteSpace !== undefined) parts.push(`white-space:${style.whiteSpace}`);
    if (style.textOverflow !== undefined) parts.push(`text-overflow:${style.textOverflow}`);
    if (style.overflowWrap !== undefined) parts.push(`overflow-wrap:${style.overflowWrap}`);
    if (style.cursor !== undefined) parts.push(`cursor:${style.cursor}`);
    if (style.display !== undefined) parts.push(`display:${style.display}`);
    if (style.flexDirection !== undefined) parts.push(`flex-direction:${style.flexDirection}`);
    if (style.flexWrap !== undefined) parts.push(`flex-wrap:${style.flexWrap}`);
    if (style.justifyContent !== undefined) parts.push(`justify-content:${style.justifyContent}`);
    if (style.alignItems !== undefined) parts.push(`align-items:${style.alignItems}`);
    if (style.alignContent !== undefined) parts.push(`align-content:${style.alignContent}`);
    if (style.justifyItems !== undefined) parts.push(`justify-items:${style.justifyItems}`);
    if (style.alignSelf !== undefined) parts.push(`align-self:${style.alignSelf}`);
    if (style.flexGrow !== undefined) parts.push(`flex-grow:${style.flexGrow}`);
    if (style.flexShrink !== undefined) parts.push(`flex-shrink:${style.flexShrink}`);
    if (style.flexBasis !== undefined) parts.push(`flex-basis:${style.flexBasis}`);
    if (style.order !== undefined) parts.push(`order:${style.order}`);
    if (style.gridTemplateColumns !== undefined) parts.push(`grid-template-columns:${style.gridTemplateColumns}`);
    if (style.gridTemplateRows !== undefined) parts.push(`grid-template-rows:${style.gridTemplateRows}`);
    if (style.gridAutoFlow !== undefined) parts.push(`grid-auto-flow:${style.gridAutoFlow}`);
    if (style.zIndex !== undefined) parts.push(`z-index:${style.zIndex}`);

    if (parent.type === "desktop") {
      if (node.x !== undefined || node.y !== undefined) {
        parts.push("position:absolute");
        parts.push(`left:${node.x ?? 40}px`);
        parts.push(`top:${node.y ?? 60}px`);
      } else if (node.type === "panel") {
        const position = String(node.props.position ?? "top");
        parts.push("position:absolute");
        if (position === "top" || position === "bottom") {
          if (style.width !== undefined) {
            parts.push("left:0");
            parts.push("right:0");
            parts.push("margin-left:auto");
            parts.push("margin-right:auto");
          } else {
            parts.push("left:10px");
            parts.push("right:10px");
          }
          parts.push(position === "top" ? "top:10px" : "bottom:10px");
        } else {
          parts.push(position === "left" ? "left:10px" : "right:10px");
          if (style.height !== undefined) {
            parts.push("top:0");
            parts.push("bottom:0");
            parts.push("margin-top:auto");
            parts.push("margin-bottom:auto");
          } else {
            parts.push("top:10px");
            parts.push("bottom:10px");
          }
        }
      } else if (node.type === "dock") {
        const position = String(node.props.position ?? "bottom");
        parts.push("position:absolute");
        if (position === "left" || position === "right") {
          parts.push(position === "left" ? "left:14px" : "right:14px");
          if (style.height !== undefined) {
            parts.push("top:50%");
            parts.push("transform:translateY(-50%)");
          } else {
            parts.push("top:14px");
            parts.push("bottom:14px");
          }
        } else {
          parts.push("left:50%");
          parts.push("transform:translateX(-50%)");
          parts.push("bottom:14px");
        }
      } else {
        parts.push("position:absolute");
        parts.push(`left:${node.x ?? 40}px`);
        parts.push(`top:${node.y ?? 60}px`);
      }
    } else if (parent.type === "free") {
      parts.push("position:absolute");
      parts.push(`left:${node.x ?? 0}px`);
      parts.push(`top:${node.y ?? 0}px`);
    }

    if (style.position !== undefined) parts.push(`position:${style.position}`);
    if (style.top !== undefined) parts.push(`top:${style.top}px`);
    if (style.right !== undefined) parts.push(`right:${style.right}px`);
    if (style.bottom !== undefined) parts.push(`bottom:${style.bottom}px`);
    if (style.left !== undefined) parts.push(`left:${style.left}px`);
    if (style.transform !== undefined) parts.push(`transform:${style.transform}`);
    if (style.extra !== undefined && style.extra.trim() !== "") parts.push(style.extra);

    return parts.join(";");
  }

  private buildSelection(): HTMLElement {
    const frame = h("div", { class: "sc-selection" });
    frame.append(
      h("span", {
        class: "sc-selection-label",
        dataset: { dragGrip: "true" },
        attrs: { title: this.t("Потяните, чтобы переместить", "Drag to move") },
      }),
      h(
        "button",
        {
          class: "sc-selection-run",
          dataset: { runAction: "true" },
          attrs: {
            type: "button",
            title: this.t("Проверить действие", "Test action"),
            "aria-label": this.t("Проверить действие", "Test action"),
          },
        },
        icon("play", 12),
      ),
      h(
        "span",
        {
          class: "sc-selection-grip",
          dataset: { dragGrip: "true" },
          attrs: { title: this.t("Перетащить элемент", "Move element"), "aria-hidden": "true" },
        },
        icon("swap", 12),
      ),
    );
    for (const handle of HANDLES) {
      frame.append(
        h("span", {
          class: `sc-handle sc-handle-${handle}`,
          dataset: { handle },
          attrs: { "aria-hidden": "true" },
        }),
      );
    }
    return frame;
  }

  private nodeElement(id: string): HTMLElement | null {
    const scene = this.sceneEl;
    if (scene === null) return null;
    const list = scene.querySelectorAll<HTMLElement>("[data-sc-id]");
    for (const element of list) {
      if (element.dataset.scId === id) return element;
    }
    return null;
  }

  private rectInScene(element: HTMLElement): DesignRect {
    const scene = this.sceneEl;
    if (scene === null) return { left: 0, top: 0, width: 0, height: 0 };
    const rect = element.getBoundingClientRect();
    const base = scene.getBoundingClientRect();
    return {
      left: (rect.left - base.left) / this.zoom,
      top: (rect.top - base.top) / this.zoom,
      width: rect.width / this.zoom,
      height: rect.height / this.zoom,
    };
  }

  private renderSelection(): void {
    const frame = this.selectionEl;
    const canvas = this.canvasEl;
    if (frame === null || canvas === null) return;
    const id = this.selectedId;
    if (id === null || id === this.doc.root.id) {
      frame.classList.remove("is-visible");
      return;
    }
    const element = this.nodeElement(id);
    if (element === null) {
      frame.classList.remove("is-visible");
      return;
    }
    // The selection frame lives in canvas space, not inside the scaled scene.
    // Handles therefore stay 8 screen pixels wide at every zoom level.
    const rect = element.getBoundingClientRect();
    const base = canvas.getBoundingClientRect();
    frame.classList.add("is-visible");
    frame.classList.toggle("is-compact", rect.width < 40 && rect.height < 40);
    const selectionParent = findParent(this.doc.root, id);
    frame.classList.toggle(
      "is-flow",
      selectionParent !== null && selectionParent.type !== "desktop" && selectionParent.type !== "free",
    );
    frame.style.left = `${rect.left - base.left}px`;
    frame.style.top = `${rect.top - base.top}px`;
    frame.style.width = `${Math.max(1, rect.width)}px`;
    frame.style.height = `${Math.max(1, rect.height)}px`;
    const label = frame.querySelector<HTMLElement>(".sc-selection-label");
    const node = findNode(this.doc.root, id);
    if (label !== null) label.textContent = node === null ? "" : nodeLabel(node);
    const run = frame.querySelector<HTMLElement>(".sc-selection-run");
    if (run !== null) {
      const actionable =
        node !== null &&
        (String(node.props.action ?? "none") !== "none" || (node.script ?? "").trim() !== "");
      run.style.display = actionable ? "grid" : "none";
    }
  }

  private syncCanvas(): void {
    const scene = this.sceneEl;
    const canvas = this.canvasEl;
    if (scene === null || canvas === null) return;
    const display = this.doc.display;
    scene.style.width = `${display.width}px`;
    scene.style.height = `${display.height}px`;
    scene.style.transform = `scale(${this.zoom})`;
    scene.style.transformOrigin = "top left";
    canvas.style.width = `${Math.round(display.width * this.zoom)}px`;
    canvas.style.height = `${Math.round(display.height * this.zoom)}px`;
    if (this.zoomLabel !== null) this.zoomLabel.textContent = `${Math.round(this.zoom * 100)}%`;
    if (this.statusZoom !== null) this.statusZoom.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  private fit(): void {
    const scroll = this.scrollEl;
    if (scroll === null) return;
    const rect = scroll.getBoundingClientRect();
    const availableWidth = Math.max(280, rect.width - 84);
    const availableHeight = Math.max(220, rect.height - 74);
    const zoom = Math.min(
      availableWidth / this.doc.display.width,
      availableHeight / this.doc.display.height,
      1.15,
    );
    this.zoom = clampNumber(zoom, 0.14, 1.15);
    this.autoFit = true;
    this.syncCanvas();
    this.renderSelection();
  }

  private setZoom(value: number, fit: boolean): void {
    this.zoom = clampNumber(value, 0.14, 1.8);
    this.autoFit = fit;
    this.syncCanvas();
    this.renderSelection();
  }

  private applyDisplay(): void {
    this.syncDisplaySelect();
    this.syncCanvas();
    this.scheduleSave();
    if (this.autoFit) this.fit();
    this.layoutPopovers();
    this.updateStatus();
  }

  /** Values used by the canvas; live preview reads the real shell bridge. */
  private previewData(): SimState {
    const base = this.sim;
    if (!this.livePreview || this.layout === undefined) return base;
    try {
      const live = this.layout.snapshot();
      return {
        ...base,
        wifi: live.wifi,
        bluetooth: live.bluetooth,
        dnd: live.dnd,
        night: live.nightLight,
        media: live.mediaPlaying,
        charging: live.charging,
        volume: live.volume,
        brightness: live.brightness,
        battery: live.battery ?? base.battery,
        notifications: live.notifications,
        ssid: live.network !== "" ? live.network : base.ssid,
        mediaTitle: live.mediaTitle !== "" ? live.mediaTitle : base.mediaTitle,
        weather:
          live.weather !== undefined && live.weather !== "" ? live.weather : "—",
        theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
      };
    } catch {
      return base;
    }
  }

  private syncSimulation(): void {
    this.renderScene();
    this.renderSummary();
    this.renderInspectorBody();
  }

  private syncDisplaySelect(): void {
    const select = this.displaySelect;
    if (select === null) return;
    const preset = DISPLAY_PRESETS.find(
      (entry) => entry.width === this.doc.display.width && entry.height === this.doc.display.height,
    );
    select.value = preset?.key ?? "custom";
  }

  private syncOutputSelect(): void {
    const select = this.outputSelect;
    if (select === null) return;
    select.replaceChildren();
    select.style.display = this.outputs.length === 0 ? "none" : "";
    for (const output of this.outputs) {
      const marker = output.primary === true ? ` · ${this.t("основной", "primary")}` : "";
      select.append(
        h("option", {
          attrs: { value: output.name },
          text: `${output.name} · ${output.width}×${output.height}${marker}`,
        }),
      );
    }
    select.value = this.validOutput(this.outputKey) ? this.outputKey : this.outputs[0]?.name ?? "";
  }

  private updateBreadcrumb(): void {
    const crumb = this.crumbEl;
    if (crumb === null) return;
    crumb.replaceChildren();
    const path = this.selectedId === null ? [this.doc.root] : nodePath(this.doc.root, this.selectedId);
    if (path.length === 0) path.push(this.doc.root);
    path.forEach((node, index) => {
      if (index > 0) crumb.append(h("span", { class: "sc-crumb-sep", text: "›" }));
      crumb.append(
        h("button", {
          class: `sc-crumb ${index === path.length - 1 ? "is-current" : ""}`,
          text: index === 0 ? this.t("Документ", "Document") : nodeLabel(node),
          attrs: { type: "button" },
          on: {
            click: () => {
              if (node.type === "desktop") this.select(null);
              else this.select(node.id);
            },
          },
        }),
      );
    });
  }

  private updateStatus(): void {
    if (this.statusCount !== null) {
      this.statusCount.textContent = this.t(
        `${nodeCount(this.doc.root)} узлов · ${this.doc.root.children.length} зон`,
        `${nodeCount(this.doc.root)} nodes · ${this.doc.root.children.length} zones`,
      );
    }
    if (this.statusSelection !== null) {
      const node = this.selectedId === null ? null : findNode(this.doc.root, this.selectedId);
      this.statusSelection.textContent =
        node === null
          ? this.t("Документ", "Document")
          : `${nodeLabel(node)} · ${this.typeName(node)}`;
    }
    if (this.statusZoom !== null) this.statusZoom.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  // ---------------------------------------------------------------------
  // Left panel
  // ---------------------------------------------------------------------

  private setLeftTab(tab: LeftTab): void {
    if (this.leftTab === tab) return;
    this.leftTab = tab;
    for (const [id, button] of this.leftTabButtons) {
      button.classList.toggle("active", id === tab);
      button.setAttribute("aria-selected", String(id === tab));
    }
    this.renderLeft();
  }

  private renderLeft(): void {
    const body = this.leftBody;
    if (body === null) return;
    body.replaceChildren();
    if (this.leftTab === "library") {
      const search = h("input", {
        class: "sc-search",
        attrs: {
          type: "search",
          placeholder: this.t("Поиск компонентов…", "Search components…"),
          value: this.search,
        },
      }) as HTMLInputElement;
      search.addEventListener("input", () => {
        this.search = search.value;
        this.renderLibraryList();
      });
      const list = h("div", { class: "sc-library" });
      this.libraryList = list;
      body.append(
        h(
          "div",
          { class: "sc-library-head" },
          h("span", { class: "sc-panel-kicker", text: this.t("Библиотека", "Library") }),
          h("span", { class: "sc-panel-hint", text: this.t("перетащите на холст", "drag onto the canvas") }),
        ),
        search,
        list,
      );
      this.renderLibraryList();
    } else {
      const list = h("div", { class: "sc-layers" });
      list.append(this.layerRow(this.doc.root, 0));
      body.append(
        h(
          "div",
          { class: "sc-library-head" },
          h("span", { class: "sc-panel-kicker", text: this.t("Слои", "Layers") }),
          h("span", { class: "sc-panel-hint", text: this.t("DOM-модель макета", "layout model tree") }),
        ),
        list,
      );
    }
  }

  private visibleLibrary(): readonly ScLibraryGroup[] {
    if (this.target === "shell") return SHELL_LIBRARY;
    const filtered: ScLibraryGroup[] = [];
    for (const group of SHELL_LIBRARY) {
      const items = group.items.filter((item) => item.type !== "panel" && item.type !== "dock");
      if (items.length > 0) filtered.push({ ...group, items });
    }
    return filtered;
  }

  private renderLibraryList(): void {
    const list = this.libraryList;
    if (list === null) return;
    list.replaceChildren();
    const query = this.search.trim().toLowerCase();
    let found = 0;
    for (const group of this.visibleLibrary()) {
      const items = group.items.filter((item) => {
        if (query === "") return true;
        return `${item.nameRu} ${item.nameEn} ${item.descriptionRu} ${item.descriptionEn} ${item.key}`
          .toLowerCase()
          .includes(query);
      });
      if (items.length === 0) continue;
      found += items.length;
      const groupElement = h(
        "div",
        { class: "sc-library-group" },
        h(
          "div",
          { class: "sc-library-group-head" },
          h("span", { text: this.t(group.nameRu, group.nameEn) }),
          h("span", { class: "sc-library-count", text: String(items.length) }),
        ),
      );
      const grid = h("div", { class: "sc-library-grid" });
      for (const item of items) {
        grid.append(this.libraryCard(item));
      }
      groupElement.append(grid);
      list.append(groupElement);
    }
    if (found === 0) {
      list.append(
        h("div", { class: "sc-empty-state" }, icon("search", 18), h("span", { text: this.t("Ничего не найдено", "Nothing found") })),
      );
    }
  }

  private libraryCard(item: ScLibraryItem): HTMLElement {
    const card = h("button", {
      class: "sc-library-card",
      attrs: {
        type: "button",
        draggable: "true",
        title: this.t(item.descriptionRu, item.descriptionEn),
      },
    }) as HTMLButtonElement;
    card.dataset.libraryKey = item.key;
    card.append(
      h("span", { class: "sc-library-icon" }, icon(item.icon, 17)),
      h(
        "span",
        { class: "sc-library-copy" },
        h("b", { text: this.t(item.nameRu, item.nameEn) }),
        h("small", { text: this.t(item.descriptionRu, item.descriptionEn) }),
      ),
      h("span", { class: "sc-library-add" }, icon("plus", 12)),
    );
    card.addEventListener("dragstart", (event) => {
      if (!(event instanceof DragEvent)) return;
      this.libraryDragKey = item.key;
      event.dataTransfer?.setData("text/x-domicile-shell", item.key);
      if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = "copy";
      card.classList.add("is-dragging");
    });
    card.addEventListener("dragend", () => {
      card.classList.remove("is-dragging");
      this.libraryDragKey = null;
      this.root?.classList.remove("sc-library-dragging");
      this.clearDropTarget();
    });
    card.addEventListener("click", () => {
      this.addLibraryItem(item.key);
    });
    return card;
  }

  private layerRow(node: ScNode, depth: number): HTMLElement {
    const row = h("div", {
      class: `sc-layer${node.id === this.selectedId ? " is-selected" : ""}${node.hidden ? " is-hidden" : ""}${node.locked ? " is-locked" : ""}`,
      attrs: { role: "treeitem", title: `${nodeLabel(node)} · ${this.typeName(node)}` },
      style: { paddingLeft: `${4 + depth * 10}px` },
      on: {
        click: () => {
          if (node.type === "desktop") this.select(null);
          else this.select(node.id);
        },
      },
    });
    const hasChildren = node.children.length > 0;
    const collapsed = this.collapsedLayers.has(node.id);
    if (hasChildren) {
      const chevron = h("button", {
        class: `sc-layer-chevron${collapsed ? "" : " is-open"}`,
        attrs: { type: "button", title: this.t("Свернуть / развернуть", "Collapse / expand") },
      });
      chevron.append(icon(collapsed ? "chevronRight" : "chevronDown", 12));
      chevron.addEventListener("click", (event) => {
        event.stopPropagation();
        if (collapsed) this.collapsedLayers.delete(node.id);
        else this.collapsedLayers.add(node.id);
        this.renderLayers();
      });
      row.append(chevron);
    } else {
      row.append(h("span", { class: "sc-layer-chevron-space" }));
    }
    row.append(
      h("span", { class: "sc-layer-icon" }, icon(nodeIconName(node), 13)),
      h("span", { class: "sc-layer-name", text: node.type === "desktop" ? this.t("Рабочий стол", "Desktop") : nodeLabel(node) }),
      h("span", { class: "sc-layer-type", text: this.typeName(node) }),
    );
    const actions = h("span", { class: "sc-layer-actions" });
    const eye = h("button", {
      class: `sc-layer-action${node.hidden ? " is-active" : ""}`,
      attrs: {
        type: "button",
        title: node.hidden ? this.t("Показать", "Show") : this.t("Скрыть", "Hide"),
      },
    });
    eye.append(icon(node.hidden ? "eyeOff" : "eye", 12));
    eye.addEventListener("click", (event) => {
      event.stopPropagation();
      this.mutate(() => {
        node.hidden = !node.hidden;
      });
    });
    actions.append(eye);
    if (node.type !== "desktop") {
      const lock = h("button", {
        class: `sc-layer-action${node.locked ? " is-active" : ""}`,
        attrs: {
          type: "button",
          title: node.locked ? this.t("Разблокировать", "Unlock") : this.t("Заблокировать", "Lock"),
        },
      });
      lock.append(icon("lock", 12));
      lock.addEventListener("click", (event) => {
        event.stopPropagation();
        this.mutate(() => {
          node.locked = !node.locked;
        });
      });
      actions.append(lock);
    }
    row.append(actions);
    const wrap = h("div", { class: "sc-layer-wrap" }, row);
    if (hasChildren && !collapsed) {
      const children = h("div", { class: "sc-layer-children", attrs: { role: "group" } });
      for (const child of node.children) children.append(this.layerRow(child, depth + 1));
      wrap.append(children);
    }
    return wrap;
  }

  private renderLayers(): void {
    if (this.leftTab !== "layers") return;
    this.renderLeft();
  }

  // ---------------------------------------------------------------------
  // Right panel
  // ---------------------------------------------------------------------

  private setRightTab(tab: RightTab): void {
    if (this.rightTab === tab) return;
    this.rightTab = tab;
    for (const [id, button] of this.rightTabButtons) {
      button.classList.toggle("active", id === tab);
      button.setAttribute("aria-selected", String(id === tab));
    }
    this.renderInspectorBody();
  }

  private selectedNode(): ScNode | null {
    return this.selectedId === null ? null : findNode(this.doc.root, this.selectedId);
  }

  private renderSummary(): void {
    const summary = this.rightSummary;
    if (summary === null) return;
    summary.replaceChildren();
    const node = this.selectedNode();
    if (node === null || node.type === "desktop") {
      summary.append(
        h("span", { class: "sc-summary-icon" }, icon("layers", 18)),
        h(
          "div",
          { class: "sc-summary-copy" },
          h("b", { text: this.t("Документ", "Document") }),
          h("small", {
            text: `${this.doc.display.width}×${this.doc.display.height} · ${nodeCount(this.doc.root)} ${this.t("узлов", "nodes")}`,
          }),
        ),
      );
      return;
    }
    summary.append(
      h("span", { class: `sc-summary-icon type-${node.type}` }, icon(nodeIconName(node), 18)),
      h(
        "div",
        { class: "sc-summary-copy" },
        h("b", { text: nodeLabel(node) }),
        h("small", { text: this.typeName(node) }),
      ),
    );
    const actions = h("span", { class: "sc-summary-actions" });
    const duplicate = this.iconButton("doc", this.t("Дублировать (Ctrl+D)", "Duplicate (Ctrl+D)"), () => this.duplicateSelected());
    const hide = this.iconButton(node.hidden ? "eyeOff" : "eye", this.t("Скрыть / показать", "Hide / show"), () => {
      this.mutate(() => {
        node.hidden = !node.hidden;
      });
    });
    const lock = this.iconButton("lock", this.t("Заблокировать", "Lock"), () => {
      this.mutate(() => {
        node.locked = !node.locked;
      });
    });
    lock.classList.toggle("is-active", node.locked === true);
    const remove = this.iconButton("trash", this.t("Удалить (Delete)", "Delete (Delete)"), () => this.deleteSelected());
    remove.classList.add("is-danger");
    const actionable =
      String(node.props.action ?? "none") !== "none" || (node.script ?? "").trim() !== "";
    if (actionable) {
      const run = this.iconButton(
        "play",
        this.t("Проверить действие", "Test action"),
        () => this.testSelectedAction(),
      );
      run.classList.add("is-run");
      actions.append(run);
    }
    actions.append(duplicate, hide, lock, remove);
    summary.append(actions);
  }

  private renderInspectorBody(): void {
    const body = this.rightBody;
    if (body === null) return;
    body.replaceChildren();
    const node = this.selectedNode();
    if (node === null || node.type === "desktop") {
      if (this.rightTab === "content") body.append(this.documentContent());
      else if (this.rightTab === "style") body.append(this.styleTab(this.doc.root, true));
      else if (this.rightTab === "css") body.append(this.cssTab(this.doc.root));
      else body.append(this.documentBehavior());
      return;
    }
    if (this.rightTab === "content") body.append(this.contentTab(node));
    else if (this.rightTab === "style") body.append(this.styleTab(node, false));
    else if (this.rightTab === "css") body.append(this.cssTab(node));
    else body.append(this.behaviorTab(node));
  }

  private documentContent(): HTMLElement {
    const wrap = h("div", { class: "sc-inspector" });
    const preset = h("select", { class: "sc-select" }) as HTMLSelectElement;
    for (const entry of DISPLAY_PRESETS) preset.append(h("option", { attrs: { value: entry.key }, text: entry.name }));
    preset.append(h("option", { attrs: { value: "custom" }, text: this.t("Свои размеры", "Custom") }));
    preset.value =
      DISPLAY_PRESETS.find((entry) => entry.width === this.doc.display.width && entry.height === this.doc.display.height)?.key ??
      "custom";
    preset.addEventListener("change", () => {
      const entry = DISPLAY_PRESETS.find((value) => value.key === preset.value);
      if (entry === undefined) return;
      this.pushUndo();
      this.doc.display = { width: entry.width, height: entry.height, name: entry.key };
      this.applyDisplay();
      this.renderInspectorBody();
      this.updateStatus();
    });
    wrap.append(
      this.section(
        this.t("Документ", "Document"),
        this.row(this.t("Размер холста", "Canvas"), preset),
        this.row(
          this.t("Ширина", "Width"),
          this.numberInput(this.doc.display.width, (value) => {
            if (value === undefined) return;
            this.ensureUndo();
            this.doc.display.width = clampNumber(Math.round(value), 320, 4096);
            this.applyDisplay();
            this.syncDisplaySelect();
          }, { min: 320, max: 4096, step: 1 }),
        ),
        this.row(
          this.t("Высота", "Height"),
          this.numberInput(this.doc.display.height, (value) => {
            if (value === undefined) return;
            this.ensureUndo();
            this.doc.display.height = clampNumber(Math.round(value), 240, 2160);
            this.applyDisplay();
            this.syncDisplaySelect();
          }, { min: 240, max: 2160, step: 1 }),
        ),
        h("p", {
          class: "sc-note",
          text: this.t(
            "Макет хранится отдельно от настроек оболочки. Его можно экспортировать и загрузить обратно.",
            "The layout is stored separately from shell settings. Export it or load it back at any time.",
          ),
        }),
      ),
      ...(this.target === "lock" ? [this.lockSettingsSection()] : []),
      ...(this.target === "shell" ? [this.liveShellSection()] : []),
      this.section(
        this.t("Добавить зону", "Add a zone"),
        h(
          "div",
          { class: "sc-button-grid" },
          ...(this.target === "shell"
            ? [
                this.actionButton(this.t("Панель сверху", "Top panel"), "panelLeft", () => this.addLibraryItem("panel-top")),
                this.actionButton(this.t("Панель снизу", "Bottom panel"), "panelLeft", () => this.addLibraryItem("panel-bottom")),
                this.actionButton(this.t("Док снизу", "Bottom dock"), "apps", () => this.addLibraryItem("dock-bottom")),
                this.actionButton(this.t("Док слева", "Left dock"), "columns", () => this.addLibraryItem("dock-left")),
              ]
            : []),
          this.actionButton(this.t("Свободная область", "Free area"), "layers", () => this.addLibraryItem("free")),
          this.actionButton(this.t("Ряд", "Row"), "columns", () => this.addLibraryItem("row")),
          this.actionButton(this.t("Колонка", "Column"), "menu", () => this.addLibraryItem("column")),
          this.actionButton(this.t("Сетка", "Grid"), "grid", () => this.addLibraryItem("grid")),
        ),
      ),
      this.section(
        this.t("Шаблон", "Template"),
        h(
          "div",
          { class: "sc-button-grid" },
          this.actionButton(this.t("Загрузить шаблон", "Load template"), "spark", () => {
            this.applyTemplate(this.currentTemplateKey());
          }),
          this.actionButton(this.t("Чистый холст", "Blank canvas"), "trash", () => {
            if (!window.confirm(this.t("Очистить весь макет?", "Clear the whole layout?"))) return;
            this.pushUndo();
            this.doc = { version: 1, display: { ...this.doc.display }, root: createNode("desktop", "Рабочий стол") };
            if (this.target === "lock") {
              this.doc.screen = "lock";
              this.doc.lock = { ...DEFAULT_LOCK_SETTINGS, ...(this.doc.lock ?? {}) };
              this.templateKey = "lock-infinity";
              this.lockTemplateKey = "lock-infinity";
            } else {
              this.templateKey = "blank";
              this.shellTemplateKey = "blank";
            }
            this.writePrefs();
            this.selectedId = null;
            this.openPopovers.clear();
            this.openLaunchers.clear();
            this.collapsedLayers.clear();
            this.renderAll();
            this.saveNow();
          }),
        ),
      ),
      this.section(
        this.t("Горячие клавиши", "Shortcuts"),
        h("p", { class: "sc-kbd", text: "Ctrl+Z / Ctrl+Shift+Z · Ctrl+D · Ctrl+C / Ctrl+V · Ctrl+S · Delete · Esc" }),
      ),
    );
    return wrap;
  }

  private documentBehavior(): HTMLElement {
    return h(
      "div",
      { class: "sc-inspector" },
      this.section(
        this.t("Документ", "Document"),
        h(
          "div",
          { class: "sc-button-grid" },
          this.actionButton(this.t("Экспорт JSON", "Export JSON"), "download", () => this.exportDoc()),
          this.actionButton(this.t("Импорт JSON", "Import JSON"), "upload", () => this.fileInput?.click()),
          this.actionButton(this.t("Сохранить", "Save"), "check", () => this.manualSave()),
        ),
        h("p", {
          class: "sc-note",
          text: this.t(
            "Конструктор не меняет живую оболочку. Это безопасный черновик: сохраните макет и примените его отдельно.",
            "The constructor never mutates the live shell. It is a safe draft: save the layout and apply it separately.",
          ),
        }),
      ),
      this.section(
        this.t("Безопасность", "Safety"),
        h("p", {
          class: "sc-note",
          text: this.t(
            "Действия выбираются из реестра безопасных команд. Скрипты виджетов выполняются только в предпросмотре конструктора и не являются песочницей — не вставляйте недоверенный код.",
            "Actions come from a safe command registry. Widget scripts run only in the constructor preview and are not a sandbox — never paste untrusted code.",
          ),
        }),
        this.row(
          this.t("Узлов", "Nodes"),
          h("code", { class: "sc-readonly", text: String(nodeCount(this.doc.root)) }),
        ),
        this.row(
          this.t("Формат", "Format"),
          h("code", { class: "sc-readonly", text: "shell-layout.v1" }),
        ),
      ),
    );
  }

  private liveShellSection(): HTMLElement {
    const enabled = this.layout?.isEnabled() === true;
    return this.section(
      this.t("Живая оболочка", "Live shell"),
      h("p", {
        class: "sc-note",
        text: enabled
          ? this.t(
              "Макет уже управляет панелью, доком и поповерами. «Обновить» применит текущую версию, «Отменить» вернёт стандартную оболочку.",
              "The layout controls the panel, dock and popovers. Update applies the current version; Revert restores the native shell.",
            )
          : this.t(
              "Примените макет к живой оболочке. Панель и док будут заменены, но их можно вернуть одной кнопкой.",
              "Apply the layout to the live shell. The panel and dock are replaced, but can be restored with one button.",
            ),
      }),
      h(
        "div",
        { class: "sc-button-grid" },
        this.actionButton(
          enabled ? this.t("Обновить в оболочке", "Update live shell") : this.t("Применить к оболочке", "Apply to live shell"),
          "monitor",
          () => this.applyLiveLayout(),
        ),
        enabled
          ? this.actionButton(this.t("Отменить макет", "Revert layout"), "restore", () => this.revertLiveLayout())
          : null,
      ),
    );
  }

  private lockSettingsSection(): HTMLElement {
    const lock: ScLockSettings = { ...DEFAULT_LOCK_SETTINGS, ...(this.doc.lock ?? {}) };
    this.doc.lock = lock;
    const update = (patch: Partial<ScLockSettings>): void => {
      this.ensureUndo();
      this.doc.lock = { ...(this.doc.lock ?? DEFAULT_LOCK_SETTINGS), ...patch };
      this.scheduleSave();
    };
    const select = (
      value: string,
      entries: readonly [string, string][],
      onChange: (next: string) => void,
    ): HTMLSelectElement => {
      const element = h("select", { class: "sc-select" }) as HTMLSelectElement;
      for (const [id, label] of entries) element.append(h("option", { attrs: { value: id }, text: label }));
      element.value = value;
      element.addEventListener("change", () => onChange(element.value));
      return element;
    };
    const background = select(
      lock.lockBackground,
      [
        ["wallpaper", this.t("Обои", "Wallpaper")],
        ["dark", this.t("Тёмный фон", "Dark field")],
        ["accent", this.t("Акцент", "Accent")],
      ],
      (next) => update({ lockBackground: next === "dark" ? "dark" : next === "accent" ? "accent" : "wallpaper" }),
    );
    const layout = select(
      lock.lockLayout,
      [
        ["center", this.t("По центру", "Centered")],
        ["split", this.t("Слева часы, справа виджеты", "Clock left, widgets right")],
      ],
      (next) => update({ lockLayout: next === "split" ? "split" : "center" }),
    );
    const themes = readConstructorThemes("lock");
    const themeSelect = h("select", { class: "sc-select" }) as HTMLSelectElement;
    themeSelect.append(h("option", { attrs: { value: "" }, text: this.t("Выбрать сохранённую тему…", "Open a saved theme…") }));
    for (const theme of themes) {
      themeSelect.append(h("option", { attrs: { value: theme.id }, text: theme.name }));
    }
    themeSelect.addEventListener("change", () => {
      const theme: SavedConstructorTheme | undefined = themes.find((entry) => entry.id === themeSelect.value);
      themeSelect.value = "";
      if (theme === undefined) return;
      this.pushUndo();
      this.doc = cloneNode(theme.doc);
      this.doc.screen = "lock";
      this.doc.lock = { ...DEFAULT_LOCK_SETTINGS, ...(theme.lock ?? {}) };
      this.templateKey = `lock-${theme.design ?? "infinity"}`;
      this.lockTemplateKey = this.templateKey;
      this.fillTemplateSelect();
      this.selectedId = null;
      this.openPopovers.clear();
      this.openLaunchers.clear();
      this.collapsedLayers.clear();
      this.renderAll();
      this.saveNow();
      this.toast(this.t(`Тема «${theme.name}» открыта`, `Theme “${theme.name}” opened`));
    });

    return this.section(
      this.t("Экран блокировки", "Lock screen"),
      h("p", {
        class: "sc-note",
        text: this.t(
          "Эти значения попадут в сохранённую тему и применятся к настоящему экрану блокировки. Пароль и данные пользователя не затрагиваются.",
          "These values are saved with the theme and applied to the real lock screen. Passwords and user data are never touched.",
        ),
      }),
      this.row(this.t("Фон", "Background"), background),
      this.row(this.t("Компоновка", "Layout"), layout),
      this.percentRow(this.t("Размытие фона", "Background blur"), lock.lockBlur, (value) => update({ lockBlur: value }), 0, 60),
      this.percentRow(this.t("Затемнение", "Dim"), lock.lockDim, (value) => update({ lockDim: value }), 0, 80),
      this.checkRow(this.t("Часы", "Clock"), lock.lockShowClock, (value) => update({ lockShowClock: value })),
      this.checkRow(this.t("Секунды", "Seconds"), lock.lockClockSeconds, (value) => update({ lockClockSeconds: value })),
      this.checkRow(this.t("Дата", "Date"), lock.lockShowDate, (value) => update({ lockShowDate: value })),
      this.checkRow(this.t("Аватар", "Avatar"), lock.lockShowAvatar, (value) => update({ lockShowAvatar: value })),
      this.checkRow(this.t("Имя пользователя", "User name"), lock.lockShowUser, (value) => update({ lockShowUser: value })),
      this.checkRow(this.t("Виджеты", "Widgets"), lock.lockShowWidgets, (value) => update({ lockShowWidgets: value })),
      this.checkRow(this.t("Действия сеанса", "Session actions"), lock.lockShowActions, (value) => update({ lockShowActions: value })),
      this.checkRow(this.t("Уведомления", "Notifications"), lock.lockShowNotifications, (value) => update({ lockShowNotifications: value })),
      this.row(this.t("Мои темы", "My themes"), themeSelect),
      h(
        "div",
        { class: "sc-button-grid" },
        this.actionButton(this.t("Сохранить тему…", "Save theme…"), "star", () => this.saveCurrentTheme()),
        this.actionButton(this.t("Сохранить макет", "Save draft"), "check", () => this.manualSave()),
      ),
    );
  }

  private contentTab(node: ScNode): HTMLElement {
    const wrap = h("div", { class: "sc-inspector" });
    const main = this.section(
      this.t("Основное", "Main"),
      this.row(
        this.t("Имя", "Name"),
        this.textInput(node.name, (value) => {
          this.ensureUndo();
          node.name = value.slice(0, 120);
          this.afterFieldChange();
          this.renderSummary();
        }),
      ),
      this.row(this.t("Тип", "Type"), h("code", { class: "sc-readonly", text: this.typeName(node) })),
    );
    wrap.append(main);

    if (node.type === "button" || node.type === "label" || node.type === "slider") {
      const content = this.section(this.t("Содержимое", "Content"));
      if (node.type === "label") {
        content.append(
          this.row(
            this.t("Текст", "Text"),
            this.textInput(node.text ?? "", (value) => {
              this.ensureUndo();
              node.text = value;
              this.afterFieldChange();
            }, this.t("Надпись", "Label")),
          ),
          this.row(
            this.t("Привязка данных", "Data binding"),
            this.selectInput(
              String(node.props.bind ?? ""),
              BINDINGS.map((entry) => [entry.value, this.t(entry.nameRu, entry.nameEn)]),
              (value) => {
                this.ensureUndo();
                if (value === "") delete node.props.bind;
                else node.props.bind = value;
                this.afterFieldChange();
              },
            ),
          ),
        );
      }
      if (node.type === "button") {
        const showLabel = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
        showLabel.checked = node.props.showLabel === true;
        showLabel.addEventListener("change", () => {
          this.ensureUndo();
          node.props.showLabel = showLabel.checked;
          this.afterFieldChange();
        });
        content.append(
          this.row(
            this.t("Подпись", "Label"),
            this.textInput(node.text ?? "", (value) => {
              this.ensureUndo();
              node.text = value;
              this.afterFieldChange();
            }, this.t("Текст кнопки", "Button text")),
          ),
          h("label", { class: "sc-check" }, showLabel, h("span", { text: this.t("Показывать подпись", "Show label") })),
          this.row(
            this.t("Иконка", "Icon"),
            this.textInput(node.icon ?? "", (value) => {
              this.ensureUndo();
              node.icon = value.slice(0, 80);
              this.afterFieldChange();
              this.renderSummary();
            }, "wifi, bell, gear…", "sc-icons"),
          ),
        );
      }
      if (node.kind === "battery") {
        content.append(
          this.percentRow(
            this.t("Заряд", "Charge"),
            Number(node.props.percent ?? 76),
            (value) => {
              this.ensureUndo();
              node.props.percent = value;
              this.sim.battery = value;
              this.afterFieldChange();
            },
          ),
        );
      }
      if (node.kind === "notifications") {
        content.append(
          this.percentRow(
            this.t("Счётчик", "Count"),
            Number(node.props.count ?? 0),
            (value) => {
              this.ensureUndo();
              node.props.count = value;
              this.sim.notifications = value;
              this.afterFieldChange();
            },
          ),
        );
      }
      if (node.type === "slider") {
        content.append(
          this.percentRow(
            this.t("Значение", "Value"),
            String(node.props.bind ?? "") === "volume"
              ? this.sim.volume
              : String(node.props.bind ?? "") === "brightness"
                ? this.sim.brightness
                : Number(node.props.value ?? 0),
            (value) => {
              this.ensureUndo();
              node.props.value = value;
              if (String(node.props.bind ?? "") === "brightness") this.sim.brightness = value;
              else this.sim.volume = value;
              this.afterFieldChange();
            },
          ),
        );
      }
      if (node.type === "button" && node.kind === "app") {
        content.append(
          this.row(
            this.t("Приложение", "Application"),
            this.textInput(String(node.props.app ?? ""), (value) => {
              this.ensureUndo();
              node.props.app = value;
              this.afterFieldChange();
            }, "Terminal"),
          ),
        );
      }
      wrap.append(content);
    }

    if (node.type === "grid") {
      wrap.append(
        this.section(
          this.t("Сетка", "Grid"),
          this.percentRow(
            this.t("Колонки", "Columns"),
            Number(node.props.columns ?? 3),
            (value) => {
              this.ensureUndo();
              node.props.columns = clampNumber(Math.round(value), 1, 12);
              this.afterFieldChange();
            },
            1,
            12,
          ),
        ),
      );
    }

    if (node.type === "panel" || node.type === "dock") {
      const options: [string, string][] =
        node.type === "panel"
          ? [["top", this.t("Сверху", "Top")], ["bottom", this.t("Снизу", "Bottom")], ["left", this.t("Слева", "Left")], ["right", this.t("Справа", "Right")]]
          : [["bottom", this.t("Снизу", "Bottom")], ["left", this.t("Слева", "Left")], ["right", this.t("Справа", "Right")]];
      wrap.append(
        this.section(
          this.t("Привязка", "Anchor"),
          this.row(
            this.t("Положение", "Position"),
            this.selectInput(String(node.props.position ?? (node.type === "panel" ? "top" : "bottom")), options, (value) => {
              this.ensureUndo();
              node.props.position = value;
              this.afterFieldChange();
              this.renderInspectorBody();
            }),
          ),
          this.row(
            this.t("Выравнивание", "Alignment"),
            this.selectInput(String(node.props.align ?? "center"), [
              ["start", this.t("Начало", "Start")],
              ["center", this.t("Центр", "Centre")],
              ["end", this.t("Конец", "End")],
              ["between", this.t("По краям", "Space between")],
            ], (value) => {
              this.ensureUndo();
              node.props.align = value;
              this.afterFieldChange();
            }),
          ),
          this.row(
            this.t("Позиция", "Position"),
            h(
              "div",
              { class: "sc-inline-actions" },
              this.miniButton(this.t("Отвязать", "Detach"), () => this.detachNode(node)),
              this.miniButton(this.t("К краю", "Attach"), () => {
                this.ensureUndo();
                delete node.x;
                delete node.y;
                delete node.props.detached;
                this.afterFieldChange();
                this.renderInspectorBody();
              }),
            ),
          ),
        ),
      );
    } else if (node.type === "popover") {
      wrap.append(
        this.section(
          this.t("Привязка поповера", "Popover anchor"),
          this.row(
            this.t("Позиция", "Placement"),
            this.selectInput(String(node.props.placement ?? "bottom"), [
              ["top", this.t("Сверху", "Top")],
              ["bottom", this.t("Снизу", "Bottom")],
              ["left", this.t("Слева", "Left")],
              ["right", this.t("Справа", "Right")],
              ["center", this.t("По центру", "Centre")],
            ], (value) => {
              this.ensureUndo();
              node.props.placement = value;
              this.afterFieldChange();
              this.refreshPopovers();
            }),
          ),
          this.percentRow(
            this.t("Отступ", "Offset"),
            Number(node.props.offset ?? 8),
            (value) => {
              this.ensureUndo();
              node.props.offset = Math.round(value);
              this.afterFieldChange();
              this.refreshPopovers();
            },
            0,
            48,
          ),
        ),
      );
    }

    if (node.type !== "desktop") {
      const parent = findParent(this.doc.root, node.id);
      const free = parent?.type === "free" || parent?.type === "desktop";
      const geometry = this.section(this.t("Геометрия", "Geometry"));
      if (free) {
        geometry.append(
          this.row(
            this.t("X", "X"),
            this.numberInput(node.x ?? 0, (value) => {
              if (value === undefined) return;
              this.ensureUndo();
              this.ensureDetachedForFields(node);
              const width = node.style.width ?? 0;
              node.x = clampNumber(Math.round(value), 0, Math.max(0, this.doc.display.width - width));
              this.afterFieldChange();
            }),
          ),
          this.row(
            this.t("Y", "Y"),
            this.numberInput(node.y ?? 0, (value) => {
              if (value === undefined) return;
              this.ensureUndo();
              this.ensureDetachedForFields(node);
              const height = node.style.height ?? 0;
              node.y = clampNumber(Math.round(value), 0, Math.max(0, this.doc.display.height - height));
              this.afterFieldChange();
            }),
          ),
          h(
            "div",
            { class: "sc-inline-actions" },
            this.miniButton(this.t("Слева", "Left"), () => this.alignSelected("left", undefined)),
            this.miniButton(this.t("Центр", "Centre"), () => this.alignSelected("center", undefined)),
            this.miniButton(this.t("Справа", "Right"), () => this.alignSelected("right", undefined)),
            this.miniButton(this.t("Сверху", "Top"), () => this.alignSelected(undefined, "top")),
            this.miniButton(this.t("Середина", "Middle"), () => this.alignSelected(undefined, "middle")),
            this.miniButton(this.t("Снизу", "Bottom"), () => this.alignSelected(undefined, "bottom")),
          ),
        );
      }
      geometry.append(
        this.pairRows(
          this.t("Ширина", "Width"),
          this.t("Высота", "Height"),
          this.numberInput(node.style.width, (value) => {
            this.ensureUndo();
            if (value === undefined) delete node.style.width;
            else node.style.width = clampNumber(Math.round(value), 1, this.doc.display.width);
            this.afterFieldChange();
          }, { min: 1, placeholder: "auto" }),
          this.numberInput(node.style.height, (value) => {
            this.ensureUndo();
            if (value === undefined) delete node.style.height;
            else node.style.height = clampNumber(Math.round(value), 1, this.doc.display.height);
            this.afterFieldChange();
          }, { min: 1, placeholder: "auto" }),
        ),
        this.rangeRow(this.t("Радиус", "Radius"), node.style.radius ?? 0, 0, 64, 1, (value) => {
          this.ensureUndo();
          if (value === 0) delete node.style.radius;
          else node.style.radius = value;
          this.afterFieldChange();
        }),
        this.rangeRow(this.t("Отступ", "Padding"), node.style.padding ?? 0, 0, 48, 1, (value) => {
          this.ensureUndo();
          if (value === 0) delete node.style.padding;
          else node.style.padding = value;
          this.afterFieldChange();
        }),
        this.rangeRow(this.t("Промежуток", "Gap"), node.style.gap ?? 0, 0, 48, 1, (value) => {
          this.ensureUndo();
          if (value === 0) delete node.style.gap;
          else node.style.gap = value;
          this.afterFieldChange();
        }),
      );
      wrap.append(geometry);
    }

    const parent = findParent(this.doc.root, node.id);
    if (parent !== null) {
      const order = this.section(
        this.t("Порядок", "Order"),
        h(
          "div",
          { class: "sc-inline-actions" },
          this.miniButton(this.t("В начало", "First"), () => this.moveSelectedInParent("start")),
          this.miniButton(this.t("Раньше", "Earlier"), () => this.moveSelectedInParent("prev")),
          this.miniButton(this.t("Позже", "Later"), () => this.moveSelectedInParent("next")),
          this.miniButton(this.t("В конец", "Last"), () => this.moveSelectedInParent("end")),
        ),
        parent.type === "desktop"
          ? null
          : h(
              "div",
              { class: "sc-inline-actions" },
              this.miniButton(this.t("Вынести на холст", "Move to canvas"), () => this.detachSelectedToCanvas()),
            ),
        h("p", {
          class: "sc-note",
          text: this.t(
            "Стрелки на клавиатуре тоже меняют порядок внутри контейнера.",
            "Arrow keys also reorder inside the container.",
          ),
        }),
      );
      wrap.append(order);
    }

    return wrap;
  }

  private styleTab(node: ScNode, root: boolean): HTMLElement {
    const wrap = h("div", { class: "sc-inspector" });
    const style = node.style;
    const set = <K extends keyof ScStyle>(key: K, value: ScStyle[K]): void => {
      this.ensureUndo();
      if (value === undefined || value === "") delete style[key];
      else style[key] = value;
      this.afterFieldChange();
    };
    wrap.append(
      this.section(
        this.t("Палитра", "Palette"),
        this.row(
          this.t("Фон", "Background"),
          this.colourInput(style.background ?? "", (value) => set("background", value), "rgba(9,13,22,0.76)"),
        ),
        this.row(
          this.t("Текст", "Text"),
          this.colourInput(style.color ?? "", (value) => set("color", value), "#eef2ff"),
        ),
        this.row(
          this.t("Граница", "Border"),
          this.colourInput(style.borderColor ?? "", (value) => set("borderColor", value), "rgba(255,255,255,0.12)"),
        ),
        this.rangeRow(this.t("Толщина границы", "Border width"), style.borderWidth ?? 0, 0, 8, 1, (value) => {
          set("borderWidth", value === 0 ? undefined : value);
        }),
        this.row(
          this.t("Тень", "Shadow"),
          this.textInput(style.shadow ?? "", (value) => set("shadow", value), "0 20px 60px rgba(0,0,0,0.45)"),
        ),
      ),
      this.section(
        this.t("Форма", "Shape"),
        this.rangeRow(this.t("Радиус", "Radius"), style.radius ?? 0, 0, 96, 1, (value) => {
          set("radius", value === 0 ? undefined : value);
        }),
        this.rangeRow(this.t("Прозрачность", "Opacity"), Math.round((style.opacity ?? 1) * 100), 0, 100, 1, (value) => {
          set("opacity", value === 100 ? undefined : value / 100);
        }, () => set("opacity", undefined)),
        this.rangeRow(this.t("Размытие", "Blur"), style.blur ?? 0, 0, 80, 1, (value) => {
          set("blur", value === 0 ? undefined : value);
        }, () => set("blur", undefined)),
      ),
      this.section(
        this.t("Типографика", "Typography"),
        this.rangeRow(this.t("Размер", "Size"), style.fontSize ?? 12, 7, 48, 1, (value) => {
          set("fontSize", value);
        }),
        this.rangeRow(this.t("Вес", "Weight"), style.fontWeight ?? 500, 100, 900, 100, (value) => {
          set("fontWeight", value);
        }),
        this.row(
          this.t("Межбуквенное", "Letter spacing"),
          this.numberInput(style.letterSpacing, (value) => set("letterSpacing", value), { step: 0.1, placeholder: "0" }),
        ),
      ),
      this.section(
        this.t("Продвинутое", "Advanced"),
        this.row(
          this.t("CSS-декларации", "CSS declarations"),
          h("textarea", {
            class: "sc-textarea",
            attrs: { rows: "3", spellcheck: "false", placeholder: "mix-blend-mode: screen; filter: ..." },
            text: style.extra ?? "",
            on: {
              focus: () => this.beginFieldUndo(),
              blur: () => this.endFieldUndo(),
              input: (event) => {
                this.ensureUndo();
                const value = (event.target as HTMLTextAreaElement).value;
                if (value.trim() === "") delete style.extra;
                else style.extra = value;
                this.afterFieldChange();
              },
            },
          }),
        ),
        h(
          "div",
          { class: "sc-inline-actions" },
          this.miniButton(this.t("Копировать стиль", "Copy style"), () => {
            this.styleClipboard = cloneNode(node.style);
            this.toast(this.t("Стиль скопирован", "Style copied"));
          }),
          this.miniButton(this.t("Вставить стиль", "Paste style"), () => {
            if (this.styleClipboard === null) {
              this.toast(this.t("Сначала скопируйте стиль", "Copy a style first"));
              return;
            }
            this.pushUndo();
            node.style = cloneNode(this.styleClipboard);
            this.renderScene();
            this.renderSelection();
            this.renderInspectorBody();
            this.scheduleSave();
            this.toast(this.t("Стиль вставлен", "Style pasted"));
          }),
        ),
        root
          ? h("p", {
              class: "sc-note",
              text: this.t(
                "Фон документа задаёт обои холста. Все остальные элементы наследуют цвета отсюда только там, где не задан свой цвет.",
                "The document background paints the canvas wallpaper. Child elements inherit only where they have no colour of their own.",
              ),
            })
          : null,
        root
          ? h("p", {
              class: "sc-note",
              text: this.t(
                "Свойства записываются в модель узла, а не в глобальный CSS. Их можно скопировать на другой экземпляр.",
                "Properties live on the node model, not in global CSS. Copy them to another instance at any time.",
              ),
            })
          : null,
      ),
    );
    return wrap;
  }

  private cssTab(node: ScNode): HTMLElement {
    const wrap = h("div", { class: "sc-inspector" });
    const style = node.style;
    const record = style as Record<string, string | number | undefined>;
    const set = (key: keyof ScStyle, value: string | number | undefined): void => {
      this.ensureUndo();
      if (value === undefined || value === "") delete record[String(key)];
      else record[String(key)] = value;
      this.afterFieldChange();
    };
    const applyPreset = (preset: ScStyle): void => {
      this.pushUndo();
      const visualKeys: (keyof ScStyle)[] = [
        "background",
        "backgroundImage",
        "backgroundSize",
        "backgroundPosition",
        "backgroundRepeat",
        "backgroundBlendMode",
        "color",
        "borderColor",
        "borderWidth",
        "borderStyle",
        "radius",
        "radiusTopLeft",
        "radiusTopRight",
        "radiusBottomRight",
        "radiusBottomLeft",
        "shadow",
        "textShadow",
        "blur",
        "filter",
        "transform",
        "opacity",
        "mixBlendMode",
      ];
      for (const key of visualKeys) delete record[String(key)];
      Object.assign(record, cloneNode(preset));
      this.renderScene();
      this.renderSelection();
      this.renderInspectorBody();
      this.scheduleSave();
      this.toast(this.t("Стиль-пресет применён", "Style preset applied"));
    };
    const glassPreset: ScStyle = {
      background: "rgba(9, 13, 22, 0.72)",
      borderColor: "rgba(255,255,255,0.16)",
      borderWidth: 1,
      blur: 24,
      shadow: "0 18px 50px rgba(0,0,0,0.38)",
    };
    const solidPreset: ScStyle = {
      background: "#141a26",
      color: "#eef2ff",
      borderColor: "rgba(255,255,255,0.1)",
      borderWidth: 1,
      shadow: "0 10px 28px rgba(0,0,0,0.24)",
    };
    const outlinePreset: ScStyle = {
      background: "transparent",
      borderColor: "rgba(122,162,255,0.75)",
      borderWidth: 1,
      shadow: "none",
      blur: 0,
    };
    const neonPreset: ScStyle = {
      background: "rgba(122,162,255,0.12)",
      color: "#eef2ff",
      borderColor: "rgba(122,162,255,0.8)",
      borderWidth: 1,
      shadow: "0 0 26px rgba(122,162,255,0.42)",
    };
    const minimalPreset: ScStyle = {
      background: "transparent",
      borderWidth: 0,
      shadow: "none",
      blur: 0,
    };
    const presets = this.section(
      this.t("Пресеты стиля", "Style presets"),
      h(
        "div",
        { class: "sc-inline-actions" },
        this.miniButton(this.t("Стекло", "Glass"), () => applyPreset(glassPreset)),
        this.miniButton(this.t("Плотный", "Solid"), () => applyPreset(solidPreset)),
        this.miniButton(this.t("Контур", "Outline"), () => applyPreset(outlinePreset)),
        this.miniButton(this.t("Неон", "Neon"), () => applyPreset(neonPreset)),
        this.miniButton(this.t("Минимал", "Minimal"), () => applyPreset(minimalPreset)),
      ),
    );
    wrap.append(presets);
    const search = h("input", {
      class: "sc-search sc-css-search",
      attrs: {
        type: "search",
        placeholder: this.t("Найти CSS-свойство…", "Find a CSS property…"),
        "aria-label": this.t("Поиск CSS-свойств", "Search CSS properties"),
      },
    }) as HTMLInputElement;
    const groups = h("div", { class: "sc-css-groups" });
    const noResults = h("div", {
      class: "sc-empty-state",
      text: this.t("CSS-свойства не найдены", "No CSS properties found"),
    });
    noResults.style.display = "none";
    search.addEventListener("input", () => {
      const query = search.value.trim().toLowerCase();
      let anyVisible = false;
      for (const details of groups.querySelectorAll<HTMLDetailsElement>(".sc-details")) {
        let visible = 0;
        for (const row of details.querySelectorAll<HTMLElement>(".sc-row, .sc-row-range")) {
          const matches = query === "" || (row.dataset.field ?? "").includes(query);
          row.style.display = matches ? "" : "none";
          if (matches) visible += 1;
        }
        details.style.display = visible === 0 ? "none" : "";
        if (visible > 0) anyVisible = true;
        if (query !== "" && visible > 0) details.open = true;
      }
      noResults.style.display = anyVisible ? "none" : "grid";
    });
    for (const group of STYLE_GROUPS) {
      const fields = STYLE_FIELDS.filter((field) => field.group === group.id);
      if (fields.length === 0) continue;
      const details = h("details", { class: "sc-section sc-details" }) as HTMLDetailsElement;
      details.open = group.open;
      details.append(
        h(
          "summary",
          { class: "sc-details-title" },
          h("span", { text: this.t(group.labelRu, group.labelEn) }),
          h("span", { class: "sc-details-count", text: String(fields.length) }),
        ),
      );
      const body = h("div", { class: "sc-details-body" });
      for (const field of fields) {
        const row = this.styleFieldRow(style, field, set);
        const optionLabels = (field.options ?? [])
          .map(([, ru, en]) => `${ru} ${en}`)
          .join(" ");
        row.dataset.field = `${field.labelRu} ${field.labelEn} ${String(field.key)} ${group.labelRu} ${group.labelEn} ${optionLabels}`.toLowerCase();
        body.append(row);
      }
      details.append(body);
      groups.append(details);
    }
    wrap.append(search, groups, noResults);
    const extra = h("textarea", {
      class: "sc-textarea",
      attrs: { rows: "5", spellcheck: "false", placeholder: "mix-blend-mode: screen;\nmask-image: linear-gradient(...);" },
    }) as HTMLTextAreaElement;
    extra.value = style.extra ?? "";
    extra.addEventListener("focus", () => this.beginFieldUndo());
    extra.addEventListener("blur", () => this.endFieldUndo());
    extra.addEventListener("input", () => {
      this.ensureUndo();
      if (extra.value.trim() === "") delete style.extra;
      else style.extra = extra.value;
      this.afterFieldChange();
    });
    wrap.append(
      this.section(
        this.t("Свой CSS", "Custom CSS"),
        extra,
        h("p", {
          class: "sc-note",
          text: this.t(
            "Любые CSS-декларации применяются к этому узлу после типовых стилей и имеют наивысший приоритет.",
            "Any CSS declarations apply to this node after its preset styles and win over them.",
          ),
        }),
        h(
          "div",
          { class: "sc-inline-actions" },
          this.miniButton(this.t("Скопировать стиль", "Copy style"), () => {
            this.styleClipboard = cloneNode(node.style);
            this.toast(this.t("Стиль скопирован", "Style copied"));
          }),
          this.miniButton(this.t("Вставить стиль", "Paste style"), () => {
            if (this.styleClipboard === null) {
              this.toast(this.t("Сначала скопируйте стиль", "Copy a style first"));
              return;
            }
            this.pushUndo();
            node.style = cloneNode(this.styleClipboard);
            this.renderScene();
            this.renderSelection();
            this.renderInspectorBody();
            this.scheduleSave();
            this.toast(this.t("Стиль вставлен", "Style pasted"));
          }),
          this.miniButton(this.t("Сбросить CSS", "Reset CSS"), () => {
            this.pushUndo();
            node.style = {};
            this.renderScene();
            this.renderSelection();
            this.renderInspectorBody();
            this.scheduleSave();
            this.toast(this.t("Стили узла сброшены", "Node styles reset"));
          }),
        ),
      ),
    );
    return wrap;
  }

  private styleFieldRow(
    style: ScStyle,
    field: StyleField,
    set: (key: keyof ScStyle, value: string | number | undefined) => void,
  ): HTMLElement {
    const raw = style[field.key];
    const label = this.t(field.labelRu, field.labelEn);
    if (field.kind === "range") {
      const factor = field.factor ?? 1;
      const value = typeof raw === "number" ? raw * factor : field.defaultValue ?? field.min ?? 0;
      return this.rangeRow(
        label,
        value,
        field.min ?? 0,
        field.max ?? 100,
        field.step ?? 1,
        (next) => set(field.key, next / factor),
        () => set(field.key, undefined),
      );
    }
    if (field.kind === "select") {
      const options = (field.options ?? []).map(
        ([value, ru, en]): [string, string] => [value, this.t(ru, en)],
      );
      return this.row(
        label,
        this.selectInput(
          typeof raw === "string" ? raw : "",
          options,
          (value) => set(field.key, value === "" ? undefined : value),
        ),
      );
    }
    if (field.kind === "color") {
      return this.row(
        label,
        this.colourInput(
          typeof raw === "string" ? raw : "",
          (value) => set(field.key, value === "" ? undefined : value),
          field.placeholder ?? "",
        ),
      );
    }
    if (field.kind === "number") {
      return this.row(
        label,
        this.numberInput(
          typeof raw === "number" ? raw : undefined,
          (value) => set(field.key, value),
          {
            min: field.min,
            max: field.max,
            step: field.step,
            placeholder:
              field.placeholder ??
              (field.defaultValue === undefined ? "" : String(field.defaultValue)),
          },
        ),
      );
    }
    return this.row(
      label,
      this.textInput(
        typeof raw === "string" ? raw : "",
        (value) => set(field.key, value === "" ? undefined : value),
        field.placeholder ?? "",
      ),
    );
  }

  private behaviorTab(node: ScNode): HTMLElement {
    const wrap = h("div", { class: "sc-inspector" });
    const actionSelect = this.selectInput(
      String(node.props.action ?? "none"),
      ACTIONS.map((entry) => [entry.value, this.t(entry.nameRu, entry.nameEn)]),
      (value) => {
        this.ensureUndo();
        node.props.action = value;
        this.afterFieldChange();
      },
    );
    wrap.append(
      this.section(
        this.t("Действие", "Action"),
        this.row(this.t("По нажатию", "On click"), actionSelect),
        this.row(
          this.t("Условие", "Condition"),
          this.selectInput(
            String(node.props.condition ?? ""),
            CONDITIONS.map((entry) => [entry.value, this.t(entry.nameRu, entry.nameEn)]),
            (value) => {
              this.ensureUndo();
              if (value === "") delete node.props.condition;
              else node.props.condition = value;
              this.afterFieldChange();
            },
          ),
        ),
        h(
          "div",
          { class: "sc-inline-actions" },
          this.miniButton(this.t("Проверить", "Test action"), () => this.testSelectedAction()),
          this.miniButton(this.t("Показать поповер", "Show popover"), () => {
            const popover = node.children.find((child) => child.type === "popover");
            if (popover === undefined) {
              this.toast(this.t("У этого элемента нет поповера", "This element has no popover"));
              return;
            }
            this.openPopovers.add(popover.id);
            this.refreshPopovers();
          }),
        ),
      ),
      this.section(
        this.t("Состояние", "State"),
        this.checkRow(this.t("Включено", "Enabled"), this.isOn(node), (value) => {
          this.ensureUndo();
          if (node.kind === "wifi" || node.props.action === "toggleWifi") this.sim.wifi = value;
          else if (node.kind === "bluetooth" || node.props.action === "toggleBluetooth") this.sim.bluetooth = value;
          else if (node.kind === "theme" || node.props.action === "toggleTheme") this.sim.theme = value ? "dark" : "light";
          else if (node.kind === "dnd" || node.props.action === "toggleDnd") this.sim.dnd = value;
          else if (node.kind === "night" || node.props.action === "toggleNightLight") this.sim.night = value;
          else if (node.kind === "media") this.sim.media = value;
          node.props.on = value;
          this.afterFieldChange();
        }),
        h("p", {
          class: "sc-note",
          text: this.t(
            "Состояние переключателей связано с симуляцией. Нажмите «Проверить», чтобы увидеть реакцию оболочки.",
            "Toggle state is linked to the simulation. Press Test to see the shell react.",
          ),
        }),
      ),
    );

    const scriptArea = h("textarea", {
      class: "sc-textarea sc-script-area",
      attrs: {
        rows: "6",
        spellcheck: "false",
        maxlength: "8000",
        placeholder: 'api.notify("Hello from " + node.name);',
      },
    }) as HTMLTextAreaElement;
    scriptArea.value = node.script ?? "";
    scriptArea.addEventListener("focus", () => this.beginFieldUndo());
    scriptArea.addEventListener("blur", () => this.endFieldUndo());
    scriptArea.addEventListener("input", () => {
      this.ensureUndo();
      node.script = scriptArea.value;
      if (node.script.trim() === "") delete node.script;
      this.afterFieldChange();
    });
    const presetSelect = h("select", { class: "sc-select sc-select-wide" }) as HTMLSelectElement;
    presetSelect.append(
      h("option", { attrs: { value: "" }, text: this.t("Вставить готовый скрипт…", "Insert a ready script…") }),
    );
    for (const group of SCRIPT_PRESET_GROUPS) {
      const presets = SCRIPT_PRESETS.filter((preset) => preset.group === group.id);
      if (presets.length === 0) continue;
      const optgroup = h("optgroup", { attrs: { label: this.t(group.nameRu, group.nameEn) } });
      for (const preset of presets) {
        optgroup.append(
          h("option", {
            attrs: { value: preset.id, title: this.t(preset.descriptionRu, preset.descriptionEn) },
            text: this.t(preset.nameRu, preset.nameEn),
          }),
        );
      }
      presetSelect.append(optgroup);
    }
    presetSelect.addEventListener("change", () => {
      const preset: ScriptPreset | undefined = SCRIPT_PRESETS.find((entry) => entry.id === presetSelect.value);
      if (preset === undefined) return;
      this.ensureUndo();
      node.script = preset.code;
      node.props.action = "runScript";
      actionSelect.value = "runScript";
      scriptArea.value = preset.code;
      presetSelect.value = "";
      this.afterFieldChange();
      this.toast(this.t(`Шаблон «${this.t(preset.nameRu, preset.nameEn)}» вставлен`, `Template “${this.t(preset.nameRu, preset.nameEn)}” inserted`));
    });
    wrap.append(
      this.section(
        this.t("JS-скрипт", "JS script"),
        h("p", {
          class: "sc-note sc-script-warning",
          text: this.t(
            "Скрипт выполняется только в интерактивном предпросмотре конструктора и никогда — в живой оболочке. Не вставляйте код из недоверенных источников.",
            "The script runs only in the constructor's interactive preview, never in the live shell. Do not paste code from untrusted sources.",
          ),
        }),
        this.row(this.t("Шаблон", "Template"), presetSelect),
        scriptArea,
        h(
          "div",
          { class: "sc-inline-actions" },
          this.miniButton(this.t("Проверить", "Test"), () => {
            if (node.props.action !== "runScript") {
              this.ensureUndo();
              node.props.action = "runScript";
              actionSelect.value = "runScript";
              this.afterFieldChange();
            }
            this.runNodeScript(node);
          }),
          this.miniButton(this.t("Очистить", "Clear"), () => {
            this.ensureUndo();
            delete node.script;
            scriptArea.value = "";
            if (String(node.props.action ?? "none") === "runScript") {
              node.props.action = "none";
              actionSelect.value = "none";
            }
            this.afterFieldChange();
          }),
        ),
        h("p", {
          class: "sc-note",
          text: this.t(
            "API: api.notify, toggleWifi, toggleBluetooth, toggleTheme, toggleDnd, toggleNightLight, openPopover, closePopover, togglePopover, openApp, openSettings, openLauncher, lock, screenshot, setVar, getVar, after, log, currentNode.",
            "API: api.notify, toggleWifi, toggleBluetooth, toggleTheme, toggleDnd, toggleNightLight, openPopover, closePopover, togglePopover, openApp, openSettings, openLauncher, lock, screenshot, setVar, getVar, after, log, currentNode.",
          ),
        }),
      ),
    );

    if (node.type === "button") {
      const popovers = node.children.filter((child) => child.type === "popover");
      const section = this.section(this.t("Поповеры", "Popovers"));
      if (popovers.length === 0) {
        section.append(h("p", { class: "sc-note", text: this.t("Поповер не прикреплён.", "No popover attached.") }));
      } else {
        const list = h("div", { class: "sc-popover-list" });
        for (const popover of popovers) {
          const row = h(
            "div",
            { class: "sc-popover-row" },
            h("span", { class: "sc-popover-row-icon" }, icon("layers", 14)),
            h("span", { class: "sc-popover-row-name", text: popover.name }),
            this.miniButton(this.t("Открыть", "Open"), () => {
              this.openPopovers.add(popover.id);
              this.refreshPopovers();
            }),
            this.iconButton("trash", this.t("Удалить поповер", "Remove popover"), () => {
              this.mutate(() => {
                removeNode(this.doc.root, popover.id);
              });
            }),
          );
          list.append(row);
        }
        section.append(list);
      }
      const presets: [string, string, () => ScNode][] = [
        ["wifi", this.t("Wi-Fi", "Wi-Fi"), makeWifiPopover],
        ["bluetooth", this.t("Bluetooth", "Bluetooth"), makeBluetoothPopover],
        ["volume", this.t("Звук", "Volume"), makeVolumePopover],
        ["notifications", this.t("Уведомления", "Notifications"), makeNotificationsPopover],
        ["control", this.t("Центр управления", "Control centre"), makeControlPopover],
        ["calendar", this.t("Календарь", "Calendar"), makeCalendarPopover],
        ["media", this.t("Медиа", "Media"), makeMediaPopover],
        ["power", this.t("Питание", "Power"), makePowerPopover],
      ];
      section.append(
        h(
          "div",
          { class: "sc-button-grid sc-button-grid-tight" },
          ...presets.map(([, label, create]) =>
            this.miniButton(`+ ${label}`, () => this.attachPopover(node, create)),
          ),
        ),
      );
      wrap.append(section);
    }

    if (node.type === "popover") {
      const parent = findParent(this.doc.root, node.id);
      wrap.append(
        this.section(
          this.t("Прикреплён к", "Attached to"),
          h("p", {
            class: "sc-note",
            text: parent === null ? this.t("Свободный поповер", "Floating popover") : nodeLabel(parent),
          }),
          h("p", {
            class: "sc-note",
            text: this.t(
              "Поповер позиционируется относительно родителя и ограничивается границами холста.",
              "The popover is positioned against its parent and clamped to the canvas.",
            ),
          }),
        ),
      );
    }

    return wrap;
  }

  private attachPopover(node: ScNode, create: () => ScNode): void {
    this.pushUndo();
    const popover = create();
    const zone = [...nodePath(this.doc.root, node.id)]
      .reverse()
      .find((entry) => entry.type === "panel" || entry.type === "dock");
    const position = String(zone?.props.position ?? "");
    if (position === "top") popover.props.placement = "bottom";
    else if (position === "bottom") popover.props.placement = "top";
    node.children.push(popover);
    this.openPopovers.add(popover.id);
    this.renderScene();
    this.renderSummary();
    this.renderInspectorBody();
    this.renderLayers();
    this.scheduleSave();
    this.toast(this.t(`Поповер «${popover.name}» добавлен`, `Popover “${popover.name}” added`));
  }

  // ---------------------------------------------------------------------
  // Input helpers
  // ---------------------------------------------------------------------

  private section(title: string, ...children: (HTMLElement | null | false)[]): HTMLElement {
    const section = h("section", { class: "sc-section" });
    section.append(h("h3", { class: "sc-section-title", text: title }));
    for (const child of children) {
      if (child === null || child === false) continue;
      section.append(child);
    }
    return section;
  }

  private row(label: string, control: HTMLElement): HTMLElement {
    return h(
      "div",
      { class: "sc-row" },
      h("span", { class: "sc-row-label", attrs: { title: label }, text: label }),
      h("span", { class: "sc-row-control" }, control),
    );
  }

  private pairRows(labelA: string, labelB: string, controlA: HTMLElement, controlB: HTMLElement): HTMLElement {
    return h(
      "div",
      { class: "sc-pair" },
      h("label", { class: "sc-pair-cell" }, h("span", { class: "sc-row-label", text: labelA }), controlA),
      h("label", { class: "sc-pair-cell" }, h("span", { class: "sc-row-label", text: labelB }), controlB),
    );
  }

  private checkRow(label: string, checked: boolean, onChange: (value: boolean) => void): HTMLElement {
    const input = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    input.checked = checked;
    input.addEventListener("change", () => onChange(input.checked));
    return h("label", { class: "sc-check" }, input, h("span", { text: label }));
  }

  private textInput(
    value: string,
    onInput: (value: string) => void,
    placeholder = "",
    datalist = "",
  ): HTMLInputElement {
    const input = h("input", {
      class: "sc-input",
      attrs: {
        type: "text",
        placeholder,
        spellcheck: "false",
        ...(datalist === "" ? {} : { list: datalist }),
      },
    }) as HTMLInputElement;
    input.value = value;
    this.beginFieldOn(input);
    input.addEventListener("input", () => onInput(input.value));
    return input;
  }

  private numberInput(
    value: number | undefined,
    onInput: (value: number | undefined) => void,
    options: { min?: number; max?: number; step?: number; placeholder?: string } = {},
  ): HTMLInputElement {
    const input = h("input", {
      class: "sc-input sc-number",
      attrs: {
        type: "number",
        min: options.min === undefined ? undefined : String(options.min),
        max: options.max === undefined ? undefined : String(options.max),
        step: options.step === undefined ? "1" : String(options.step),
        placeholder: options.placeholder ?? "",
      },
    }) as HTMLInputElement;
    input.value = value === undefined ? "" : String(value);
    this.beginFieldOn(input);
    input.addEventListener("input", () => {
      const raw = input.value.trim();
      if (raw === "") {
        onInput(undefined);
        return;
      }
      const next = Number(raw);
      if (Number.isFinite(next)) onInput(next);
    });
    return input;
  }

  private percentRow(
    label: string,
    value: number,
    onInput: (value: number) => void,
    min = 0,
    max = 100,
  ): HTMLElement {
    return this.rangeRow(label, value, min, max, 1, onInput);
  }

  private rangeRow(
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onInput: (value: number) => void,
    onClear?: () => void,
  ): HTMLElement {
    const range = h("input", {
      class: "sc-range",
      attrs: { type: "range", min: String(min), max: String(max), step: String(step), value: String(value) },
    }) as HTMLInputElement;
    const number = h("input", {
      class: "sc-input sc-number sc-range-number",
      attrs: { type: "number", min: String(min), max: String(max), step: String(step), value: String(value) },
    }) as HTMLInputElement;
    this.beginFieldOn(range);
    this.beginFieldOn(number);
    range.addEventListener("input", () => {
      number.value = range.value;
      onInput(Number(range.value));
    });
    number.addEventListener("input", () => {
      if (number.value.trim() === "") {
        if (onClear !== undefined) onClear();
        return;
      }
      const next = Number(number.value);
      if (!Number.isFinite(next)) return;
      const clamped = clampNumber(next, min, max);
      range.value = String(clamped);
      onInput(clamped);
    });
    return h(
      "div",
      { class: "sc-row sc-row-range" },
      h("span", { class: "sc-row-label", attrs: { title: label }, text: label }),
      h("span", { class: "sc-range-wrap" }, range, number),
    );
  }

  private colourInput(value: string, onInput: (value: string) => void, placeholder: string): HTMLElement {
    const text = h("input", {
      class: "sc-input",
      attrs: { type: "text", placeholder, spellcheck: "false" },
    }) as HTMLInputElement;
    text.value = value;
    const picker = h("input", {
      class: "sc-colour",
      attrs: { type: "color", value: colourFallback(value), title: this.t("Выбрать цвет", "Pick a colour") },
    }) as HTMLInputElement;
    this.beginFieldOn(text);
    this.beginFieldOn(picker);
    text.addEventListener("input", () => {
      picker.value = colourFallback(text.value);
      onInput(text.value);
    });
    picker.addEventListener("input", () => {
      text.value = picker.value;
      onInput(picker.value);
    });
    return h("span", { class: "sc-colour-wrap" }, text, picker);
  }

  private selectInput(
    value: string,
    options: readonly [string, string][],
    onChange: (value: string) => void,
  ): HTMLSelectElement {
    const select = h("select", { class: "sc-select sc-select-wide" }) as HTMLSelectElement;
    for (const [optionValue, label] of options) {
      select.append(h("option", { attrs: { value: optionValue }, text: label }));
    }
    select.value = value;
    this.beginFieldOn(select);
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  private actionButton(label: string, iconName: string, action: () => void): HTMLButtonElement {
    const button = h("button", {
      class: "sc-action-button",
      attrs: { type: "button" },
      on: { click: action },
    }) as HTMLButtonElement;
    button.append(icon(iconName, 14), h("span", { text: label }));
    return button;
  }

  private miniButton(label: string, action: () => void): HTMLButtonElement {
    return h("button", {
      class: "sc-mini-button",
      text: label,
      attrs: { type: "button" },
      on: { click: action },
    }) as HTMLButtonElement;
  }

  private beginFieldOn(element: HTMLElement): void {
    element.addEventListener("focus", () => this.beginFieldUndo());
    element.addEventListener("pointerdown", () => this.beginFieldUndo());
    element.addEventListener("blur", () => this.endFieldUndo());
  }

  private beginFieldUndo(): void {
    this.fieldSnapshot = cloneNode(this.doc);
    this.fieldUndoPending = false;
  }

  private endFieldUndo(): void {
    this.fieldSnapshot = null;
    this.fieldUndoPending = false;
  }

  private ensureUndo(): void {
    if (this.fieldSnapshot !== null) {
      if (this.fieldUndoPending) return;
      this.pushUndo(this.fieldSnapshot);
      this.fieldUndoPending = true;
      return;
    }
    this.pushUndo();
  }

  // ---------------------------------------------------------------------
  // Selection, actions and mutation
  // ---------------------------------------------------------------------

  private select(id: string | null): void {
    const next = id === null ? null : findNode(this.doc.root, id);
    this.selectedId = next === null || next.type === "desktop" ? null : next.id;
    const scene = this.sceneEl;
    if (scene !== null) {
      for (const element of scene.querySelectorAll<HTMLElement>(".sc-node.is-selected")) {
        element.classList.remove("is-selected");
      }
    }
    if (this.selectedId !== null) this.nodeElement(this.selectedId)?.classList.add("is-selected");
    this.refreshPopovers();
    this.renderSelection();
    this.renderLayers();
    this.renderSummary();
    this.renderInspectorBody();
    this.updateBreadcrumb();
    this.updateStatus();
  }

  private mutate(action: () => void): void {
    this.pushUndo();
    action();
    this.renderScene();
    this.renderLayers();
    this.renderSummary();
    this.renderInspectorBody();
    this.updateBreadcrumb();
    this.updateStatus();
    this.scheduleSave();
  }

  private afterFieldChange(): void {
    this.renderScene();
    this.renderLayers();
    this.renderSummary();
    this.updateBreadcrumb();
    this.updateStatus();
    this.scheduleSave();
    this.syncHistory();
  }

  private duplicateSelected(): void {
    const node = this.selectedNode();
    if (node === null) return;
    const parent = findParent(this.doc.root, node.id) ?? this.doc.root;
    const index = parent.children.findIndex((child) => child.id === node.id);
    this.pushUndo();
    const copy = duplicateNode(node);
    if (!insertNode(this.doc.root, parent.id, copy, index + 1)) {
      this.undoStack.pop();
      this.syncHistory();
      this.toast(this.t("Нельзя вставить копию сюда", "Cannot paste the copy here"));
      return;
    }
    this.selectedId = copy.id;
    this.renderAll();
    this.saveNow();
    this.toast(this.t("Элемент продублирован", "Element duplicated"));
  }

  private deleteSelected(): void {
    const node = this.selectedNode();
    if (node === null) return;
    if (node.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    const parent = findParent(this.doc.root, node.id);
    this.pushUndo();
    removeNode(this.doc.root, node.id);
    this.selectedId = parent === null || parent.type === "desktop" ? null : parent.id;
    this.pruneOpenPopovers();
    this.renderAll();
    this.saveNow();
    this.toast(this.t("Элемент удалён", "Element removed"));
  }

  private ensureDetachedForFields(node: ScNode): void {
    const element = this.nodeElement(node.id);
    const parent = findParent(this.doc.root, node.id);
    if (element === null || parent === null) return;
    const parentElement = parent.type === "desktop" ? this.desktopEl : this.nodeElement(parent.id);
    if (parentElement === null) return;
    const rect = this.relativeRect(element, parentElement);
    if (node.x === undefined) node.x = Math.round(rect.left);
    if (node.y === undefined) node.y = Math.round(rect.top);
    if (node.style.width === undefined) node.style.width = Math.round(rect.width);
    if (node.style.height === undefined) node.style.height = Math.round(rect.height);
    // Templates also use x/y for anchored template zones. Mark explicit
    // detachment so the live window manager does not reserve space for a
    // panel/dock the user moved into the middle of the desktop.
    if (
      parent.type === "desktop" &&
      (node.type === "panel" || node.type === "dock")
    ) {
      node.props.detached = true;
    }
  }

  private detachNode(node: ScNode): void {
    if (this.nodeElement(node.id) === null) return;
    this.ensureUndo();
    this.ensureDetachedForFields(node);
    this.afterFieldChange();
    this.renderInspectorBody();
    this.toast(this.t("Элемент отвязан и теперь двигается свободно", "Element detached and now moves freely"));
  }

  private copySelected(): void {
    const node = this.selectedNode();
    if (node === null) return;
    this.clipboard = cloneNode(node);
    this.toast(this.t("Скопировано", "Copied"));
  }

  private pasteClipboard(): void {
    if (this.clipboard === null) return;
    const copy = duplicateNode(this.clipboard);
    const parent = this.preferredParent(copy);
    this.pushUndo();
    if (!insertNode(this.doc.root, parent.id, copy)) {
      this.undoStack.pop();
      this.syncHistory();
      this.toast(this.t("Сюда вставить нельзя", "Cannot paste here"));
      return;
    }
    this.selectedId = copy.id;
    this.renderAll();
    this.saveNow();
    this.toast(this.t("Вставлено", "Pasted"));
  }

  private nudgeSelected(dx: number, dy: number): void {
    const node = this.selectedNode();
    if (node === null) return;
    if (node.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    const parent = findParent(this.doc.root, node.id);
    if (parent === null) return;
    if (parent.type !== "free" && parent.type !== "desktop") {
      this.moveSelectedInParent(dx < 0 || dy < 0 ? "prev" : "next");
      return;
    }
    this.pushUndo();
    this.ensureDetachedForFields(node);
    const parentElement = parent.type === "desktop" ? this.desktopEl : this.nodeElement(parent.id);
    const parentRect = parentElement === null ? null : this.rectInScene(parentElement);
    const bounds =
      parent.type === "desktop"
        ? { width: this.doc.display.width, height: this.doc.display.height }
        : { width: parentRect?.width ?? this.doc.display.width, height: parentRect?.height ?? this.doc.display.height };
    const width = node.style.width ?? 0;
    const height = node.style.height ?? 0;
    node.x = Math.round(clampNumber((node.x ?? 0) + dx, 0, Math.max(0, bounds.width - width)));
    node.y = Math.round(clampNumber((node.y ?? 0) + dy, 0, Math.max(0, bounds.height - height)));
    this.renderScene();
    this.renderSelection();
    this.scheduleSave();
  }

  private moveSelectedInParent(where: "start" | "prev" | "next" | "end"): void {
    const node = this.selectedNode();
    if (node === null) return;
    if (node.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    const parent = findParent(this.doc.root, node.id);
    if (parent === null) return;
    const index = parent.children.findIndex((child) => child.id === node.id);
    if (index < 0) return;
    const target =
      where === "start"
        ? 0
        : where === "end"
          ? parent.children.length
          : where === "prev"
            ? Math.max(0, index - 1)
            : Math.min(parent.children.length, index + 2);
    const before = JSON.stringify(this.doc.root);
    this.pushUndo();
    if (!moveNode(this.doc.root, node.id, parent.id, target)) {
      this.undoStack.pop();
      this.syncHistory();
      return;
    }
    if (before === JSON.stringify(this.doc.root)) {
      this.undoStack.pop();
      this.syncHistory();
      return;
    }
    this.selectedId = node.id;
    this.renderAll();
    this.saveNow();
  }

  private alignSelected(
    horizontal: "left" | "center" | "right" | undefined,
    vertical: "top" | "middle" | "bottom" | undefined,
  ): void {
    const node = this.selectedNode();
    if (node === null) return;
    if (node.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    const parent = findParent(this.doc.root, node.id);
    const element = this.nodeElement(node.id);
    if (parent === null || element === null || (parent.type !== "free" && parent.type !== "desktop")) return;
    const parentElement = parent.type === "desktop" ? this.desktopEl : this.nodeElement(parent.id);
    if (parentElement === null) return;
    const rect = this.rectInScene(element);
    const parentRect = this.rectInScene(parentElement);
    const bounds =
      parent.type === "desktop"
        ? { width: this.doc.display.width, height: this.doc.display.height }
        : { width: parentRect.width, height: parentRect.height };
    let x = node.x ?? rect.left - parentRect.left;
    let y = node.y ?? rect.top - parentRect.top;
    if (horizontal === "left") x = 0;
    else if (horizontal === "center") x = (bounds.width - rect.width) / 2;
    else if (horizontal === "right") x = bounds.width - rect.width;
    if (vertical === "top") y = 0;
    else if (vertical === "middle") y = (bounds.height - rect.height) / 2;
    else if (vertical === "bottom") y = bounds.height - rect.height;
    this.pushUndo();
    if (node.style.width === undefined) node.style.width = Math.round(rect.width);
    if (node.style.height === undefined) node.style.height = Math.round(rect.height);
    node.x = Math.round(clampNumber(x, 0, Math.max(0, bounds.width - rect.width)));
    node.y = Math.round(clampNumber(y, 0, Math.max(0, bounds.height - rect.height)));
    this.renderScene();
    this.renderSelection();
    this.renderLayers();
    this.renderInspectorBody();
    this.updateBreadcrumb();
    this.updateStatus();
    this.scheduleSave();
  }

  private detachSelectedToCanvas(): void {
    const node = this.selectedNode();
    if (node === null) return;
    if (node.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    const parent = findParent(this.doc.root, node.id);
    const element = this.nodeElement(node.id);
    if (parent === null || element === null || parent.type === "desktop") return;
    const rect = this.rectInScene(element);
    this.pushUndo();
    if (!moveNode(this.doc.root, node.id, this.doc.root.id)) {
      this.undoStack.pop();
      this.syncHistory();
      return;
    }
    node.x = Math.round(rect.left);
    node.y = Math.round(rect.top);
    if (node.style.width === undefined) node.style.width = Math.round(rect.width);
    if (node.style.height === undefined) node.style.height = Math.round(rect.height);
    this.selectedId = node.id;
    this.renderAll();
    this.saveNow();
    this.toast(this.t("Элемент вынесен на холст", "Element moved onto the canvas"));
  }

  private preferredParent(node: ScNode): ScNode {
    const selected = this.selectedNode();
    if (node.type === "popover" && selected !== null) {
      let current: ScNode | null = selected;
      while (current !== null) {
        if (current.type === "button") return current;
        current = findParent(this.doc.root, current.id);
      }
    }
    if (selected === null && node.type !== "panel" && node.type !== "dock" && node.type !== "popover") {
      const zone = this.doc.root.children.find(
        (child) => (child.type === "panel" || child.type === "dock") && canAccept(child, node),
      );
      if (zone !== undefined) return zone;
    }
    let candidate: ScNode | null = selected;
    while (candidate !== null) {
      if (candidate.type === "popover" && node.type !== "popover") {
        candidate = findParent(this.doc.root, candidate.id);
        continue;
      }
      if (canAccept(candidate, node)) return candidate;
      candidate = findParent(this.doc.root, candidate.id);
    }
    return this.doc.root;
  }

  private addLibraryItem(
    key: string,
    target: DropTarget | null = null,
    point: DesignPoint | null = null,
  ): void {
    let item: ScLibraryItem | null = null;
    for (const group of SHELL_LIBRARY) {
      const found = group.items.find((entry) => entry.key === key);
      if (found !== undefined) {
        item = found;
        break;
      }
    }
    if (item === null) return;
    const node = item.create();
    if (this.target === "lock" && (node.type === "panel" || node.type === "dock")) {
      this.toast(
        this.t(
          "Для экрана блокировки используйте свободную область, строку или колонку",
          "Use a free area, row or column for the lock screen",
        ),
      );
      return;
    }
    if (node.type === "popover" && target !== null) {
      const hit = findNode(this.doc.root, target.hitId);
      if (hit?.type === "button") {
        target = {
          ...target,
          parentId: hit.id,
          index: hit.children.length,
          mode: "inside",
        };
      }
    }
    let parent = target === null ? this.preferredParent(node) : (findNode(this.doc.root, target.parentId) ?? this.doc.root);
    if (!canAccept(parent, node)) {
      if (node.type === "popover" || parent.type === "button") {
        const button = this.preferredParent(node);
        if (button.type === "button") parent = button;
        else parent = this.doc.root;
      } else {
        parent = this.doc.root;
      }
    }
    if ((node.type === "panel" || node.type === "dock") && parent.type !== "desktop") {
      parent = this.doc.root;
    }
    if (parent.type === "desktop" && node.type !== "panel" && node.type !== "dock") {
      const dropPoint = point ?? { x: this.doc.display.width / 2, y: this.doc.display.height / 2 };
      const width = node.style.width ?? 200;
      const height = node.style.height ?? 40;
      node.x = Math.round(clampNumber(dropPoint.x - width / 2, 0, Math.max(0, this.doc.display.width - width)));
      node.y = Math.round(clampNumber(dropPoint.y - height / 2, 0, Math.max(0, this.doc.display.height - height)));
    } else if (parent.type === "free" && node.type !== "panel" && node.type !== "dock") {
      const parentElement = this.nodeElement(parent.id);
      const parentRect = parentElement === null ? null : this.rectInScene(parentElement);
      const width = node.style.width ?? 200;
      const height = node.style.height ?? 40;
      const dropPoint = point ?? { x: (parentRect?.width ?? width) / 2, y: (parentRect?.height ?? height) / 2 };
      const localX = dropPoint.x - (parentRect?.left ?? 0) - width / 2;
      const localY = dropPoint.y - (parentRect?.top ?? 0) - height / 2;
      node.x = Math.round(clampNumber(localX, 0, Math.max(0, (parentRect?.width ?? width) - width)));
      node.y = Math.round(clampNumber(localY, 0, Math.max(0, (parentRect?.height ?? height) - height)));
    }
    if ((node.type === "panel" || node.type === "dock") && point !== null && parent.type === "desktop") {
      const position = String(node.props.position ?? (node.type === "panel" ? "top" : "bottom"));
      const vertical = position === "left" || position === "right";
      if (node.style.width === undefined) {
        node.style.width = vertical ? (node.type === "panel" ? 46 : 66) : node.type === "panel" ? 900 : 420;
      }
      if (node.style.height === undefined && !vertical) {
        node.style.height = node.type === "panel" ? 48 : 66;
      }
      const width = node.style.width ?? (vertical ? 46 : 900);
      const height = node.style.height ?? 24;
      node.props.detached = true;
      node.x = Math.round(clampNumber(point.x - width / 2, 0, Math.max(0, this.doc.display.width - width)));
      node.y = Math.round(clampNumber(point.y - height / 2, 0, Math.max(0, this.doc.display.height - height)));
    }
    const insertIndex = target !== null && target.parentId === parent.id ? target.index : undefined;
    if (parent.type !== "desktop" && parent.type !== "free") {
      delete node.x;
      delete node.y;
    }
    this.pushUndo();
    if (!insertNode(this.doc.root, parent.id, node, insertIndex)) {
      this.undoStack.pop();
      this.syncHistory();
      this.toast(this.t("Не удалось добавить элемент", "Could not add the element"));
      return;
    }
    this.selectedId = node.id;
    if (node.type === "popover") this.openPopovers.add(node.id);
    this.renderAll();
    this.saveNow();
    this.toast(this.t(`«${this.t(item.nameRu, item.nameEn)}» добавлен`, `“${this.t(item.nameRu, item.nameEn)}” added`));
  }

  private applyTemplate(key: string): void {
    const template = this.visibleTemplates().find((entry) => entry.key === key);
    if (template === undefined) return;
    if (
      this.doc.root.children.length > 0 &&
      !window.confirm(
        this.t(
          "Заменить текущий макет шаблоном? Действие можно отменить.",
          "Replace the current layout with this template? You can undo it.",
        ),
      )
    ) {
      if (this.templateSelect !== null) this.templateSelect.value = this.currentTemplateKey();
      return;
    }
    this.pushUndo();
    this.doc = template.create();
    if (this.target === "lock") this.doc.lock = { ...DEFAULT_LOCK_SETTINGS, ...(this.doc.lock ?? {}) };
    else this.applyOutputToDoc(this.doc);
    this.templateKey = key;
    if (this.target === "lock") this.lockTemplateKey = key;
    else this.shellTemplateKey = key;
    this.closeLauncherPreview();
    this.writePrefs();
    this.selectedId = null;
    this.openPopovers.clear();
    this.openLaunchers.clear();
    this.collapsedLayers.clear();
    walkNodes(this.doc.root, (node) => {
      if (node.type === "popover") this.collapsedLayers.add(node.id);
    });
    if (this.templateSelect !== null) this.templateSelect.value = key;
    this.renderAll();
    this.fit();
    this.saveNow();
    this.toast(this.t(`Шаблон «${this.t(template.nameRu, template.nameEn)}» загружен`, `Template “${this.t(template.nameRu, template.nameEn)}” loaded`));
  }

  private testSelectedAction(): void {
    const node = this.selectedNode();
    if (node === null) return;
    const action = String(node.props.action ?? "none");
    if (action === "none" && (node.script ?? "").trim() === "") {
      this.toast(this.t("У этого элемента нет действия", "This element has no action"));
      return;
    }
    // Testing an action is intentionally non-invasive: it does not switch the
    // whole editor into Interact mode, so the user can keep dragging widgets.
    if (action === "none") this.runNodeScript(node);
    else this.runAction(node);
  }

  private runNodeScript(node: ScNode): void {
    const source = node.script?.trim() ?? "";
    if (source === "") {
      this.toast(this.t("У элемента нет скрипта", "This element has no script"));
      return;
    }
    const invoke = (action: string): void => {
      this.runAction({ ...node, props: { ...node.props, action } });
    };
    const vars = this.scriptVars;
    const api = Object.freeze({
      notify: (message: unknown): void => this.toast(String(message ?? "")),
      toggleWifi: (): void => invoke("toggleWifi"),
      toggleBluetooth: (): void => invoke("toggleBluetooth"),
      toggleTheme: (): void => invoke("toggleTheme"),
      toggleDnd: (): void => invoke("toggleDnd"),
      toggleNightLight: (): void => invoke("toggleNightLight"),
      openPopover: (): void => {
        const popover = node.children.find((child) => child.type === "popover");
        if (popover === undefined) {
          this.toast(this.t("Поповер не прикреплён", "No popover attached"));
          return;
        }
        if (this.openPopovers.has(popover.id)) {
          this.openPopovers.delete(popover.id);
        } else {
          this.openPopovers.clear();
          this.openPopovers.add(popover.id);
          this.openLaunchers.clear();
        }
        this.refreshPopovers();
      },
      closePopover: (): void => {
        for (const child of node.children) {
          if (child.type === "popover") this.openPopovers.delete(child.id);
        }
        this.refreshPopovers();
      },
      togglePopover: (): void => {
        const popover = node.children.find((child) => child.type === "popover");
        if (popover === undefined) {
          this.toast(this.t("Поповер не прикреплён", "No popover attached"));
          return;
        }
        if (this.openPopovers.has(popover.id)) this.openPopovers.delete(popover.id);
        else {
          this.openPopovers.clear();
          this.openPopovers.add(popover.id);
        }
        this.refreshPopovers();
      },
      openApp: (name: unknown): void => {
        this.toast(
          this.t(
            `Предпросмотр: приложение «${String(name ?? "App")}»`,
            `Preview: application “${String(name ?? "App")}”`,
          ),
        );
      },
      openSettings: (): void => this.toast(this.t("Предпросмотр: настройки", "Preview: settings")),
      openLauncher: (): void => this.openLauncherFor(node),
      lock: (): void => this.toast(this.t("Предпросмотр: блокировка", "Preview: lock")),
      screenshot: (): void => this.toast(this.t("Предпросмотр: снимок экрана", "Preview: screenshot")),
      setVar: (name: unknown, value: unknown): void => {
        vars.set(String(name), value);
      },
      getVar: (name: unknown): unknown => vars.get(String(name)),
      after: (ms: unknown, callback: unknown): number => {
        const delay = clampNumber(Number(ms) || 0, 0, 30000);
        if (typeof callback !== "function") return 0;
        const session = this.sessionToken;
        const timer = window.setTimeout(() => {
          this.scriptTimers.delete(timer);
          if (!this.active || session !== this.sessionToken) return;
          try {
            (callback as () => void)();
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.toast(this.t(`Ошибка скрипта: ${message}`, `Script error: ${message}`));
            console.error("infinity-domicile: constructor script timer failed", error);
          }
        }, delay);
        this.scriptTimers.add(timer);
        return timer;
      },
      log: (...values: unknown[]): void => {
        console.log("[constructor script]", ...values);
        this.toast(values.map((value) => String(value)).join(" "));
      },
      currentNode: (): ScNode => cloneNode(node),
    });
    const state = Object.freeze({
      ...this.previewData(),
      vars: Object.freeze(Object.fromEntries(vars)),
    });
    const nodeSnapshot = cloneNode(node);
    try {
      // This is deliberately preview-only and is never saved into the live
      // shell or executed by the shell runtime. Shadowing common globals keeps
      // casual snippets from reaching the page, but the real boundary is that
      // scripts only run inside the constructor preview.
      const execute = new Function(
        "api",
        "state",
        "node",
        "window",
        "document",
        "globalThis",
        "fetch",
        "XMLHttpRequest",
        "localStorage",
        `"use strict";\n${source}\n//# sourceURL=infinityos-constructor-widget.js`,
      );
      execute(
        api,
        state,
        nodeSnapshot,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.toast(this.t(`Ошибка скрипта: ${message}`, `Script error: ${message}`));
      console.error("infinity-domicile: constructor script failed", error);
    }
  }

  private runAction(node: ScNode): void {
    const action = String(node.props.action ?? "none");
    const liveActions = new Set([
      "openSettings",
      "openApp",
      "lock",
      "restart",
      "power",
      "screenshot",
      "toggleTheme",
      "toggleWifi",
      "toggleBluetooth",
      "toggleDnd",
      "toggleNightLight",
      "mediaPlay",
      "mediaNext",
      "mediaPrev",
    ]);
    if (this.livePreview && this.layout !== undefined && liveActions.has(action)) {
      let handled = false;
      try {
        handled = this.layout.action(action, node);
      } catch {
        handled = false;
      }
      this.toast(
        handled
          ? this.t(`Живое действие «${action}» выполнено`, `Live action “${action}” executed`)
          : this.t(
              `Живая оболочка не поддерживает «${action}»`,
              `The live shell does not support “${action}”`,
            ),
      );
      return;
    }
    const toggleAll = (kind: string, next: boolean): void => {
      walkNodes(this.doc.root, (entry) => {
        if (entry.kind === kind || entry.props.action === `toggle${kind.charAt(0).toUpperCase()}${kind.slice(1)}`) {
          entry.props.on = next;
        }
      });
    };
    switch (action) {
      case "none":
        return;
      case "runScript":
        this.runNodeScript(node);
        return;
      case "openPopover":
      case "togglePopover": {
        const popover = node.children.find((child) => child.type === "popover");
        if (popover === undefined) {
          this.toast(this.t("У элемента нет поповера", "This element has no popover"));
          return;
        }
        if (this.openPopovers.has(popover.id)) {
          this.openPopovers.delete(popover.id);
        } else {
          this.openPopovers.clear();
          this.openPopovers.add(popover.id);
          this.openLaunchers.clear();
        }
        this.refreshPopovers();
        return;
      }
      case "toggleWifi":
        this.sim.wifi = !this.sim.wifi;
        toggleAll("wifi", this.sim.wifi);
        this.renderScene();
        this.toast(this.sim.wifi ? this.t("Wi-Fi включён", "Wi-Fi on") : this.t("Wi-Fi выключен", "Wi-Fi off"));
        break;
      case "toggleBluetooth":
        this.sim.bluetooth = !this.sim.bluetooth;
        toggleAll("bluetooth", this.sim.bluetooth);
        this.renderScene();
        this.toast(this.sim.bluetooth ? "Bluetooth on" : "Bluetooth off");
        break;
      case "toggleTheme":
        this.sim.theme = this.sim.theme === "dark" ? "light" : "dark";
        toggleAll("theme", this.sim.theme === "dark");
        this.renderScene();
        this.toast(this.sim.theme === "dark" ? this.t("Тёмная тема", "Dark theme") : this.t("Светлая тема", "Light theme"));
        break;
      case "toggleDnd":
        this.sim.dnd = !this.sim.dnd;
        toggleAll("dnd", this.sim.dnd);
        this.renderScene();
        this.toast(this.sim.dnd ? this.t("Не беспокоить включён", "Do not disturb on") : this.t("Не беспокоить выключен", "Do not disturb off"));
        break;
      case "toggleNightLight":
        this.sim.night = !this.sim.night;
        toggleAll("night", this.sim.night);
        this.renderScene();
        this.toast(this.sim.night ? this.t("Ночной свет включён", "Night light on") : this.t("Ночной свет выключен", "Night light off"));
        break;
      case "mediaPlay":
        this.sim.media = !this.sim.media;
        this.renderScene();
        this.toast(this.sim.media ? this.t("Воспроизведение", "Playing") : this.t("Пауза", "Paused"));
        break;
      case "mediaNext":
        this.toast(this.t("Следующий трек", "Next track"));
        break;
      case "mediaPrev":
        this.toast(this.t("Предыдущий трек", "Previous track"));
        break;
      case "openLauncher":
        this.openLauncherFor(node);
        return;
      case "closeOverlays":
        this.closeAllPopovers();
        return;
      case "openSettings":
        this.toast(this.t("Предпросмотр: настройки", "Preview: settings"));
        break;
      case "openApp":
        this.toast(
          this.t(
            `Предпросмотр: приложение «${String(node.props.app ?? node.name)}»`,
            `Preview: application “${String(node.props.app ?? node.name)}”`,
          ),
        );
        if (this.openLaunchers.size > 0) {
          this.openLaunchers.clear();
          this.refreshPopovers();
        }
        break;
      case "screenshot":
        this.toast(this.t("Предпросмотр: снимок экрана", "Preview: screenshot"));
        break;
      case "lock":
        this.toast(this.t("Предпросмотр: блокировка", "Preview: lock"));
        break;
      case "restart":
        this.toast(this.t("Предпросмотр: перезагрузка", "Preview: restart"));
        break;
      case "power":
        this.toast(this.t("Предпросмотр: выключение", "Preview: power off"));
        break;
      default:
        this.toast(action);
        break;
    }
    this.scheduleSave();
  }

  // ---------------------------------------------------------------------
  // Scene events
  // ---------------------------------------------------------------------

  private nodeFromEvent(event: Event): { node: ScNode; element: HTMLElement } | null {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    const element = target.closest<HTMLElement>("[data-sc-id]");
    if (element === null) return null;
    const id = element.dataset.scId;
    if (id === undefined) return null;
    const node = findNode(this.doc.root, id);
    if (node === null) return null;
    return { node, element };
  }

  private handleSelectionPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("[data-run-action]") !== null) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const handle = target.closest<HTMLElement>("[data-handle]");
    if (handle !== null) {
      const node = this.selectedNode();
      if (node !== null && !node.locked) this.beginResize(event, node, handle.dataset.handle ?? "se");
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (target.closest("[data-drag-grip]") === null) return;
    const node = this.selectedNode();
    if (node === null) return;
    if (node.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    const element = this.nodeElement(node.id);
    if (element === null) return;
    this.pendingDrag = {
      nodeId: node.id,
      element,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    };
    event.preventDefault();
    event.stopPropagation();
  }

  private handleScenePointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.launcherOpen) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const handle = target.closest<HTMLElement>("[data-handle]");
    if (handle !== null) {
      const selected = this.selectedNode();
      if (selected !== null && this.selectedId !== null) {
        this.beginResize(event, selected, handle.dataset.handle ?? "se");
      }
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const found = this.nodeFromEvent(event);
    if (found === null) {
      this.select(null);
      return;
    }
    const { node, element } = found;
    if (node.type === "desktop") {
      this.select(null);
      return;
    }
    this.select(node.id);
    const liveElement = this.nodeElement(node.id) ?? element;
    if (this.interact) {
      if (node.type === "slider") {
        this.beginSlider(event, node, liveElement);
        event.preventDefault();
      }
      return;
    }
    if (node.locked) {
      this.toast(this.t("Элемент заблокирован", "Element is locked"));
      return;
    }
    if (node.type === "popover") return;
    this.pendingDrag = {
      nodeId: node.id,
      element: liveElement,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    };
    event.preventDefault();
  }

  private handleSceneClick(event: MouseEvent): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    if (this.launcherOpen || event.detail > 1) return;
    if (!this.interact) return;
    const found = this.nodeFromEvent(event);
    if (found === null) {
      this.closeAllPopovers();
      return;
    }
    const { node } = found;
    const target = event.target;
    const insidePopover = target instanceof Element && target.closest(".sc-popover-layer") !== null;
    if (!insidePopover) {
      const parent = findParent(this.doc.root, node.id);
      const action = String(node.props.action ?? "none");
      const trigger =
        (node.type === "button" &&
          (node.children.some((child) => child.type === "popover" || child.type === "launcher") ||
            action === "openPopover" ||
            action === "togglePopover" ||
            action === "openLauncher")) ||
        (parent !== null && parent.type === "button");
      if (!trigger) this.closeAllPopovers();
    }
    this.select(node.id);
    this.runAction(node);
  }

  private handleSceneDoubleClick(event: MouseEvent): void {
    if (this.interact || this.launcherOpen) return;
    const found = this.nodeFromEvent(event);
    if (found === null) return;
    this.select(found.node.id);
    this.rightTab = "content";
    for (const [id, button] of this.rightTabButtons) {
      button.classList.toggle("active", id === "content");
      button.setAttribute("aria-selected", String(id === "content"));
    }
    this.renderInspectorBody();
    requestAnimationFrame(() => {
      const body = this.rightBody;
      if (body === null) return;
      const field =
        body.querySelector<HTMLInputElement>('input[type="text"]') ??
        body.querySelector<HTMLTextAreaElement>("textarea");
      field?.focus();
      field?.select();
    });
  }

  private handleScenePointerOver(event: PointerEvent): void {
    if (this.interact) return;
    const found = this.nodeFromEvent(event);
    if (found === null) return;
    if (this.hoverEl === found.element) return;
    this.hoverEl?.classList.remove("is-hover");
    this.hoverEl = found.element;
    this.hoverEl.classList.add("is-hover");
  }

  private handleScenePointerOut(event: PointerEvent): void {
    if (this.hoverEl === null) return;
    const related = event.relatedTarget;
    if (related instanceof Node && this.hoverEl.contains(related)) return;
    this.hoverEl.classList.remove("is-hover");
    this.hoverEl = null;
  }

  private closeAllPopovers(): void {
    if (this.openPopovers.size === 0 && this.openLaunchers.size === 0) return;
    this.openPopovers.clear();
    this.openLaunchers.clear();
    this.refreshPopovers();
  }

  private pruneOpenPopovers(): void {
    let changed = false;
    for (const id of [...this.openPopovers]) {
      if (findNode(this.doc.root, id) === null) {
        this.openPopovers.delete(id);
        changed = true;
      }
    }
    for (const id of [...this.openLaunchers]) {
      if (findNode(this.doc.root, id) === null) {
        this.openLaunchers.delete(id);
        changed = true;
      }
    }
    if (changed) this.refreshPopovers();
  }

  private beginSlider(event: PointerEvent, node: ScNode, element: HTMLElement): void {
    const track = element.querySelector<HTMLElement>(".sc-slider-track");
    if (track === null) return;
    const redoBackup = this.redoStack.slice();
    this.pushUndo();
    this.sliderDrag = { nodeId: node.id, element, pointerId: event.pointerId, redoBackup };
    this.updateSlider(event.clientX, node, track);
    event.stopPropagation();
  }

  private updateSlider(clientX: number, node: ScNode, track: HTMLElement): void {
    const rect = track.getBoundingClientRect();
    const value = clampNumber(Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * 100), 0, 100);
    node.props.value = value;
    const bind = String(node.props.bind ?? "");
    if (bind === "brightness") this.sim.brightness = value;
    else if (bind === "volume") this.sim.volume = value;
    track.querySelector<HTMLElement>(".sc-slider-fill")?.style.setProperty("width", `${value}%`);
    const head = track.parentElement?.querySelector<HTMLElement>(".sc-slider-value");
    if (head !== null && head !== undefined) head.textContent = `${value}%`;
    this.scheduleSave();
  }

  private finishSlider(): void {
    const drag = this.sliderDrag;
    this.sliderDrag = null;
    if (drag === null) return;
    this.discardUndoIfUnchanged(drag.redoBackup);
    this.saveNow();
  }

  // ---------------------------------------------------------------------
  // Pointer dragging / resizing
  // ---------------------------------------------------------------------

  private handlePointerMove(event: PointerEvent): void {
    const activePointer =
      this.sliderDrag?.pointerId ?? this.pendingDrag?.pointerId ?? this.dragSession?.pointerId ?? null;
    if (activePointer !== null && event.pointerId !== activePointer) return;
    if (event.buttons === 0) {
      if (this.sliderDrag !== null) {
        this.finishSlider();
        return;
      }
      if (this.dragSession !== null || this.pendingDrag !== null) {
        this.cancelDrag();
        return;
      }
    }
    if (this.sliderDrag !== null) {
      const node = findNode(this.doc.root, this.sliderDrag.nodeId);
      const track = this.sliderDrag.element.querySelector<HTMLElement>(".sc-slider-track");
      if (node !== null && track !== null) this.updateSlider(event.clientX, node, track);
      return;
    }
    if (this.pendingDrag !== null) {
      const distance = Math.hypot(event.clientX - this.pendingDrag.startX, event.clientY - this.pendingDrag.startY);
      if (distance < 4) return;
      this.beginDrag(event);
    }
    const session = this.dragSession;
    if (session === null) return;
    const dx = (event.clientX - session.startX) / this.zoom;
    const dy = (event.clientY - session.startY) / this.zoom;
    if (!session.moved && Math.hypot(event.clientX - session.startX, event.clientY - session.startY) < 3) return;
    session.moved = true;
    if (!session.undoPushed) {
      session.redoBackup = this.redoStack.slice();
      this.pushUndo();
      session.undoPushed = true;
    }
    if (session.mode === "move") {
      this.moveFree(event, session, dx, dy);
      const node = findNode(this.doc.root, session.nodeId);
      const target = node === null ? null : this.dropTargetAt(event.clientX, event.clientY, node);
      if (target !== null && target.parentId !== session.parentId) {
        session.lastValidTarget = target;
        this.setDropTarget(target);
        if (node !== null) this.updateDragGhost(event.clientX, event.clientY, node, target);
      } else {
        this.clearDropTarget();
        if (node !== null) this.updateDragGhost(event.clientX, event.clientY, node, null);
      }
    } else if (session.mode === "resize") {
      this.resizeNode(event, session, dx, dy);
    } else {
      this.reorderNode(event, session);
    }
    event.preventDefault();
  }

  private handlePointerUp(event: PointerEvent): void {
    if (event.button !== 0) return;
    const activePointer =
      this.sliderDrag?.pointerId ?? this.pendingDrag?.pointerId ?? this.dragSession?.pointerId ?? null;
    if (activePointer !== null && event.pointerId !== activePointer) return;
    if (this.sliderDrag !== null) {
      this.finishSlider();
      return;
    }
    if (this.pendingDrag !== null && this.dragSession === null) {
      this.pendingDrag = null;
    }
    const session = this.dragSession;
    if (session === null) return;
    this.finishDrag(event, session);
  }

  private showDragGhost(node: ScNode): void {
    this.dragGhost?.remove();
    const ghost = h("div", { class: "sc-drag-ghost" });
    ghost.append(
      h("span", { class: "sc-drag-ghost-icon" }, icon(nodeIconName(node), 14)),
      h("span", { class: "sc-drag-ghost-name", text: nodeLabel(node) }),
      h("span", { class: "sc-drag-ghost-target" }),
    );
    this.root?.append(ghost);
    this.dragGhost = ghost;
  }

  private updateDragGhost(clientX: number, clientY: number, node: ScNode, target: DropTarget | null): void {
    const ghost = this.dragGhost;
    if (ghost === null) return;
    ghost.style.left = `${Math.round(clientX + 16)}px`;
    ghost.style.top = `${Math.round(clientY + 16)}px`;
    const label = ghost.querySelector<HTMLElement>(".sc-drag-ghost-target");
    if (label === null) return;
    if (this.dragSession?.mode === "move") {
      label.textContent = this.t("свободное размещение", "free placement");
      return;
    }
    if (target === null) {
      label.textContent = this.t("на холст", "onto canvas");
      return;
    }
    const parent = findNode(this.doc.root, target.parentId);
    label.textContent = parent === null ? this.t("на холст", "onto canvas") : `→ ${nodeLabel(parent)}`;
    void node;
  }

  private beginDrag(event: PointerEvent): void {
    const pending = this.pendingDrag;
    this.pendingDrag = null;
    if (pending === null) return;
    const node = findNode(this.doc.root, pending.nodeId);
    const parent = findParent(this.doc.root, pending.nodeId);
    if (node === null || parent === null || node.locked) return;
    this.dragOverlayRoot = this.overlayAncestor(node)?.id ?? null;
    const parentElement = parent.type === "desktop" ? this.desktopEl : this.nodeElement(parent.id);
    if (parentElement === null) return;
    const startRect = this.relativeRect(pending.element, parentElement);
    const free = parent.type === "free" || parent.type === "desktop";
    const session: DragSession = {
      nodeId: node.id,
      element: pending.element,
      pointerId: pending.pointerId,
      startX: pending.startX,
      startY: pending.startY,
      startRect,
      startNodeX: node.x ?? startRect.left,
      startNodeY: node.y ?? startRect.top,
      parentId: parent.id,
      parentType: parent.type,
      originalIndex: parent.children.findIndex((child) => child.id === node.id),
      mode: free ? "move" : "reorder",
      handle: "",
      moved: false,
      undoPushed: false,
      redoBackup: [],
      lastX: node.x ?? startRect.left,
      lastY: node.y ?? startRect.top,
      lastWidth: startRect.width,
      lastHeight: startRect.height,
      lastValidTarget: null,
      detachAnchored: false,
    };
    this.dragSession = session;
    try {
      session.element.setPointerCapture(pending.pointerId);
    } catch {
      // Synthetic events and detached nodes may not support capture.
    }
    session.element.classList.add("sc-dragging");
    this.root?.classList.add("sc-is-dragging");
    this.showDragGhost(node);
    this.updateDragGhost(event.clientX, event.clientY, node, null);
    this.suppressClick = true;
  }

  private beginResize(event: PointerEvent, node: ScNode, handle: string): void {
    const element = this.nodeElement(node.id);
    const parent = findParent(this.doc.root, node.id);
    if (element === null || parent === null) return;
    const parentElement = parent.type === "desktop" ? this.desktopEl : this.nodeElement(parent.id);
    if (parentElement === null) return;
    const rect = this.relativeRect(element, parentElement);
    this.dragSession = {
      nodeId: node.id,
      element,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startRect: rect,
      startNodeX: node.x ?? rect.left,
      startNodeY: node.y ?? rect.top,
      parentId: parent.id,
      parentType: parent.type,
      originalIndex: parent.children.findIndex((child) => child.id === node.id),
      mode: "resize",
      handle,
      moved: false,
      undoPushed: false,
      redoBackup: [],
      lastX: node.x ?? rect.left,
      lastY: node.y ?? rect.top,
      lastWidth: rect.width,
      lastHeight: rect.height,
      lastValidTarget: null,
      detachAnchored: parent.type === "desktop" && (node.x === undefined || node.y === undefined),
    };
    this.root?.classList.add("sc-is-dragging", "sc-is-resizing");
    this.suppressClick = true;
  }

  private relativeRect(element: HTMLElement, parentElement: HTMLElement): DesignRect {
    const rect = element.getBoundingClientRect();
    const parent = parentElement.getBoundingClientRect();
    const parentStyle = getComputedStyle(parentElement);
    const borderLeft = Number.parseFloat(parentStyle.borderLeftWidth || "0") || 0;
    const borderTop = Number.parseFloat(parentStyle.borderTopWidth || "0") || 0;
    return {
      left: (rect.left - parent.left) / this.zoom - borderLeft,
      top: (rect.top - parent.top) / this.zoom - borderTop,
      width: rect.width / this.zoom,
      height: rect.height / this.zoom,
    };
  }

  private moveFree(event: PointerEvent, session: DragSession, dx: number, dy: number): void {
    const node = findNode(this.doc.root, session.nodeId);
    if (node === null) return;
    if (session.parentType === "desktop" && (node.type === "panel" || node.type === "dock")) {
      node.props.detached = true;
    }
    let x = session.startNodeX + dx;
    let y = session.startNodeY + dy;
    const width = session.startRect.width;
    const height = session.startRect.height;
    const parent = findNode(this.doc.root, session.parentId);
    const parentElement = parent?.type === "desktop" ? this.desktopEl : parent === null ? null : this.nodeElement(parent.id);
    const parentRect = parentElement?.getBoundingClientRect();
    const bounds =
      parent?.type === "free" && parentRect !== undefined
        ? { width: parentRect.width / this.zoom, height: parentRect.height / this.zoom }
        : parent?.type === "desktop" || parent === null
          ? this.doc.display
          : { width: this.doc.display.width, height: this.doc.display.height };
    if (this.snap) {
      x = Math.round(x / 8) * 8;
      y = Math.round(y / 8) * 8;
      const centerX = x + width / 2;
      const centerY = y + height / 2;
      this.setGuide(centerX, centerY, width, height, bounds.width, bounds.height);
    } else {
      this.hideGuides();
    }
    const minX = Math.min(8, bounds.width - width - 8);
    const maxX = Math.max(8, bounds.width - width - 8);
    const minY = Math.min(8, bounds.height - height - 8);
    const maxY = Math.max(8, bounds.height - height - 8);
    x = clampNumber(x, minX, maxX);
    y = clampNumber(y, minY, maxY);
    session.lastX = x;
    session.lastY = y;
    session.element.style.translate = `${x - session.startRect.left}px ${y - session.startRect.top}px`;
    this.renderSelection();
  }

  private resizeNode(event: PointerEvent, session: DragSession, dx: number, dy: number): void {
    const node = findNode(this.doc.root, session.nodeId);
    if (node === null) return;
    if (session.detachAnchored) {
      const rect = session.startRect;
      node.x = Math.round(rect.left);
      node.y = Math.round(rect.top);
      if (session.parentType === "desktop" && (node.type === "panel" || node.type === "dock")) {
        node.props.detached = true;
      }
      if (node.style.width === undefined) node.style.width = Math.round(rect.width);
      if (node.style.height === undefined) node.style.height = Math.round(rect.height);
      session.element.style.left = `${Math.round(rect.left)}px`;
      session.element.style.top = `${Math.round(rect.top)}px`;
      session.element.style.right = "auto";
      session.element.style.bottom = "auto";
      session.element.style.width = `${Math.round(rect.width)}px`;
      session.element.style.height = `${Math.round(rect.height)}px`;
      session.element.style.margin = "0";
      session.element.style.transform = "none";
      session.detachAnchored = false;
    }
    let width = session.startRect.width;
    let height = session.startRect.height;
    let x = session.startNodeX;
    let y = session.startNodeY;
    const handle = session.handle;
    if (handle.includes("e")) width = session.startRect.width + dx;
    if (handle.includes("s")) height = session.startRect.height + dy;
    if (handle.includes("w")) {
      width = session.startRect.width - dx;
      x = session.startNodeX + dx;
    }
    if (handle.includes("n")) {
      height = session.startRect.height - dy;
      y = session.startNodeY + dy;
    }
    width = clampNumber(width, 12, Math.max(12, this.doc.display.width - 8));
    height = clampNumber(height, 12, Math.max(12, this.doc.display.height - 8));
    if (this.snap) {
      width = Math.round(width / 2) * 2;
      height = Math.round(height / 2) * 2;
      x = Math.round(x / 2) * 2;
      y = Math.round(y / 2) * 2;
    }
    session.lastWidth = width;
    session.lastHeight = height;
    session.lastX = x;
    session.lastY = y;
    session.element.style.width = `${width}px`;
    session.element.style.height = `${height}px`;
    if (node.x !== undefined || session.parentType === "free" || session.parentType === "desktop") {
      if (handle.includes("w")) session.element.style.left = `${x}px`;
      if (handle.includes("n")) session.element.style.top = `${y}px`;
    }
    this.renderSelection();
  }

  private reorderNode(event: PointerEvent, session: DragSession): void {
    const node = findNode(this.doc.root, session.nodeId);
    if (node === null) return;
    const current = this.dropTargetAt(event.clientX, event.clientY, node);
    if (current !== null) session.lastValidTarget = current;
    const target = current;
    this.setDropTarget(target);
    this.updateDragGhost(event.clientX, event.clientY, node, target);
  }

  private finishDrag(event: PointerEvent, session: DragSession): void {
    const node = findNode(this.doc.root, session.nodeId);
    if (node === null) {
      this.clearDragState();
      return;
    }
    const sceneRect = this.sceneEl?.getBoundingClientRect();
    const inside =
      sceneRect !== undefined &&
      event.clientX >= sceneRect.left - 8 &&
      event.clientX <= sceneRect.right + 8 &&
      event.clientY >= sceneRect.top - 8 &&
      event.clientY <= sceneRect.bottom + 8;
    const changed = session.moved && session.mode !== "reorder";
    if (session.mode === "move" && session.moved) {
      const target = inside ? this.dropTarget : null;
      const destination =
        target !== null && target.parentId !== session.parentId
          ? findNode(this.doc.root, target.parentId)
          : null;
      let reparented = false;
      if (destination !== null && moveNode(this.doc.root, node.id, destination.id, target?.index)) {
        const rect = this.rectInScene(session.element);
        if (destination.type === "desktop") {
          node.x = Math.round(clampNumber(rect.left, 0, Math.max(0, this.doc.display.width - rect.width)));
          node.y = Math.round(clampNumber(rect.top, 0, Math.max(0, this.doc.display.height - rect.height)));
        } else if (destination.type === "free") {
          const parentElement = this.nodeElement(destination.id);
          const parentRect = parentElement === null ? null : this.rectInScene(parentElement);
          node.x = Math.round(
            clampNumber(rect.left - (parentRect?.left ?? 0), 0, Math.max(0, (parentRect?.width ?? rect.width) - rect.width)),
          );
          node.y = Math.round(
            clampNumber(rect.top - (parentRect?.top ?? 0), 0, Math.max(0, (parentRect?.height ?? rect.height) - rect.height)),
          );
        } else {
          delete node.x;
          delete node.y;
          delete node.style.position;
          delete node.style.top;
          delete node.style.right;
          delete node.style.bottom;
          delete node.style.left;
          delete node.style.transform;
        }
        if (node.style.width === undefined) node.style.width = Math.round(session.startRect.width);
        if (node.style.height === undefined) node.style.height = Math.round(session.startRect.height);
        reparented = true;
      }
      if (!reparented) {
        node.x = Math.round(session.lastX);
        node.y = Math.round(session.lastY);
        if (node.style.width === undefined) node.style.width = Math.round(session.startRect.width);
        if (node.style.height === undefined) node.style.height = Math.round(session.startRect.height);
      }
      this.discardUndoIfUnchanged(session.redoBackup);
      session.element.style.translate = "";
      this.clearDropTarget(false);
      this.renderScene();
      this.renderInspectorBody();
      this.renderLayers();
      this.updateStatus();
      this.updateBreadcrumb();
      this.scheduleSave();
      this.syncHistory();
    } else if (session.mode === "resize" && session.moved) {
      if (session.handle.includes("e") || session.handle.includes("w")) {
        node.style.width = Math.round(session.lastWidth);
      }
      if (session.handle.includes("n") || session.handle.includes("s")) {
        node.style.height = Math.round(session.lastHeight);
      }
      if (node.x !== undefined || session.parentType === "free" || session.parentType === "desktop") {
        if (session.handle.includes("w")) node.x = Math.round(session.lastX);
        if (session.handle.includes("n")) node.y = Math.round(session.lastY);
      }
      this.discardUndoIfUnchanged(session.redoBackup);
      this.renderScene();
      this.renderInspectorBody();
      this.renderLayers();
      this.updateStatus();
      this.scheduleSave();
      this.syncHistory();
    } else if (session.mode === "reorder" && session.moved) {
      const currentTarget = inside ? this.dropTarget : null;
      const target =
        currentTarget ??
        ({
          parentId: session.parentId,
          index: Math.max(0, session.originalIndex),
          mode: "inside",
          hitId: session.parentId,
          rect: session.startRect,
          horizontal: true,
          point: { x: session.startNodeX, y: session.startNodeY },
        } satisfies DropTarget);
      const parent = findNode(this.doc.root, target.parentId);
      if (parent !== null) {
        let index = target.index;
        if (parent.type === "free" && target.mode === "inside") {
          const freeElement = this.nodeElement(parent.id);
          const freeRect = freeElement === null ? null : this.rectInScene(freeElement);
          node.x = Math.round(target.point.x - (freeRect?.left ?? 0));
          node.y = Math.round(target.point.y - (freeRect?.top ?? 0));
          if (node.style.width === undefined) node.style.width = Math.round(session.startRect.width);
          if (node.style.height === undefined) node.style.height = Math.round(session.startRect.height);
          index = parent.children.length;
        } else if (parent.type === "desktop" && node.type !== "panel" && node.type !== "dock") {
          const width = node.style.width ?? Math.round(session.startRect.width);
          const height = node.style.height ?? Math.round(session.startRect.height);
          node.style.width = width;
          node.style.height = height;
          node.x = Math.round(clampNumber(target.point.x - width / 2, 0, Math.max(0, this.doc.display.width - width)));
          node.y = Math.round(clampNumber(target.point.y - height / 2, 0, Math.max(0, this.doc.display.height - height)));
        }
        if (moveNode(this.doc.root, node.id, parent.id, index)) {
          if (parent.type !== "free" && parent.type !== "desktop") {
            delete node.x;
            delete node.y;
          }
          this.discardUndoIfUnchanged(session.redoBackup);
          this.selectedId = node.id;
          this.renderAll();
          this.scheduleSave();
          this.syncHistory();
        } else {
          this.discardSessionUndo(session);
          this.syncHistory();
          this.toast(this.t("Сюда нельзя перетащить элемент", "Cannot drop the element here"));
        }
      }
      this.clearDropTarget();
    }
    if (session.moved && changed) this.suppressClick = true;
    this.clearDragState();
    this.updateStatus();
    this.undoStack.length > 80 && this.undoStack.splice(0, this.undoStack.length - 80);
    this.syncHistory();
    if (session.moved && session.mode === "move") {
      this.toast(this.t("Позиция обновлена", "Position updated"));
    }
  }

  private clearDragState(): void {
    const session = this.dragSession;
    if (session !== null) {
      session.element.classList.remove("sc-dragging");
      this.releasePointerCapture(session.element, session.pointerId);
    }
    this.dragSession = null;
    this.pendingDrag = null;
    this.dragOverlayRoot = null;
    this.dragGhost?.remove();
    this.dragGhost = null;
    this.root?.classList.remove("sc-is-dragging", "sc-is-resizing");
    this.hideGuides();
    this.clearDropTarget();
    this.suppressClick = true;
    window.setTimeout(() => {
      this.suppressClick = false;
    }, 0);
  }

  private releasePointerCapture(element: HTMLElement, pointerId: number): void {
    try {
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    } catch {
      // The element may already be detached from the document.
    }
  }

  private discardUndoIfUnchanged(redoBackup: ScDoc[]): void {
    const before = this.undoStack[this.undoStack.length - 1];
    if (before === undefined) return;
    if (JSON.stringify(before) !== JSON.stringify(this.doc)) return;
    this.undoStack.pop();
    this.redoStack = redoBackup;
    this.syncHistory();
  }

  private discardSessionUndo(session: DragSession): void {
    if (!session.undoPushed) return;
    this.undoStack.pop();
    this.redoStack = session.redoBackup;
    session.undoPushed = false;
    this.syncHistory();
  }

  private cancelDrag(): void {
    this.sliderDrag = null;
    this.libraryDragKey = null;
    this.root?.classList.remove("sc-library-dragging");
    const session = this.dragSession;
    if (session === null && this.pendingDrag === null) {
      this.clearDropTarget();
      return;
    }
    if (session !== null) {
      session.element.classList.remove("sc-dragging");
      session.element.style.translate = "";
      this.releasePointerCapture(session.element, session.pointerId);
      if (session.undoPushed) {
        const restored = this.undoStack.pop();
        if (restored !== undefined) this.doc = restored;
        this.redoStack = session.redoBackup;
        this.syncHistory();
      }
    }
    this.dragSession = null;
    this.pendingDrag = null;
    this.dragOverlayRoot = null;
    this.dragGhost?.remove();
    this.dragGhost = null;
    this.root?.classList.remove("sc-is-dragging", "sc-is-resizing");
    this.hideGuides();
    this.clearDropTarget();
    if (session !== null && (session.mode === "move" || session.mode === "resize")) {
      this.renderScene();
      this.renderInspectorBody();
      this.renderLayers();
      this.updateStatus();
      this.updateBreadcrumb();
    }
    this.renderSelection();
    this.suppressClick = true;
    window.setTimeout(() => {
      this.suppressClick = false;
    }, 0);
    this.toast(this.t("Перемещение отменено", "Movement cancelled"));
  }

  private setGuide(centerX: number, centerY: number, width: number, height: number, displayWidth: number, displayHeight: number): void {
    const guides = this.guidesEl;
    if (guides === null) return;
    const vertical = guides.querySelector<HTMLElement>(".sc-guide-v");
    const horizontal = guides.querySelector<HTMLElement>(".sc-guide-h");
    if (vertical !== null) {
      const snapX = Math.abs(centerX - displayWidth / 2) < 8;
      vertical.style.display = snapX ? "block" : "none";
      vertical.style.left = `${(displayWidth / 2) * this.zoom}px`;
    }
    if (horizontal !== null) {
      const snapY = Math.abs(centerY - displayHeight / 2) < 8;
      horizontal.style.display = snapY ? "block" : "none";
      horizontal.style.top = `${(displayHeight / 2) * this.zoom}px`;
    }
    void width;
    void height;
  }

  private hideGuides(): void {
    const guides = this.guidesEl;
    if (guides === null) return;
    guides.querySelectorAll<HTMLElement>(".sc-guide").forEach((guide) => {
      guide.style.display = "none";
    });
  }

  // ---------------------------------------------------------------------
  // Drop targets
  // ---------------------------------------------------------------------

  private overlayAncestor(node: ScNode): ScNode | null {
    let current: ScNode | null = node;
    while (current !== null) {
      if (current.type === "launcher" || current.type === "popover") return current;
      current = findParent(this.doc.root, current.id);
    }
    return null;
  }

  private nodeAt(clientX: number, clientY: number): { node: ScNode; element: HTMLElement } | null {
    const scene = this.sceneEl;
    if (scene === null) return null;
    const sceneRect = scene.getBoundingClientRect();
    if (
      clientX < sceneRect.left ||
      clientY < sceneRect.top ||
      clientX > sceneRect.right ||
      clientY > sceneRect.bottom
    ) {
      return null;
    }
    const dragActive = this.dragSession !== null || this.pendingDrag !== null || this.libraryDragKey !== null;
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const hit of stack) {
      if (hit.closest(".sc-canvas-overlay") !== null) continue;
      const inOverlay = hit.closest(".sc-popover-layer") !== null;
      if (dragActive && inOverlay && this.dragOverlayRoot === null) continue;
      const element = hit.closest<HTMLElement>("[data-sc-id]");
      if (element === null) continue;
      const id = element.dataset.scId;
      if (id === undefined) continue;
      const node = findNode(this.doc.root, id);
      if (node === null) continue;
      if (
        this.dragOverlayRoot !== null &&
        !isDescendant(this.doc.root, this.dragOverlayRoot, node.id)
      ) {
        continue;
      }
      return { node, element };
    }
    if (this.dragOverlayRoot !== null) return null;
    const desktop = this.desktopEl;
    if (desktop !== null) {
      const rect = desktop.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return { node: this.doc.root, element: desktop };
      }
    }
    return null;
  }

  private stickyParentTarget(
    dragged: ScNode,
    clientX: number,
    clientY: number,
    hit: { node: ScNode; element: HTMLElement } | null,
    point: DesignPoint,
  ): DropTarget | null {
    const parent = findParent(this.doc.root, dragged.id);
    if (parent === null || parent.type === "desktop" || parent.type === "free") return null;
    if (!canAccept(parent, dragged)) return null;
    const parentElement = this.nodeElement(parent.id);
    if (parentElement === null) return null;
    const rect = parentElement.getBoundingClientRect();
    // Thin bars are only ~13 px tall at fit zoom. A ~26 px magnet keeps a
    // widget drag inside its panel instead of dropping it on the desktop as
    // soon as the pointer leaves the bar by two pixels. Vertical bars use
    // their width as the thickness, not their full height.
    const thickness = this.isHorizontal(parent) ? rect.height : rect.width;
    const tolerance = clampNumber(thickness * 0.9 + 14, 18, 34);
    const near =
      clientX >= rect.left - tolerance &&
      clientX <= rect.right + tolerance &&
      clientY >= rect.top - tolerance &&
      clientY <= rect.bottom + tolerance;
    if (!near) return null;
    const hitNode = hit?.node ?? null;
    if (hitNode !== null && hitNode.type !== "desktop") return null;
    const index = this.indexInContainer(parent, parentElement, clientX, clientY, point);
    return {
      parentId: parent.id,
      index,
      mode: "inside",
      hitId: parent.id,
      rect: this.rectInScene(parentElement),
      horizontal: this.isHorizontal(parent),
      point,
    };
  }

  private dropTargetAt(clientX: number, clientY: number, dragged: ScNode | null): DropTarget | null {
    const scene = this.sceneEl;
    if (scene === null) return null;
    const sceneRect = scene.getBoundingClientRect();
    const point = {
      x: (clientX - sceneRect.left) / this.zoom,
      y: (clientY - sceneRect.top) / this.zoom,
    };
    const hit = this.nodeAt(clientX, clientY);
    if (
      this.dragOverlayRoot !== null &&
      (hit === null || !isDescendant(this.doc.root, this.dragOverlayRoot, hit.node.id))
    ) {
      return null;
    }
    if (dragged !== null) {
      const sticky = this.stickyParentTarget(dragged, clientX, clientY, hit, point);
      if (sticky !== null) return sticky;
    }
    if (hit === null) return null;
    let node = hit.node;
    if (dragged !== null && (node.id === dragged.id || isDescendant(this.doc.root, dragged.id, node.id))) {
      return null;
    }
    if (dragged?.type === "popover") {
      let current: ScNode | null = node;
      while (current !== null) {
        if (current.type === "button") {
          return {
            parentId: current.id,
            index: current.children.length,
            mode: "inside",
            hitId: current.id,
            rect: this.nodeElement(current.id) === null ? this.rectInScene(hit.element) : this.rectInScene(this.nodeElement(current.id) as HTMLElement),
            horizontal: false,
            point,
          };
        }
        current = findParent(this.doc.root, current.id);
      }
      return null;
    }
    let parent: ScNode | null = findParent(this.doc.root, node.id);
    let mode: "inside" | "before" | "after" = "inside";
    let index = node.children.length;
    let horizontal = true;
    let indicatorElement = hit.element;

    if (
      canContain(node) &&
      node.type !== "button" &&
      (dragged === null || canAccept(node, dragged) || node.type === "desktop")
    ) {
      const element = this.nodeElement(node.id);
      if (element !== null) {
        index = this.indexInContainer(node, element, clientX, clientY, point);
        horizontal = this.isHorizontal(node);
        indicatorElement = element;
        if (node.type === "free") return { parentId: node.id, index: node.children.length, mode: "inside", hitId: node.id, rect: this.rectInScene(element), horizontal: false, point };
        if (node.type === "desktop") return { parentId: node.id, index, mode: "inside", hitId: node.id, rect: this.rectInScene(element), horizontal: true, point };
        if (node.type !== "panel" && node.type !== "dock" && node.type !== "row" && node.type !== "column" && node.type !== "grid" && node.type !== "popover") {
          return { parentId: node.id, index, mode: "inside", hitId: node.id, rect: this.rectInScene(element), horizontal, point };
        }
        return { parentId: node.id, index, mode: "inside", hitId: node.id, rect: this.rectInScene(element), horizontal, point };
      }
    }

    while (parent !== null && dragged !== null && !canAccept(parent, dragged)) {
      parent = findParent(this.doc.root, parent.id);
    }
    if (parent === null) parent = this.doc.root;
    if (parent.type === "free") {
      return {
        parentId: parent.id,
        index: parent.children.length,
        mode: "inside",
        hitId: parent.id,
        rect: this.nodeElement(parent.id) === null ? this.rectInScene(hit.element) : this.rectInScene(this.nodeElement(parent.id) as HTMLElement),
        horizontal: false,
        point,
      };
    }
    if (parent.type !== "desktop") {
      const parentElement = this.nodeElement(parent.id);
      if (parentElement !== null) {
        const childIndex = parent.children.findIndex((child) => child.id === node.id);
        if (childIndex >= 0) {
          index = childIndex + (this.isBefore(node, hit.element, clientX, clientY, parent) ? 0 : 1);
          mode = this.isBefore(node, hit.element, clientX, clientY, parent) ? "before" : "after";
          horizontal = this.isHorizontal(parent);
          indicatorElement = hit.element;
        }
      }
    } else {
      index = this.indexInContainer(parent, this.desktopEl ?? hit.element, clientX, clientY, point);
      mode = "inside";
      horizontal = true;
      indicatorElement = this.desktopEl ?? hit.element;
    }
    return {
      parentId: parent.id,
      index,
      mode,
      hitId: node.id,
      rect: this.rectInScene(indicatorElement),
      horizontal,
      point,
    };
  }

  private indexInContainer(
    node: ScNode,
    element: HTMLElement,
    clientX: number,
    clientY: number,
    point: DesignPoint,
  ): number {
    if (node.type === "free" || node.type === "desktop") return node.children.length;
    const children = Array.from(element.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child.dataset.scId !== undefined && !child.classList.contains("sc-popover"),
    );
    if (children.length === 0) return node.children.length;
    if (node.type === "grid") {
      let bestIndex = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let index = 0; index < children.length; index += 1) {
        const child = children[index];
        if (child === undefined) continue;
        const rect = child.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const distance = Math.hypot(clientX - cx, clientY - cy);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      }
      const best = children[bestIndex];
      if (best === undefined) return node.children.length;
      const rect = best.getBoundingClientRect();
      const before =
        Math.abs(clientY - (rect.top + rect.height / 2)) > rect.height * 0.3
          ? clientY < rect.top + rect.height / 2
          : clientX < rect.left + rect.width / 2;
      return bestIndex + (before ? 0 : 1);
    }
    const horizontal = this.isHorizontal(node);
    for (let index = 0; index < children.length; index += 1) {
      const child = children[index];
      if (child === undefined) continue;
      const rect = child.getBoundingClientRect();
      const midpoint = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
      const coordinate = horizontal ? clientX : clientY;
      if (coordinate < midpoint) return index;
    }
    return node.children.length;
    void point;
  }

  private isHorizontal(node: ScNode): boolean {
    if (node.type === "column" || node.type === "popover" || node.type === "launcher" || node.type === "free") return false;
    if (node.type === "panel" || node.type === "dock") {
      const position = String(node.props.position ?? (node.type === "panel" ? "top" : "bottom"));
      return position === "top" || position === "bottom";
    }
    return true;
  }

  private isBefore(
    node: ScNode,
    element: HTMLElement,
    clientX: number,
    clientY: number,
    parent: ScNode,
  ): boolean {
    const rect = element.getBoundingClientRect();
    if (this.isHorizontal(parent)) {
      if (parent.type === "grid") {
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        if (Math.abs(clientY - centerY) > rect.height * 0.3) return clientY < centerY;
        return clientX < centerX;
      }
      return clientX < rect.left + rect.width / 2;
    }
    return clientY < rect.top + rect.height / 2;
  }

  private setDropTarget(target: DropTarget | null): void {
    this.clearDropTarget(false);
    this.dropTarget = target;
    const drop = this.dropEl;
    if (target === null || drop === null) {
      this.updateStatus();
      return;
    }
    drop.classList.add("is-visible");
    drop.dataset.label = this.t("Вставить", "Insert");
    drop.dataset.parent = target.parentId;
    drop.dataset.index = String(target.index);
    drop.dataset.mode = target.mode;
    if (target.mode === "inside") {
      const parentNode = findNode(this.doc.root, target.parentId);
      const parentElement = this.nodeElement(target.parentId);
      const children = parentNode?.type === "desktop" || parentElement === null
        ? []
        : Array.from(parentElement.children).filter(
            (child): child is HTMLElement =>
              child instanceof HTMLElement &&
              child.dataset.scId !== undefined &&
              !child.classList.contains("sc-popover"),
          );
      if (children.length > 0) {
        const after = target.index >= children.length;
        const anchor = children[after ? children.length - 1 : Math.max(0, target.index)];
        if (anchor !== undefined) {
          const rect = this.rectInScene(anchor);
          drop.classList.remove("is-inside");
          if (target.horizontal) {
            const x = (after ? rect.left + rect.width : rect.left) * this.zoom;
            drop.style.left = `${x}px`;
            drop.style.top = `${rect.top * this.zoom}px`;
            drop.style.width = "2px";
            drop.style.height = `${rect.height * this.zoom}px`;
          } else {
            const y = (after ? rect.top + rect.height : rect.top) * this.zoom;
            drop.style.left = `${rect.left * this.zoom}px`;
            drop.style.top = `${y}px`;
            drop.style.width = `${rect.width * this.zoom}px`;
            drop.style.height = "2px";
          }
        }
      } else {
        drop.classList.add("is-inside");
        drop.style.left = `${target.rect.left * this.zoom}px`;
        drop.style.top = `${target.rect.top * this.zoom}px`;
        drop.style.width = `${Math.max(2, target.rect.width * this.zoom)}px`;
        drop.style.height = `${Math.max(2, target.rect.height * this.zoom)}px`;
      }
    } else {
      drop.classList.remove("is-inside");
      if (target.horizontal) {
        const x = (target.mode === "before" ? target.rect.left : target.rect.left + target.rect.width) * this.zoom;
        drop.style.left = `${x}px`;
        drop.style.top = `${target.rect.top * this.zoom}px`;
        drop.style.width = "2px";
        drop.style.height = `${target.rect.height * this.zoom}px`;
      } else {
        const y = (target.mode === "before" ? target.rect.top : target.rect.top + target.rect.height) * this.zoom;
        drop.style.left = `${target.rect.left * this.zoom}px`;
        drop.style.top = `${y}px`;
        drop.style.width = `${target.rect.width * this.zoom}px`;
        drop.style.height = "2px";
      }
    }
    const highlight = target.mode === "inside" ? this.nodeElement(target.parentId) : this.nodeElement(target.hitId);
    if (highlight !== null) {
      this.dropHighlightEl = highlight;
      highlight.classList.add("is-drop-target");
    }
    this.updateStatus();
  }

  private clearDropTarget(update = true): void {
    this.dropHighlightEl?.classList.remove("is-drop-target");
    this.dropHighlightEl = null;
    this.dropTarget = null;
    const drop = this.dropEl;
    if (drop !== null) {
      drop.classList.remove("is-visible", "is-inside");
      drop.style.width = "0px";
      drop.style.height = "0px";
    }
    if (update) this.updateStatus();
  }

  // ---------------------------------------------------------------------
  // Library drag/drop
  // ---------------------------------------------------------------------

  private handleLibraryDragOver(event: DragEvent): void {
    if (this.libraryDragKey === null) return;
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "copy";
    this.root?.classList.add("sc-library-dragging");
    const target = this.dropTargetAt(event.clientX, event.clientY, null);
    this.setDropTarget(target);
  }

  private handleLibraryDragLeave(event: DragEvent): void {
    const related = event.relatedTarget;
    if (related instanceof Node && this.canvasEl?.contains(related) === true) return;
    this.root?.classList.remove("sc-library-dragging");
    this.clearDropTarget();
  }

  private handleLibraryDrop(event: DragEvent): void {
    event.preventDefault();
    this.root?.classList.remove("sc-library-dragging");
    const key =
      event.dataTransfer?.getData("text/x-domicile-shell") ||
      this.libraryDragKey ||
      "";
    const scene = this.sceneEl;
    const point =
      scene === null
        ? null
        : {
            x: (event.clientX - scene.getBoundingClientRect().left) / this.zoom,
            y: (event.clientY - scene.getBoundingClientRect().top) / this.zoom,
          };
    const target = this.dropTargetAt(event.clientX, event.clientY, null);
    this.clearDropTarget();
    this.libraryDragKey = null;
    if (key === "") return;
    this.addLibraryItem(key, target, point);
  }

  // ---------------------------------------------------------------------
  // History, persistence and utilities
  // ---------------------------------------------------------------------

  private pushUndo(snapshot?: ScDoc): void {
    this.mutated = true;
    this.undoStack.push(snapshot ?? cloneNode(this.doc));
    if (this.undoStack.length > 80) this.undoStack.splice(0, this.undoStack.length - 80);
    this.redoStack = [];
    this.syncHistory();
  }

  private undo(): void {
    const previous = this.undoStack.pop();
    if (previous === undefined) return;
    this.redoStack.push(cloneNode(this.doc));
    this.doc = previous;
    this.selectedId = this.selectedId !== null && findNode(this.doc.root, this.selectedId) !== null ? this.selectedId : null;
    this.pruneOpenPopovers();
    this.renderAll();
    this.saveNow();
    this.toast(this.t("Отменено", "Undone"));
  }

  private redo(): void {
    const next = this.redoStack.pop();
    if (next === undefined) return;
    this.undoStack.push(cloneNode(this.doc));
    this.doc = next;
    this.selectedId = this.selectedId !== null && findNode(this.doc.root, this.selectedId) !== null ? this.selectedId : null;
    this.pruneOpenPopovers();
    this.renderAll();
    this.saveNow();
    this.toast(this.t("Повторено", "Redone"));
  }

  private syncHistory(): void {
    if (this.undoBtn !== null) this.undoBtn.disabled = this.undoStack.length === 0;
    if (this.redoBtn !== null) this.redoBtn.disabled = this.redoStack.length === 0;
  }

  private applyOutputToDoc(doc: ScDoc): ScDoc {
    if (this.target !== "shell" || this.outputKey === "") {
      delete doc.output;
      return doc;
    }
    doc.output = this.outputKey;
    const display = this.outputs.find((entry) => entry.name === this.outputKey);
    if (display !== undefined) {
      doc.display = {
        width: Math.max(320, Math.round(display.width)),
        height: Math.max(240, Math.round(display.height)),
        name: display.name,
      };
    }
    return doc;
  }

  private readDoc(): ScDoc {
    if (this.target === "lock") {
      const backupKey = LOCK_BACKUP_KEY;
      try {
        const raw = localStorage.getItem(LOCK_STORAGE_KEY);
        if (raw !== null) {
          const parsed = parseDoc(JSON.parse(raw) as unknown);
          if (parsed !== null && parsed.screen === "lock") {
            parsed.lock = { ...DEFAULT_LOCK_SETTINGS, ...parsed.lock };
            return parsed;
          }
          try {
            localStorage.setItem(backupKey, raw);
          } catch {
            // The backup is best effort; the builder still works.
          }
          this.loadedFallback = true;
        }
      } catch {
        this.loadedFallback = true;
      }
      return createLockTemplateDoc(this.lockTemplateKey);
    }
    if (this.outputKey !== "") {
      const saved = this.outputDocs.get(this.outputKey);
      if (saved !== undefined) {
        return this.applyOutputToDoc(cloneNode(saved));
      }
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw !== null) {
        const parsed = parseDoc(JSON.parse(raw) as unknown);
        if (parsed !== null && parsed.screen !== "lock") {
          if (
            this.outputKey !== "" &&
            parsed.output !== undefined &&
            parsed.output !== this.outputKey
          ) {
            // A draft saved for another output must not leak onto this one.
            return this.applyOutputToDoc(createDefaultDoc());
          }
          return this.applyOutputToDoc(parsed);
        }
        try {
          localStorage.setItem(BACKUP_KEY, raw);
        } catch {
          // The backup is best effort; the builder still works.
        }
        this.loadedFallback = true;
      }
    } catch {
      this.loadedFallback = true;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw !== null) localStorage.setItem(BACKUP_KEY, raw);
      } catch {
        // Ignore storage failures here; saveNow reports them.
      }
    }
    return this.applyOutputToDoc(createDefaultDoc());
  }

  private saveNow(): boolean {
    if (this.loadedFallback && !this.mutated) return false;
    if (!this.mutated) return true;
    try {
      if (this.target === "lock") {
        localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(this.doc));
        return true;
      }
      if (this.outputKey !== "") {
        this.doc.output = this.outputKey;
        this.outputDocs.set(this.outputKey, cloneNode(this.doc));
        if (this.outputDocs.size > 16) {
          const oldest = this.outputDocs.keys().next().value;
          if (oldest !== undefined) this.outputDocs.delete(oldest);
        }
        if (!this.writeOutputDocs()) {
          this.toast(this.t("Не удалось сохранить макет экрана", "Could not save the display layout"));
          return false;
        }
        return true;
      }
      delete this.doc.output;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.doc));
      return true;
    } catch {
      this.toast(this.t("Не удалось сохранить макет", "Could not save the layout"));
      return false;
    }
  }

  private flushSave(): boolean {
    if (this.saveTimer !== 0) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = 0;
    }
    if (this.active) return this.saveNow();
    return true;
  }

  private scheduleSave(): void {
    if (this.saveTimer !== 0) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = 0;
      this.saveNow();
    }, 350);
  }

  private manualSave(): void {
    if (this.loadedFallback && !this.mutated) {
      this.toast(this.t(
        "Сохранённый черновик не удалось прочитать. Он сохранён как резервная копия.",
        "The saved draft could not be read. A backup copy was kept.",
      ));
      return;
    }
    if (this.flushSave()) this.toast(this.t("Макет сохранён локально", "Layout saved locally"));
  }

  private readPrefs(): void {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw === null) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.showGrid === "boolean") this.showGrid = parsed.showGrid;
      if (typeof parsed.snap === "boolean") this.snap = parsed.snap;
      if (typeof parsed.showPopovers === "boolean") this.showPopovers = parsed.showPopovers;
      if (typeof parsed.theme === "string") {
        // Old versions stored a manual constructor theme. It is intentionally
        // ignored now: the chrome follows the live system theme.
      }
      if (typeof parsed.templateKey === "string") this.templateKey = parsed.templateKey.slice(0, 40);
      if (typeof parsed.shellTemplateKey === "string") this.shellTemplateKey = parsed.shellTemplateKey.slice(0, 40);
      if (typeof parsed.lockTemplateKey === "string") this.lockTemplateKey = parsed.lockTemplateKey.slice(0, 40);
      if (typeof parsed.output === "string") this.outputKey = parsed.output.slice(0, 120);
      if (typeof parsed.layoutId === "string") this.layoutId = parsed.layoutId.slice(0, 80);
    } catch {
      // Preferences are optional.
    }
  }

  private writePrefs(): void {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          showGrid: this.showGrid,
          snap: this.snap,
          showPopovers: this.showPopovers,
          templateKey: this.templateKey,
          shellTemplateKey: this.shellTemplateKey,
          lockTemplateKey: this.lockTemplateKey,
          output: this.outputKey,
          layoutId: this.layoutId,
        }),
      );
    } catch {
      // Preferences are optional.
    }
  }

  private async importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined) return;
    if (file.size > 2_000_000) {
      this.toast(this.t("Файл макета слишком большой", "The layout file is too large"));
      return;
    }
    const session = this.sessionToken;
    try {
      const raw = await file.text();
      if (!this.active || session !== this.sessionToken) return;
      const doc = sanitiseDoc(JSON.parse(raw) as unknown);
      if (doc === null) {
        this.toast(this.t("Некорректный файл макета", "Invalid layout file"));
        return;
      }
      const docTarget = doc.screen === "lock" ? "lock" : "shell";
      if (docTarget !== this.target) {
        this.toast(
          this.t(
            "Этот макет относится к другому экрану. Переключите «Оболочка / Блокировка» и повторите импорт.",
            "This layout belongs to a different screen. Switch Shell / Lock and import again.",
          ),
        );
        return;
      }
      if (
        this.doc.root.children.length > 0 &&
        !window.confirm(
          this.t(
            "Импорт заменит текущий черновик. Продолжить?",
            "Import will replace the current draft. Continue?",
          ),
        )
      ) {
        return;
      }
      try {
        localStorage.setItem(
          this.target === "lock" ? LOCK_BACKUP_KEY : BACKUP_KEY,
          JSON.stringify(this.doc),
        );
      } catch {
        // The in-memory undo entry is still available.
      }
      this.pushUndo();
      this.doc = doc;
      if (this.doc.screen === "lock") this.doc.lock = { ...DEFAULT_LOCK_SETTINGS, ...(this.doc.lock ?? {}) };
      else this.applyOutputToDoc(this.doc);
      this.loadedFallback = false;
      this.closeLauncherPreview();
      this.selectedId = null;
      this.openPopovers.clear();
      this.openLaunchers.clear();
      this.collapsedLayers.clear();
      walkNodes(this.doc.root, (node) => {
        if (node.type === "popover") this.collapsedLayers.add(node.id);
      });
      this.renderAll();
      this.fit();
      this.saveNow();
      this.toast(this.t("Макет загружен", "Layout loaded"));
    } catch {
      this.toast(this.t("Не удалось прочитать файл", "Could not read the file"));
    }
  }

  private exportDoc(): void {
    const blob = new Blob([serialiseDoc(this.doc)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = this.target === "lock" ? "infinityos-lock-theme.json" : "infinityos-shell-layout.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    this.toast(this.t("JSON-макет скачан", "Layout JSON downloaded"));
  }

  private toast(message: string): void {
    const element = this.toastEl;
    if (element === null) {
      this.notify?.(message);
      return;
    }
    element.textContent = message;
    element.classList.add("is-visible");
    if (this.toastTimer !== 0) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = 0;
      element.classList.remove("is-visible");
    }, 2200);
  }

  private startClock(): void {
    this.stopClock();
    this.clockTimer = window.setInterval(() => {
      const scene = this.sceneEl;
      if (scene === null) return;
      scene.querySelectorAll<HTMLElement>("[data-sc-bind='clock']").forEach((element) => {
        const label = element.querySelector<HTMLElement>(".sc-label-text");
        if (label !== null) label.textContent = this.clockText();
        else element.textContent = this.clockText();
      });
      scene.querySelectorAll<HTMLElement>("[data-sc-bind='date']").forEach((element) => {
        const label = element.querySelector<HTMLElement>(".sc-label-text");
        if (label !== null) label.textContent = this.dateText();
        else element.textContent = this.dateText();
      });
    }, 1000);
  }

  private stopClock(): void {
    if (this.clockTimer !== 0) {
      window.clearInterval(this.clockTimer);
      this.clockTimer = 0;
    }
  }

  private clockText(): string {
    const locale = this.language() === "ru" ? "ru-RU" : "en-US";
    try {
      return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date());
    } catch {
      return "12:30";
    }
  }

  private dateText(): string {
    const locale = this.language() === "ru" ? "ru-RU" : "en-US";
    try {
      return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "long" }).format(new Date());
    } catch {
      return this.t("Пн, 30 ноября", "Mon, 30 November");
    }
  }

  private handleKey(event: KeyboardEvent): void {
    const consume = (): void => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (this.codeOpen) {
      if (event.key === "Escape") {
        consume();
        this.closeCodeMode();
      }
      return;
    }
    // A launcher preview owns the keyboard while it is open. Do not let
    // Delete/Ctrl+Z/arrow keys mutate the shell behind the modal.
    if (this.launcherOpen) {
      if (event.key === "Escape") {
        consume();
        this.closeLauncherPreview();
      }
      return;
    }
    if (event.key === "Escape" && (this.dragSession !== null || this.pendingDrag !== null)) {
      consume();
      this.cancelDrag();
      return;
    }
    if (event.key === "Tab") {
      const root = this.root;
      if (root !== null) {
        const focusables = Array.from(
          root.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => element.offsetParent !== null && !element.classList.contains("sc-file"));
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (first !== undefined && last !== undefined) {
          if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
            return;
          }
          if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
            return;
          }
        }
      }
    }
    if (mod && (event.code === "KeyS" || key === "s")) {
      consume();
      this.manualSave();
      return;
    }
    if (event.key === "Escape") {
      if (this.openPopovers.size > 0 || this.openLaunchers.size > 0) {
        consume();
        this.closeAllPopovers();
        return;
      }
      if (this.interact) {
        consume();
        this.interact = false;
        this.applyViewClasses();
        this.renderScene();
        return;
      }
      if (this.selectedId !== null) {
        consume();
        this.select(null);
        return;
      }
      consume();
      this.close();
      return;
    }
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.closest("input, textarea, select, [contenteditable='true']") !== null ||
        target.classList.contains("sc-search"))
    ) {
      return;
    }
    const activeElement = document.activeElement;
    const chromeFocused =
      activeElement instanceof HTMLElement &&
      activeElement.closest("button, a, select, input, textarea, [role='button']") !== null;
    if (
      chromeFocused &&
      (event.key === "Delete" ||
        event.key === "Backspace" ||
        event.key === "ArrowLeft" ||
        event.key === "ArrowRight" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown")
    ) {
      return;
    }
    if (!mod && (event.key === "Delete" || event.key === "Backspace")) {
      consume();
      this.deleteSelected();
      return;
    }
    if (mod && (event.code === "KeyZ" || key === "z")) {
      consume();
      if (event.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (mod && (event.code === "KeyY" || key === "y")) {
      consume();
      this.redo();
      return;
    }
    if (mod && (event.code === "KeyD" || key === "d")) {
      consume();
      this.duplicateSelected();
      return;
    }
    if (mod && (event.code === "KeyC" || key === "c")) {
      consume();
      this.copySelected();
      return;
    }
    if (mod && (event.code === "KeyV" || key === "v")) {
      consume();
      this.pasteClipboard();
      return;
    }
    if (!mod && (event.code === "KeyF" || key === "f")) {
      consume();
      this.toggleFocus();
      return;
    }
    if (event.key.startsWith("Arrow") && this.selectedId !== null) {
      const step = event.shiftKey ? 10 : 1;
      consume();
      if (event.key === "ArrowLeft") this.nudgeSelected(-step, 0);
      else if (event.key === "ArrowRight") this.nudgeSelected(step, 0);
      else if (event.key === "ArrowUp") this.nudgeSelected(0, -step);
      else if (event.key === "ArrowDown") this.nudgeSelected(0, step);
    }
  }

  private refreshPopovers(): void {
    const layer = this.popoverLayer;
    if (layer === null) return;
    layer.replaceChildren();
    walkNodes(this.doc.root, (node) => {
      if (node.type === "desktop") return;
      for (const child of node.children) {
        if (child.type === "launcher") {
          if (!this.shouldShowLauncher(node, child)) continue;
          if (!this.shouldRender(child)) continue;
          const element = this.renderNode(child, node);
          element.classList.add("sc-launcher-float");
          element.dataset.launcherFor = node.id;
          layer.append(element);
          continue;
        }
        if (child.type !== "popover") continue;
        if (!this.shouldShowPopover(node, child)) continue;
        if (!this.shouldRender(child)) continue;
        const element = this.renderNode(child, node);
        element.classList.add("sc-popover-float");
        element.classList.toggle(
          "is-frozen",
          !this.interact && (this.openPopovers.has(child.id) || this.openPopovers.has(node.id) || this.showPopovers),
        );
        element.dataset.popoverFor = node.id;
        layer.append(element);
      }
    });
    this.layoutPopovers();
    this.renderSelection();
  }

  private shouldShowLauncher(parent: ScNode, launcher: ScNode): boolean {
    if (launcher.hidden) return false;
    if (this.interact && (!this.shouldRender(parent) || !this.conditionVisible(parent))) return false;
    if (this.interact) {
      return this.openLaunchers.has(launcher.id) || this.openLaunchers.has(parent.id);
    }
    if (this.openLaunchers.has(launcher.id)) return true;
    if (this.selectedId === parent.id || this.selectedId === launcher.id) return true;
    if (this.selectedId === null) return false;
    return nodePath(this.doc.root, this.selectedId).some((entry) => entry.id === launcher.id);
  }

  private shouldShowPopover(parent: ScNode, popover: ScNode): boolean {
    if (popover.hidden) return false;
    if (this.interact && (!this.shouldRender(parent) || !this.conditionVisible(parent))) return false;
    if (this.interact) {
      return this.openPopovers.has(popover.id) || this.openPopovers.has(parent.id);
    }
    if (this.openPopovers.has(popover.id) || this.showPopovers) return true;
    if (this.selectedId === parent.id || this.selectedId === popover.id) return true;
    if (this.selectedId === null) return false;
    return nodePath(this.doc.root, this.selectedId).some((entry) => entry.id === popover.id);
  }

  private layoutPopovers(): void {
    const layer = this.popoverLayer;
    const scene = this.sceneEl;
    if (layer === null || scene === null) return;
    const sceneRect = scene.getBoundingClientRect();
    const display = this.doc.display;
    for (const element of layer.querySelectorAll<HTMLElement>(".sc-popover-float")) {
      const parentId = element.dataset.popoverFor;
      if (parentId === undefined) continue;
      const parentElement = this.nodeElement(parentId);
      if (parentElement === null) continue;
      const node = findNode(this.doc.root, element.dataset.scId ?? "");
      if (node === null) continue;
      const parentRect = parentElement.getBoundingClientRect();
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const parentLeft = (parentRect.left - sceneRect.left) / this.zoom;
      const parentTop = (parentRect.top - sceneRect.top) / this.zoom;
      const parentWidth = parentRect.width / this.zoom;
      const parentHeight = parentRect.height / this.zoom;
      let placement = String(node.props.placement ?? "bottom");
      const offset = Number(node.props.offset ?? 8);
      const place = (): { left: number; top: number } => {
        switch (placement) {
          case "top":
            return { left: parentLeft + parentWidth / 2 - width / 2, top: parentTop - height - offset };
          case "left":
            return { left: parentLeft - width - offset, top: parentTop + parentHeight / 2 - height / 2 };
          case "right":
            return { left: parentLeft + parentWidth + offset, top: parentTop + parentHeight / 2 - height / 2 };
          case "center":
            return { left: parentLeft + parentWidth / 2 - width / 2, top: parentTop + parentHeight / 2 - height / 2 };
          default:
            return { left: parentLeft + parentWidth / 2 - width / 2, top: parentTop + parentHeight + offset };
        }
      };
      let position = place();
      if (placement === "bottom" && position.top + height > display.height - 8) {
        placement = "top";
        position = place();
      } else if (placement === "top" && position.top < 8) {
        placement = "bottom";
        position = place();
      } else if (placement === "right" && position.left + width > display.width - 8) {
        placement = "left";
        position = place();
      } else if (placement === "left" && position.left < 8) {
        placement = "right";
        position = place();
      }
      const left = clampNumber(position.left, 8, Math.max(8, display.width - width - 8));
      const top = clampNumber(position.top, 8, Math.max(8, display.height - height - 8));
      element.style.left = `${Math.round(left)}px`;
      element.style.top = `${Math.round(top)}px`;
      element.dataset.placement = placement;
    }
  }
}
