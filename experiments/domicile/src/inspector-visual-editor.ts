/**
 * Maximized visual interface editor for the Domicile inspector.
 *
 * Owns the canvas workspace overlay (tool rail, zoom/pan, grid/snap, draw
 * tools, image/SVG import, file drop/paste), the custom-layer interaction
 * loop (move/resize/rotate/marquee/vertex editing, snapping guides), the
 * custom-layer undo/redo stack and the Design tab panel renderer.
 *
 * Live shell elements are manipulated through the ShellInspector bridge so
 * they share its selector/rule store, draft style and undo snapshots.
 */

import { h, icon } from "./dom";
import {
  RESIZE_HANDLES,
  angleDeltaDeg,
  clampNumber,
  defaultTransform,
  normalizeRect,
  pointerAngleDeg,
  pointsToAttr,
  regularPolygonPoints,
  resizeRect,
  ringPoints,
  roundNumber,
  snapAngleDeg,
  snapRect,
  snapResizeRect,
  starPoints,
  worldDeltaToLocal,
  type Point,
  type Rect,
  type ResizeHandle,
  type TransformState,
} from "./inspector-geometry";
import {
  MAX_SVG_LENGTH,
  importImageFile,
  sanitizeColor,
  sanitizeCssValue,
  sanitizeDataUrl,
  sanitizePathData,
  sanitizePoints,
  sanitizeSvg,
  sanitizeText,
} from "./inspector-sanitize";
import {
  DEFAULT_POINT_SIZE,
  EditorHistory,
  addLayer,
  addLayerVertex,
  cloneEditorDocument,
  cloneLayer,
  createEditorLayer,
  deleteLayerVertex,
  docWithLayers,
  duplicateLayers,
  emptyEditorDocument,
  exportEditorProject,
  findLayer,
  getEditorScope,
  groupLayers,
  isPointLayer,
  layerRect,
  layerTransform,
  layersInGroup,
  mergeLayerPatch,
  minVertexCount,
  newGroupId,
  newLayerId,
  normalisePointSizes,
  parseEditorProject,
  readEditorDocument,
  removeLayers,
  reorderLayers,
  replaceLayer,
  resizeLayer,
  setEllipseShape,
  setLayerZ,
  setPolygonShape,
  setStarShape,
  syncLayerToHostRect,
  ungroupLayers,
  updateLayerVertex,
  updateLayerPointSize,
  writeEditorDocument,
  type EditorDocument,
  type EditorHostBinding,
  type EditorLayer,
  type EditorLayerBand,
  type EditorLayerKind,
  type EditorSnapshot,
  type EditorProjectParseResult,
  type ReorderAction,
} from "./inspector-editor-model";
import {
  ensureEditorHosts,
  renderEditorLayers,
  updateEditorLayerElement,
} from "./inspector-editor-runtime";
import {
  renderDesignPanel,
  type DesignPanelHost,
  type DesignSubTab,
  type EditorTool,
  type LayerResizePatch,
  type ShellSurfaceItem,
} from "./inspector-design-panel";
import "./inspector-visual.css";

export type VisualEditorBridge = {
  host: HTMLElement;
  language: () => "ru" | "en";
  notify: (message: string) => void;
  selectedElement: () => HTMLElement | null;
  selectElement: (element: HTMLElement) => void;
  clearElementSelection: () => void;
  isInspecting: () => boolean;
  pushUndo: () => void;
  setElementStyle: (property: string, value: string) => void;
  getElementStyle: (property: string) => string;
  getElementTransform: () => TransformState;
  setElementTransform: (state: TransformState) => void;
  saveElement: (silent?: boolean) => void;
  resetElement: () => void;
  resetDesign: () => void;
  toggleElementHidden: (hidden: boolean) => void;
  isElementHidden: () => boolean;
  toggleHiddenForElement: (element: HTMLElement) => void;
  showDesignTab: () => void;
  refreshInspector: () => void;
  setCustomSelectionActive: (active: boolean) => void;
  syncWorkspaceState: () => void;
  exportRules: () => unknown;
  importRules: (raw: unknown, mode: "replace" | "merge") => boolean;
  nudgeElement: (dx: number, dy: number) => void;
  selectorForElement: (element: HTMLElement) => string;
};

type DrawKind = "panel" | "rect" | "ellipse" | "line" | "arrow" | "polygon" | "star" | "text" | "freeform";

type SnapAwareInteraction = {
  guidesX: number[];
  guidesY: number[];
  snapTargets: Rect[];
  viewport: { width: number; height: number };
};

type Interaction =
  | ({
      type: "move";
      startWorld: Point;
      baseDoc: EditorDocument;
      ids: string[];
      clickId: string;
      origin: EditorSnapshot;
      moved: boolean;
      recorded: boolean;
    } & SnapAwareInteraction)
  | ({
      type: "resize";
      handle: ResizeHandle;
      startClient: Point;
      layerId: string;
      baseLayer: EditorLayer;
      origin: EditorSnapshot;
      recorded: boolean;
      moved: boolean;
    } & SnapAwareInteraction)
  | ({
      type: "rotate";
      layerId: string;
      baseLayer: EditorLayer;
      origin: EditorSnapshot;
      recorded: boolean;
      moved: boolean;
      center: Point;
      startAngle: number;
    })
  | ({
      type: "vertex";
      layerId: string;
      index: number;
      startClient: Point;
      baseLayer: EditorLayer;
      origin: EditorSnapshot;
      recorded: boolean;
      moved: boolean;
    })
  | {
      type: "marquee";
      startWorld: Point;
      currentWorld: Point;
      additive: boolean;
      baseSelection: string[];
    }
  | {
      type: "draw";
      kind: DrawKind;
      startWorld: Point;
      currentWorld: Point;
      points: Point[];
      origin: EditorSnapshot;
      shift: boolean;
    }
  | { type: "pan"; startClient: Point; basePanX: number; basePanY: number };

const SNAP_TYPES = new Set<string>(["move", "resize"]);

const isSnapInteraction = (interaction: Interaction): interaction is Extract<Interaction, { type: "move" | "resize" }> =>
  SNAP_TYPES.has(interaction.type);

const TOOL_META: Record<
  EditorTool,
  { ru: string; en: string; hintRu: string; hintEn: string; shortcut: string; group: "select" | "shapes" }
> = {
  select: {
    ru: "Выбор",
    en: "Select",
    hintRu: "Клик — выбрать, тяните слой или элемент · Shift — добавить",
    hintEn: "Click to select, drag a layer or element · Shift adds",
    shortcut: "V",
    group: "select",
  },
  marquee: {
    ru: "Рамка выделения",
    en: "Marquee",
    hintRu: "Обведите несколько слоёв пунктирной рамкой",
    hintEn: "Drag a box to select several layers",
    shortcut: "M",
    group: "select",
  },
  vertex: {
    ru: "Точки",
    en: "Vertices",
    hintRu: "Кликайте по холсту или зафиксированной поверхности, чтобы ставить точки; клик по точке открывает её параметры",
    hintEn: "Click the canvas or pinned surface to place points; click a point to edit its parameters",
    shortcut: "A",
    group: "select",
  },
  hand: {
    ru: "Панорама",
    en: "Pan",
    hintRu: "Тяните холст, чтобы перемещаться · Ctrl+колесо — масштаб",
    hintEn: "Drag the canvas to pan · Ctrl+wheel to zoom",
    shortcut: "H",
    group: "select",
  },
  panel: {
    ru: "Панель",
    en: "Panel",
    hintRu: "Нарисуйте панель со скруглением и стеклянным фоном",
    hintEn: "Draw a rounded glass panel",
    shortcut: "P",
    group: "shapes",
  },
  rect: {
    ru: "Прямоугольник",
    en: "Rectangle",
    hintRu: "Нарисуйте прямоугольник; Shift — квадрат",
    hintEn: "Draw a rectangle; Shift makes a square",
    shortcut: "R",
    group: "shapes",
  },
  ellipse: {
    ru: "Эллипс",
    en: "Ellipse",
    hintRu: "Нарисуйте эллипс; Shift — круг",
    hintEn: "Draw an ellipse; Shift makes a circle",
    shortcut: "O",
    group: "shapes",
  },
  line: {
    ru: "Линия",
    en: "Line",
    hintRu: "Проведите линию; Shift — угол кратен 45°",
    hintEn: "Draw a line; Shift snaps to 45°",
    shortcut: "L",
    group: "shapes",
  },
  arrow: {
    ru: "Стрелка",
    en: "Arrow",
    hintRu: "Проведите стрелку; Shift — угол кратен 45°",
    hintEn: "Draw an arrow; Shift snaps to 45°",
    shortcut: "E",
    group: "shapes",
  },
  polygon: {
    ru: "Многоугольник",
    en: "Polygon",
    hintRu: "Нарисуйте правильный многоугольник с выбранным числом сторон",
    hintEn: "Draw a regular polygon with the chosen side count",
    shortcut: "G",
    group: "shapes",
  },
  star: {
    ru: "Звезда",
    en: "Star",
    hintRu: "Нарисуйте звезду с выбранным числом лучей и внутренним радиусом",
    hintEn: "Draw a star with the chosen point count and inner ratio",
    shortcut: "S",
    group: "shapes",
  },
  text: {
    ru: "Текст",
    en: "Text",
    hintRu: "Щёлкните на холсте, чтобы поставить текстовую подпись",
    hintEn: "Click on the canvas to place a text label",
    shortcut: "T",
    group: "shapes",
  },
  freeform: {
    ru: "Свободная форма",
    en: "Freeform",
    hintRu: "Нарисуйте контур от руки — он станет редактируемым полигоном",
    hintEn: "Draw a freehand contour — it becomes an editable polygon",
    shortcut: "F",
    group: "shapes",
  },
};

const SHAPE_TOOLS: readonly DrawKind[] = [
  "panel",
  "rect",
  "ellipse",
  "line",
  "arrow",
  "polygon",
  "star",
  "text",
  "freeform",
];

const isDrawTool = (tool: EditorTool): tool is DrawKind =>
  (SHAPE_TOOLS as readonly string[]).includes(tool);

const RAIL_ICONS: Record<string, string> = {
  select:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m4 3 7 18 2.5-7.5L21 11 4 3Z"/></svg>',
  marquee:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="4 3"/></svg>',
  vertex:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18 9 7l6 9 4-7"/><circle cx="5" cy="18" r="2" fill="currentColor" stroke="none"/><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="16" r="2" fill="currentColor" stroke="none"/><circle cx="19" cy="9" r="2" fill="currentColor" stroke="none"/></svg>',
  hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>',
  panel:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="4"/><path d="M3 9h18"/></svg>',
  rect: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="5" width="16" height="14" rx="1.5"/></svg>',
  ellipse:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="12" rx="9" ry="7"/></svg>',
  line: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20 20 4"/></svg>',
  arrow:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20 20 4M20 4h-7M20 4v7"/></svg>',
  polygon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 3 8 6-3 11H7L4 9l8-6Z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>',
  text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5h14M12 5v14M9 19h6"/></svg>',
  freeform:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17c3-8 6-10 8-6s5 5 8-3"/></svg>',
  image:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>',
  svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 15 3-4 3 3 2-2 3 4"/></svg>',
  path: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 18c4-12 12 6 16-10"/><circle cx="4" cy="18" r="1.5" fill="currentColor"/><circle cx="20" cy="8" r="1.5" fill="currentColor"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  snap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3H6Z"/></svg>',
  fit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

const DEFAULT_DRAW_SIZE: Record<DrawKind, { width: number; height: number }> = {
  panel: { width: 320, height: 180 },
  rect: { width: 180, height: 120 },
  ellipse: { width: 160, height: 160 },
  line: { width: 220, height: 80 },
  arrow: { width: 220, height: 80 },
  polygon: { width: 160, height: 160 },
  star: { width: 180, height: 180 },
  text: { width: 220, height: 60 },
  freeform: { width: 180, height: 140 },
};

const SURFACE_DEFS: readonly { selector: string; ru: string; en: string }[] = [
  { selector: ".panel", ru: "Панель", en: "Panel" },
  { selector: ".dock", ru: "Док", en: "Dock" },
  { selector: ".window", ru: "Окно", en: "Window" },
  { selector: ".window .titlebar", ru: "Заголовок окна", en: "Window titlebar" },
  { selector: ".window-surface", ru: "Рамка окна", en: "Window frame" },
  { selector: ".window-content, .window-body", ru: "Содержимое окна", en: "Window content" },
  { selector: ".launcher-window, .launcher", ru: "Лаунчер", en: "Launcher" },
  { selector: ".launcher-results, .launcher-classic-side", ru: "Содержимое лаунчера", en: "Launcher content" },
  { selector: ".popover, .popover-layer > *", ru: "Поповер", en: "Popover" },
  { selector: ".battery-popover, .calendar, .notifications-content", ru: "Панель поповера", en: "Popover panel" },
  { selector: ".context-menu, .menu", ru: "Меню", en: "Menu" },
  { selector: ".toast, .notification-card, .notification", ru: "Уведомление", en: "Notification" },
  { selector: ".desktop-icons-layer", ru: "Значки рабочего стола", en: "Desktop icons" },
  { selector: ".widget-layer > *", ru: "Виджет", en: "Widget" },
  { selector: ".lock-screen, .lock-v2, .lock-layer", ru: "Экран блокировки", en: "Lock screen" },
  { selector: ".modal, .modal-backdrop, .portal-dialog", ru: "Модальное окно", en: "Modal" },
  { selector: ".quick-settings, .control-center, .shell-panel, .control-content", ru: "Быстрые настройки", en: "Quick settings" },
];

const RAIL_OWN_UI = "input, select, textarea, button, a, [contenteditable='true']";

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, textarea, select, [contenteditable='true']") !== null) return true;
  const editable = target.closest("[contenteditable]");
  return editable !== null && editable.getAttribute("contenteditable") !== "false";
};

export class VisualEditorController implements DesignPanelHost {
  private readonly bridge: VisualEditorBridge;
  private doc: EditorDocument;
  private active = false;
  private tool: EditorTool = "select";
  private subTab: DesignSubTab = "layers";
  private selection: string[] = [];
  private vertexIndex: number | null = null;
  private vertexLayerId: string | null = null;
  private hoverLayerId: string | null = null;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private history = new EditorHistory<EditorSnapshot>(80);
  private interaction: Interaction | null = null;
  private spaceDown = false;
  private clipboardLayers: EditorLayer[] = [];
  private vertexClipboard: Point[] = [];
  private starCount = 5;
  private starInner = 0.45;
  private polygonSides = 6;
  private newBand: EditorLayerBand = "above";
  private storageWarned = false;
  private workspace: HTMLElement | null = null;
  private railButtons = new Map<EditorTool, HTMLButtonElement>();
  private actionButtons = new Map<string, HTMLButtonElement>();
  private toolName: HTMLElement | null = null;
  private toolHint: HTMLElement | null = null;
  private zoomLabel: HTMLButtonElement | null = null;
  private optionsSlot: HTMLElement | null = null;
  private undoButton: HTMLButtonElement | null = null;
  private redoButton: HTMLButtonElement | null = null;
  private gridButton: HTMLButtonElement | null = null;
  private snapButton: HTMLButtonElement | null = null;
  private rasterInput: HTMLInputElement | null = null;
  private svgInput: HTMLInputElement | null = null;
  private projectInput: HTMLInputElement | null = null;
  private pendingReplaceId: string | null = null;
  private lastPointerHandled = false;
  private hostSurfaceElement: HTMLElement | null = null;
  private hostLabelValue = "";
  private hostPinned = false;
  private hostPointCountValue = 8;
  private hostPlacement: { kind: "points" | "polygon"; target: number; layerId: string | null } | null = null;
  private hostBar: HTMLElement | null = null;
  private hostBarStatus: HTMLElement | null = null;
  private hostBarPin: HTMLButtonElement | null = null;
  private hostBarCount: HTMLInputElement | null = null;
  private hostBarPoints: HTMLButtonElement | null = null;
  private hostBarContour: HTMLButtonElement | null = null;
  private hostBarPlace: HTMLButtonElement | null = null;
  private pointPanel: HTMLElement | null = null;
  private pointPanelLayerId: string | null = null;
  private pointPanelIndex: number | null = null;
  private pointPanelTitle: HTMLElement | null = null;
  private pointPanelX: HTMLInputElement | null = null;
  private pointPanelY: HTMLInputElement | null = null;
  private pointPanelSize: HTMLInputElement | null = null;
  private pointPanelPrev: HTMLButtonElement | null = null;
  private pointPanelNext: HTMLButtonElement | null = null;
  private pointPanelDelete: HTMLButtonElement | null = null;

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    this.handleInteractionMove(event);
  };

  private readonly onWindowPointerUp = (event: PointerEvent): void => {
    this.handleInteractionUp(event);
  };

  private readonly onWindowPointerCancel = (event: PointerEvent): void => {
    this.cancelInteraction(true);
    void event;
  };

  private readonly onExternalDesignReset = (): void => {
    this.resetWorkspaceToDefaults(false);
  };

  private readonly onWindowKeyUp = (event: KeyboardEvent): void => {
    if (event.code === "Space") {
      this.spaceDown = false;
      this.workspace?.classList.remove("is-space");
    }
  };

  private readonly onWindowWheel = (event: WheelEvent): void => {
    if (!this.active) return;
    const target = event.target;
    if (target instanceof Element && target.closest(".shell-inspector, input, select, textarea") !== null) {
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0015);
      this.applyZoom(this.zoom * factor, { x: event.clientX, y: event.clientY });
      return;
    }
    if (this.tool === "hand" || this.spaceDown) {
      event.preventDefault();
      this.panX -= event.deltaX;
      this.panY -= event.deltaY;
      this.renderStage();
      this.updateWorkspaceChrome();
    }
  };

  private readonly onWindowDragOver = (event: DragEvent): void => {
    if (!this.active) return;
    const types = event.dataTransfer?.types;
    if (types !== undefined && [...types].includes("Files")) {
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "copy";
    }
  };

  private readonly onWindowDrop = (event: DragEvent): void => {
    if (!this.active) return;
    const target = event.target;
    if (target instanceof Element && target.closest(".shell-inspector") !== null) return;
    const data = event.dataTransfer;
    if (data === null) return;
    const files = Array.from(data.files ?? []);
    const world = this.clientToWorld(event.clientX, event.clientY);
    if (files.length > 0) {
      event.preventDefault();
      void this.handleDroppedFiles(files, world);
      return;
    }
    const text = data.getData("text/plain");
    if (text !== "") {
      event.preventDefault();
      this.handleDroppedText(text, world);
    }
  };

  private readonly onWindowPaste = (event: ClipboardEvent): void => {
    if (!this.active) return;
    if (isEditableTarget(event.target)) return;
    const data = event.clipboardData;
    if (data === null) return;
    const files = Array.from(data.files ?? []);
    const items = Array.from(data.items ?? []);
    const imageFiles = files.filter(
      (file) => file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name),
    );
    if (imageFiles.length > 0) {
      event.preventDefault();
      void this.handleDroppedFiles(imageFiles, this.viewportCenter());
      return;
    }
    const imageItem = items.find((item) => item.kind === "file" && item.type.startsWith("image/"));
    if (imageItem !== undefined) {
      const file = imageItem.getAsFile();
      if (file !== null) {
        event.preventDefault();
        void this.handleDroppedFiles([file], this.viewportCenter());
        return;
      }
    }
    const text = data.getData("text/plain");
    if (text === "") return;
    if (this.handleDroppedText(text, this.viewportCenter())) {
      event.preventDefault();
    }
  };

  constructor(bridge: VisualEditorBridge) {
    this.bridge = bridge;
    this.doc = readEditorDocument();
  }

  /* ---------------------------------------------------------------------- */
  /* Small helpers                                                          */
  /* ---------------------------------------------------------------------- */

  t(ru: string, en: string): string {
    return this.bridge.language() === "ru" ? ru : en;
  }

  notify(message: string): void {
    this.bridge.notify(message);
  }

  private swallow(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  private desktopRect(): { left: number; top: number; leftOffset: number; width: number; height: number } {
    const desktop = document.querySelector<HTMLElement>(".desktop");
    const rect = desktop?.getBoundingClientRect();
    const width = rect !== undefined && rect.width > 0 ? rect.width : window.innerWidth || 1280;
    const height = rect !== undefined && rect.height > 0 ? rect.height : window.innerHeight || 800;
    const left = rect?.left ?? 0;
    const top = rect?.top ?? 0;
    return { left, top, leftOffset: 0, width, height };
  }

  private viewportSize(): { width: number; height: number } {
    const rect = this.desktopRect();
    return { width: rect.width, height: rect.height };
  }

  private viewportCenter(): Point {
    const vp = this.viewportSize();
    const usableWidth = Math.max(320, vp.width - 420);
    const offset = (this.doc.layers.length % 5) * 22;
    return {
      x: roundNumber(usableWidth / 2 + offset, 2),
      y: roundNumber(vp.height / 2 + offset, 2),
    };
  }

  private clientToWorld(clientX: number, clientY: number): Point {
    const rect = this.desktopRect();
    return {
      x: (clientX - rect.left - this.panX) / this.zoom,
      y: (clientY - rect.top - this.panY) / this.zoom,
    };
  }

  private newSnapshot(): EditorSnapshot {
    return {
      document: cloneEditorDocument(this.doc),
      selectedIds: [...this.selection],
    };
  }

  private persistDocument(): boolean {
    const ok = writeEditorDocument(this.doc);
    if (!ok && !this.storageWarned) {
      this.storageWarned = true;
      this.notify(
        this.t(
          "Не удалось сохранить холст: хранилище переполнено. Уменьшите изображения или экспортируйте проект.",
          "Could not save canvas: storage is full. Use smaller images or export the project.",
        ),
      );
    }
    if (ok) this.storageWarned = false;
    return ok;
  }

  private stageOptions(): {
    editorActive: boolean;
    zoom: number;
    panX: number;
    panY: number;
    gridVisible: boolean;
  } {
    return {
      editorActive: this.active,
      zoom: this.zoom,
      panX: this.panX,
      panY: this.panY,
      gridVisible: this.doc.grid.visible,
    };
  }

  private renderStage(): void {
    this.syncHostedLayers(false);
    const hosts = ensureEditorHosts();
    if (hosts === null) {
      this.renderOverlay();
      return;
    }
    renderEditorLayers(this.doc, this.stageOptions());
    this.renderOverlay();
  }

  private clearOverlay(): void {
    const overlay = ensureEditorHosts()?.overlay;
    if (overlay !== undefined && overlay !== null) overlay.replaceChildren();
  }

  private setDocument(next: EditorDocument, options: { stage?: boolean; persist?: boolean } = {}): void {
    this.doc = next;
    if (options.persist !== false) this.persistDocument();
    if (options.stage === true) this.renderStage();
    this.updateWorkspaceChrome();
  }

  private updateChrome(): void {
    this.updateWorkspaceChrome();
  }

  /** Grid-snap a real shell element drag delta (delta is in screen pixels). */
  snapElementDelta(dx: number, dy: number): { dx: number; dy: number } {
    if (!this.active || !this.doc.grid.snap) return { dx, dy };
    const size = this.doc.grid.size;
    if (!Number.isFinite(size) || size <= 0) return { dx, dy };
    return {
      dx: Math.round(dx / size) * size,
      dy: Math.round(dy / size) * size,
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Lifecycle and workspace UI                                             */
  /* ---------------------------------------------------------------------- */

  mount(): void {
    this.ensureWorkspace();
    window.addEventListener("keyup", this.onWindowKeyUp, true);
    window.addEventListener("wheel", this.onWindowWheel, { capture: true, passive: false });
    window.addEventListener("dragover", this.onWindowDragOver, true);
    window.addEventListener("drop", this.onWindowDrop, true);
    window.addEventListener("paste", this.onWindowPaste, true);
    window.addEventListener("infinityos:design-reset", this.onExternalDesignReset);
  }

  destroy(): void {
    this.deactivate();
    window.removeEventListener("keyup", this.onWindowKeyUp, true);
    window.removeEventListener("wheel", this.onWindowWheel, true);
    window.removeEventListener("dragover", this.onWindowDragOver, true);
    window.removeEventListener("drop", this.onWindowDrop, true);
    window.removeEventListener("paste", this.onWindowPaste, true);
    window.removeEventListener("infinityos:design-reset", this.onExternalDesignReset);
    this.workspace?.remove();
    this.workspace = null;
    this.railButtons.clear();
    this.actionButtons.clear();
    this.clearOverlay();
    renderEditorLayers(this.doc, { editorActive: false });
  }

  isWorkspaceActive(): boolean {
    return this.active;
  }

  openWorkspace(): void {
    this.activate();
  }

  toggleWorkspace(): void {
    if (this.active) this.deactivate();
    else this.activate();
  }

  /** Reset custom layers, host binding and workspace settings to defaults. */
  resetDesignState(): void {
    this.resetWorkspaceToDefaults(true);
  }

  private resetWorkspaceToDefaults(persist: boolean): void {
    this.cancelInteraction(true);
    this.history.clear();
    this.doc = persist ? emptyEditorDocument() : readEditorDocument();
    if (persist) writeEditorDocument(this.doc);
    this.selection = [];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.hoverLayerId = null;
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.tool = "select";
    this.spaceDown = false;
    this.subTab = "layers";
    this.newBand = "above";
    this.clipboardLayers = [];
    this.vertexClipboard = [];
    this.starCount = 5;
    this.starInner = 0.45;
    this.polygonSides = 6;
    this.pendingReplaceId = null;
    this.storageWarned = false;
    this.hostPlacement = null;
    this.hostPinned = false;
    this.hostSurfaceElement = null;
    this.hostLabelValue = "";
    this.hostPointCountValue = 8;
    this.removePointPanel();
    this.workspace?.classList.remove("is-space", "is-hand");
    if (this.active) {
      this.renderStage();
      this.renderOptions();
    } else {
      this.clearOverlay();
      renderEditorLayers(this.doc, { editorActive: false });
    }
    this.updateWorkspaceChrome();
    this.bridge.setCustomSelectionActive(false);
    this.bridge.syncWorkspaceState();
    this.bridge.refreshInspector();
  }

  setWorkspaceActive(next: boolean): void {
    if (next) this.activate();
    else this.deactivate();
  }

  activate(): void {
    if (this.active) return;
    this.active = true;
    this.selection = [];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.hoverLayerId = null;
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.tool = "select";
    this.subTab = "layers";
    this.hostPlacement = null;
    if (!this.hostPinned) {
      this.hostSurfaceElement = null;
      this.hostLabelValue = "";
    }
    ensureEditorHosts();
    const workspace = this.ensureWorkspace();
    workspace.hidden = false;
    workspace.setAttribute("aria-hidden", "false");
    workspace.classList.add("is-active");
    document.body.classList.add("inspector-visual-active");
    this.renderStage();
    this.renderOptions();
    this.updateWorkspaceChrome();
    this.bridge.setCustomSelectionActive(false);
    this.bridge.showDesignTab();
    this.bridge.syncWorkspaceState();
  }

  deactivate(): void {
    if (!this.active) return;
    this.cancelInteraction(true);
    this.active = false;
    this.selection = [];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.hoverLayerId = null;
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.tool = "select";
    this.spaceDown = false;
    this.hostPlacement = null;
    this.removePointPanel();
    this.hostSurfaceElement = null;
    this.hostPinned = false;
    this.hostLabelValue = "";
    if (this.workspace !== null) {
      this.workspace.hidden = true;
      this.workspace.setAttribute("aria-hidden", "true");
      this.workspace.classList.remove("is-active", "is-space");
    }
    document.body.classList.remove("inspector-visual-active");
    this.clearOverlay();
    renderEditorLayers(this.doc, { editorActive: false });
    this.bridge.setCustomSelectionActive(false);
    this.bridge.syncWorkspaceState();
    this.bridge.refreshInspector();
  }

  /** Called when the inspector itself closes. */
  onHostStopped(): void {
    this.cancelInteraction(true);
    if (this.active) {
      this.active = false;
      this.selection = [];
      this.vertexIndex = null;
      this.vertexLayerId = null;
      this.hoverLayerId = null;
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      this.hostPlacement = null;
      this.removePointPanel();
      this.hostSurfaceElement = null;
      this.hostPinned = false;
      this.hostLabelValue = "";
      if (this.workspace !== null) {
        this.workspace.hidden = true;
        this.workspace.setAttribute("aria-hidden", "true");
        this.workspace.classList.remove("is-active", "is-space");
      }
      document.body.classList.remove("inspector-visual-active");
      this.clearOverlay();
      renderEditorLayers(this.doc, { editorActive: false });
    }
  }

  private railButton(
    id: string,
    title: string,
    iconMarkup: string,
    onClick: () => void,
    className = "editor-tool-button",
  ): HTMLButtonElement {
    return h("button", {
      class: className,
      html: iconMarkup,
      attrs: { type: "button", title, "aria-label": title, "data-inspector-ui": "true" },
      dataset: { railId: id },
      on: { click: onClick },
    }) as HTMLButtonElement;
  }

  private ensureWorkspace(): HTMLElement {
    if (this.workspace !== null) return this.workspace;
    const workspace = h("div", {
      class: "inspector-editor-workspace",
      attrs: { "data-inspector-ui": "true", "aria-hidden": "true" },
    });
    workspace.hidden = true;

    const rail = h("div", {
      class: "editor-rail",
      attrs: { "data-inspector-ui": "true", role: "toolbar", "aria-label": this.t("Инструменты редактора", "Editor tools") },
    });
    const addTool = (tool: EditorTool): void => {
      const meta = TOOL_META[tool];
      const label = this.t(meta.ru, meta.en);
      const button = this.railButton(
        tool,
        `${label} (${meta.shortcut})`,
        RAIL_ICONS[tool] ?? "",
        () => this.setTool(tool),
      );
      this.railButtons.set(tool, button);
      rail.append(button);
    };
    const addSeparator = (): void => {
      rail.append(h("span", { class: "editor-rail-sep" }));
    };

    addTool("select");
    addTool("marquee");
    addTool("vertex");
    addTool("hand");
    addSeparator();
    for (const tool of ["panel", "rect", "ellipse", "line", "arrow", "polygon", "star", "text", "freeform"] as const) {
      addTool(tool);
    }
    addSeparator();

    const insertImage = this.railButton(
      "insert-image",
      this.t("Вставить PNG / JPEG / WebP / GIF", "Insert PNG / JPEG / WebP / GIF"),
      RAIL_ICONS.image ?? "",
      () => this.pickImages("raster", false),
    );
    const insertSvg = this.railButton(
      "insert-svg",
      this.t("Вставить SVG из файла", "Insert SVG file"),
      RAIL_ICONS.svg ?? "",
      () => this.pickImages("svg", false),
    );
    const addPath = this.railButton(
      "add-path",
      this.t("Создать SVG path", "Create SVG path"),
      RAIL_ICONS.path ?? "",
      () => {
        this.insertPathData("M 110 10 L 210 180 L 10 180 Z");
      },
    );
    this.actionButtons.set("insert-image", insertImage);
    this.actionButtons.set("insert-svg", insertSvg);
    this.actionButtons.set("add-path", addPath);
    rail.append(insertImage, insertSvg, addPath);
    addSeparator();

    const undo = this.railButton("undo", this.t("Отменить (Ctrl+Z)", "Undo (Ctrl+Z)"), RAIL_ICONS.undo ?? "", () => this.undoVisual());
    const redo = this.railButton("redo", this.t("Повторить (Ctrl+Y)", "Redo (Ctrl+Y)"), RAIL_ICONS.redo ?? "", () => this.redoVisual());
    this.undoButton = undo;
    this.redoButton = redo;
    rail.append(undo, redo);
    addSeparator();

    const grid = this.railButton("grid", this.t("Сетка", "Grid"), RAIL_ICONS.grid ?? "", () => this.toggleGrid());
    const snap = this.railButton("snap", this.t("Привязка", "Snap"), RAIL_ICONS.snap ?? "", () => this.toggleSnap());
    this.gridButton = grid;
    this.snapButton = snap;
    rail.append(grid, snap);

    const topbar = h("div", { class: "editor-topbar", attrs: { "data-inspector-ui": "true" } });
    this.toolName = h("b", { class: "editor-tool-name" });
    this.toolHint = h("small", { class: "editor-tool-hint" });
    this.zoomLabel = h("button", {
      class: "editor-zoom-value",
      text: "100%",
      attrs: { type: "button", title: this.t("Сбросить масштаб до 100%", "Reset zoom to 100%") },
      on: { click: () => this.resetZoom() },
    }) as HTMLButtonElement;
    topbar.append(
      h("span", { class: "editor-topbar-dot" }),
      h("div", { class: "editor-topbar-copy" }, this.toolName, this.toolHint),
      h(
        "div",
        { class: "editor-zoom" },
        h("button", {
          class: "editor-zoom-button",
          html: RAIL_ICONS.minus ?? "",
          attrs: { type: "button", title: this.t("Уменьшить", "Zoom out"), "aria-label": this.t("Уменьшить", "Zoom out") },
          on: { click: () => this.applyZoom(this.zoom / 1.15) },
        }),
        this.zoomLabel,
        h("button", {
          class: "editor-zoom-button",
          html: RAIL_ICONS.plus ?? "",
          attrs: { type: "button", title: this.t("Увеличить", "Zoom in"), "aria-label": this.t("Увеличить", "Zoom in") },
          on: { click: () => this.applyZoom(this.zoom * 1.15) },
        }),
        h("button", {
          class: "editor-zoom-button is-text",
          text: this.t("Вписать", "Fit"),
          attrs: { type: "button", title: this.t("Вписать все слои в экран", "Fit all layers on screen") },
          on: { click: () => this.fitCanvas() },
        }),
      ),
    );

    const optionsSlot = h("div", { class: "editor-options", attrs: { "data-inspector-ui": "true" } });
    this.optionsSlot = optionsSlot;

    const hostBar = h("div", {
      class: "editor-host-bar",
      attrs: { "data-inspector-ui": "true", role: "group" },
    });
    const hostStatus = h("span", { class: "editor-host-status" });
    const hostPin = h("button", {
      class: "editor-host-action editor-host-pin",
      attrs: { type: "button" },
    }) as HTMLButtonElement;
    hostPin.addEventListener("click", () => {
      if (this.hostPinned) this.unpinHost();
      else this.pinHost(this.bridge.selectedElement());
      this.bridge.refreshInspector();
    });
    const hostCount = h("input", {
      class: "editor-host-count",
      attrs: {
        type: "number",
        min: "3",
        max: "128",
        step: "1",
        value: String(this.hostPointCountValue),
        "aria-label": this.t("Количество точек", "Point count"),
        title: this.t("Количество точек", "Point count"),
      },
    }) as HTMLInputElement;
    hostCount.addEventListener("input", () => {
      const parsed = Number(hostCount.value);
      if (Number.isFinite(parsed)) this.setHostPointCount(parsed);
    });
    hostCount.addEventListener("change", () => this.bridge.refreshInspector());
    const hostCountLabel = h(
      "label",
      { class: "editor-host-count-wrap" },
      h("span", { text: this.t("Точек", "Points") }),
      hostCount,
    );
    const hostPoints = h("button", {
      class: "editor-host-action",
      attrs: { type: "button" },
    }) as HTMLButtonElement;
    hostPoints.addEventListener("click", () => {
      this.createHostShape("points");
      this.bridge.refreshInspector();
    });
    const hostContour = h("button", {
      class: "editor-host-action",
      attrs: { type: "button" },
    }) as HTMLButtonElement;
    hostContour.addEventListener("click", () => {
      this.createHostShape("polygon");
      this.bridge.refreshInspector();
    });
    const hostPlace = h("button", {
      class: "editor-host-action editor-host-place",
      attrs: { type: "button" },
    }) as HTMLButtonElement;
    hostPlace.addEventListener("click", () => {
      if (this.hostPlacement !== null) this.cancelHostPlacement();
      else this.startHostPlacement("points");
      this.bridge.refreshInspector();
    });
    hostBar.append(hostStatus, hostPin, hostCountLabel, hostPoints, hostContour, hostPlace);
    this.hostBar = hostBar;
    this.hostBarStatus = hostStatus;
    this.hostBarPin = hostPin;
    this.hostBarCount = hostCount;
    this.hostBarPoints = hostPoints;
    this.hostBarContour = hostContour;
    this.hostBarPlace = hostPlace;

    const rasterInput = h("input", {
      class: "editor-hidden-input",
      attrs: {
        type: "file",
        accept: "image/png,image/jpeg,image/webp,image/gif",
        multiple: true,
        "data-inspector-ui": "true",
      },
    }) as HTMLInputElement;
    rasterInput.addEventListener("change", () => {
      const files = Array.from(rasterInput.files ?? []);
      rasterInput.value = "";
      void this.handlePickedFiles("raster", files);
    });
    const svgInput = h("input", {
      class: "editor-hidden-input",
      attrs: {
        type: "file",
        accept: ".svg,image/svg+xml",
        multiple: true,
        "data-inspector-ui": "true",
      },
    }) as HTMLInputElement;
    svgInput.addEventListener("change", () => {
      const files = Array.from(svgInput.files ?? []);
      svgInput.value = "";
      void this.handlePickedFiles("svg", files);
    });
    const projectInput = h("input", {
      class: "editor-hidden-input",
      attrs: { type: "file", accept: ".json,application/json", "data-inspector-ui": "true" },
    }) as HTMLInputElement;
    projectInput.addEventListener("change", () => {
      const file = projectInput.files?.[0];
      projectInput.value = "";
      if (file === undefined) return;
      void file
        .text()
        .then((text) => this.importProjectText(text))
        .catch(() => this.notify(this.t("Не удалось прочитать файл проекта", "Could not read the project file")));
    });
    this.rasterInput = rasterInput;
    this.svgInput = svgInput;
    this.projectInput = projectInput;

    workspace.append(rail, topbar, optionsSlot, hostBar, rasterInput, svgInput, projectInput);
    this.bridge.host.append(workspace);
    this.workspace = workspace;
    return workspace;
  }

  private renderOptions(): void {
    const slot = this.optionsSlot;
    if (slot === null) return;
    const bandSelect = h("select", {
      class: "inspector-input design-select editor-option-select",
      attrs: { "aria-label": this.t("Слой для новых фигур", "Band for new shapes") },
    }) as HTMLSelectElement;
    for (const [value, label] of [
      ["above", this.t("Поверх панелей", "Above panels")],
      ["below", this.t("Под окнами", "Below windows")],
    ] as const) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      if (value === this.newBand) option.selected = true;
      bandSelect.append(option);
    }
    bandSelect.addEventListener("change", () => {
      this.newBand = bandSelect.value === "below" ? "below" : "above";
    });

    const numInput = (
      label: string,
      value: number,
      min: number,
      max: number,
      step: number,
      onChange: (value: number) => void,
    ): HTMLElement => {
      const input = h("input", {
        class: "inspector-input design-number editor-option-number",
        attrs: { type: "number", value: String(value), min: String(min), max: String(max), step: String(step), "aria-label": label },
      }) as HTMLInputElement;
      input.addEventListener("input", () => {
        if (input.value.trim() === "") return;
        const parsed = Number(input.value);
        if (Number.isFinite(parsed)) onChange(clampNumber(parsed, min, max));
      });
      return h("label", { class: "editor-option-field" }, h("span", { text: label }), input);
    };

    const children: HTMLElement[] = [
      h("span", { class: "editor-options-badge", text: this.t("Холст", "Canvas") }),
      h("label", { class: "editor-option-field" }, h("span", { text: this.t("Слой", "Band") }), bandSelect),
      numInput(this.t("Лучей", "Star pts"), this.starCount, 3, 128, 1, (value) => {
        this.starCount = Math.round(value);
      }),
      numInput(this.t("Внутр.", "Inner"), this.starInner, 0.05, 0.95, 0.01, (value) => {
        this.starInner = value;
      }),
      numInput(this.t("Сторон", "Sides"), this.polygonSides, 3, 128, 1, (value) => {
        this.polygonSides = Math.round(value);
      }),
      numInput(this.t("Сетка", "Grid"), this.doc.grid.size, 2, 256, 1, (value) => {
        this.doc = { ...this.doc, grid: { ...this.doc.grid, size: Math.round(value) } };
        this.persistDocument();
        this.renderStage();
      }),
      numInput(this.t("Привязка", "Snap"), this.doc.grid.threshold, 0, 48, 1, (value) => {
        this.doc = { ...this.doc, grid: { ...this.doc.grid, threshold: Math.round(value) } };
        this.persistDocument();
      }),
      h("span", {
        class: "editor-shortcuts",
        text: this.t(
          "V — выбор · A — точки · Del — удалить · Ctrl+D — дублировать · Ctrl+Z — отменить · Ctrl+колесо — масштаб",
          "V select · A vertices · Del delete · Ctrl+D duplicate · Ctrl+Z undo · Ctrl+wheel zoom",
        ),
      }),
    ];
    slot.replaceChildren(...children);
  }

  private updateWorkspaceChrome(): void {
    const meta = TOOL_META[this.tool];
    if (this.toolName !== null) this.toolName.textContent = this.t(meta.ru, meta.en);
    if (this.toolHint !== null) {
      const placement = this.hostPlacement;
      if (placement !== null) {
        const layer = placement.layerId === null ? undefined : findLayer(this.doc, placement.layerId);
        const current = layer?.points.length ?? 0;
        this.toolHint.textContent = this.t(
          `Расстановка точек: ${current} / ${placement.target} — кликайте по поверхности`,
          `Placing points: ${current} / ${placement.target} — click the surface`,
        );
      } else if (this.tool === "vertex") {
        this.toolHint.textContent = this.hostPinned
          ? this.t(
              "Кликайте по зафиксированной поверхности, чтобы ставить точки; клик по точке открывает её параметры",
              "Click the pinned surface to place points; click a point to edit its parameters",
            )
          : this.t(meta.hintRu, meta.hintEn);
      } else {
        this.toolHint.textContent = this.t(meta.hintRu, meta.hintEn);
      }
    }
    for (const [id, button] of this.railButtons) {
      const selected = id === this.tool;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", selected ? "true" : "false");
    }
    if (this.zoomLabel !== null) this.zoomLabel.textContent = `${Math.round(this.zoom * 100)}%`;
    if (this.undoButton !== null) this.undoButton.disabled = !this.history.canUndo;
    if (this.redoButton !== null) this.redoButton.disabled = !this.history.canRedo;
    if (this.gridButton !== null) {
      this.gridButton.classList.toggle("is-active", this.doc.grid.visible);
      this.gridButton.setAttribute("aria-pressed", String(this.doc.grid.visible));
    }
    if (this.snapButton !== null) {
      this.snapButton.classList.toggle("is-active", this.doc.grid.snap);
      this.snapButton.setAttribute("aria-pressed", String(this.doc.grid.snap));
    }
    this.updateHostBar();
  }

  private updateHostBar(): void {
    const bar = this.hostBar;
    if (bar === null) return;
    const pinned = this.isHostPinned();
    const selected = this.bridge.selectedElement();
    const candidate = pinned ? this.hostSurfaceElement : selected;
    const label = this.hostLabel();
    const canUseHost = pinned || candidate !== null;
    const statusText = pinned
      ? this.t(`Хост: ${label || "поверхность"}`, `Host: ${label || "surface"}`)
      : candidate !== null
        ? this.t(`Выбрана: ${label || "поверхность"}`, `Selected: ${label || "surface"}`)
        : this.t("Хост не выбран — выберите панель или окно", "No host surface — select a panel or window");
    if (this.hostBarStatus !== null) this.hostBarStatus.textContent = statusText;
    bar.classList.toggle("is-pinned", pinned);
    bar.classList.toggle("has-candidate", candidate !== null);
    if (this.hostBarPin !== null) {
      this.hostBarPin.textContent = pinned
        ? this.t("Открепить", "Unpin")
        : this.t("Зафиксировать", "Pin surface");
      this.hostBarPin.disabled = !pinned && candidate === null;
      this.hostBarPin.classList.toggle("is-active", pinned);
    }
    if (this.hostBarCount !== null && document.activeElement !== this.hostBarCount) {
      this.hostBarCount.value = String(this.hostPointCountValue);
    }
    const count = Math.max(3, Math.min(128, Math.round(this.hostPointCountValue)));
    if (this.hostBarPoints !== null) {
      this.hostBarPoints.textContent = this.t(`Точки (${count})`, `Points (${count})`);
      this.hostBarPoints.disabled = !canUseHost;
    }
    if (this.hostBarContour !== null) {
      this.hostBarContour.textContent = this.t(`Контур (${count})`, `Contour (${count})`);
      this.hostBarContour.disabled = !canUseHost;
    }
    if (this.hostBarPlace !== null) {
      const placement = this.hostPlacement;
      if (placement !== null) {
        const layer = placement.layerId === null ? undefined : findLayer(this.doc, placement.layerId);
        const current = layer?.points.length ?? 0;
        this.hostBarPlace.textContent = this.t(
          `Стоп (${current}/${placement.target})`,
          `Stop (${current}/${placement.target})`,
        );
        this.hostBarPlace.disabled = false;
        this.hostBarPlace.classList.add("is-active");
      } else {
        this.hostBarPlace.textContent = this.t(`Расставить (${count})`, `Place (${count})`);
        this.hostBarPlace.disabled = !canUseHost;
        this.hostBarPlace.classList.remove("is-active");
      }
    }
  }

  setTool(tool: EditorTool): void {
    if (this.tool === tool) return;
    this.tool = tool;
    if (tool !== "vertex") {
      this.vertexIndex = null;
      this.vertexLayerId = null;
    }
    this.workspace?.classList.toggle("is-hand", tool === "hand" || this.spaceDown);
    this.updateWorkspaceChrome();
    this.renderOverlay();
  }

  activeTool(): EditorTool {
    return this.tool;
  }

  private toggleGrid(): void {
    this.doc = { ...this.doc, grid: { ...this.doc.grid, visible: !this.doc.grid.visible } };
    this.persistDocument();
    this.renderStage();
    this.updateWorkspaceChrome();
  }

  private toggleSnap(): void {
    this.doc = { ...this.doc, grid: { ...this.doc.grid, snap: !this.doc.grid.snap } };
    this.persistDocument();
    this.updateWorkspaceChrome();
  }

  /* ---------------------------------------------------------------------- */
  /* Zoom / pan                                                             */
  /* ---------------------------------------------------------------------- */

  private applyZoom(nextZoom: number, anchorClient?: Point): void {
    const zoom = clampNumber(nextZoom, 0.25, 3);
    if (anchorClient === undefined) {
      this.zoom = zoom;
    } else {
      const rect = this.desktopRect();
      const worldX = (anchorClient.x - rect.left - this.panX) / this.zoom;
      const worldY = (anchorClient.y - rect.top - this.panY) / this.zoom;
      this.panX = anchorClient.x - rect.left - worldX * zoom;
      this.panY = anchorClient.y - rect.top - worldY * zoom;
      this.zoom = zoom;
    }
    this.renderStage();
    this.updateWorkspaceChrome();
  }

  private resetZoom(): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.renderStage();
    this.updateWorkspaceChrome();
  }

  private fitCanvas(): void {
    const layers = this.doc.layers.filter((layer) => !layer.hidden);
    if (layers.length === 0) {
      this.resetZoom();
      return;
    }
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const layer of layers) {
      minX = Math.min(minX, layer.x);
      minY = Math.min(minY, layer.y);
      maxX = Math.max(maxX, layer.x + layer.width);
      maxY = Math.max(maxY, layer.y + layer.height);
    }
    const vp = this.viewportSize();
    const areaWidth = Math.max(320, vp.width - 440);
    const areaHeight = Math.max(240, vp.height - 150);
    const boxWidth = Math.max(1, maxX - minX);
    const boxHeight = Math.max(1, maxY - minY);
    const zoom = clampNumber(Math.min(areaWidth / (boxWidth + 120), areaHeight / (boxHeight + 160)), 0.25, 2);
    this.zoom = zoom;
    this.panX = (areaWidth - boxWidth * zoom) / 2 - minX * zoom;
    this.panY = (vp.height - 40 - boxHeight * zoom) / 2 - minY * zoom;
    this.renderStage();
    this.updateWorkspaceChrome();
  }

  /* ---------------------------------------------------------------------- */
  /* History                                                                */
  /* ---------------------------------------------------------------------- */

  recordHistory(): void {
    if (this.selectedElementIsReal() && this.selection.length === 0) {
      this.bridge.pushUndo();
      return;
    }
    this.history.record(this.newSnapshot());
    this.updateWorkspaceChrome();
  }

  private selectedElementIsReal(): boolean {
    return this.bridge.selectedElement() !== null;
  }

  private undoVisual(): boolean {
    const previous = this.history.undo(this.newSnapshot());
    if (previous === undefined) return false;
    this.applySnapshot(previous);
    this.notify(this.t("Действие отменено", "Undone"));
    return true;
  }

  private redoVisual(): boolean {
    const next = this.history.redo(this.newSnapshot());
    if (next === undefined) return false;
    this.applySnapshot(next);
    this.notify(this.t("Действие повторено", "Redone"));
    return true;
  }

  private applySnapshot(snapshot: EditorSnapshot): void {
    this.cancelInteraction(true);
    this.doc = cloneEditorDocument(snapshot.document);
    this.selection = snapshot.selectedIds.filter((id) => findLayer(this.doc, id) !== undefined);
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.persistDocument();
    this.renderStage();
    this.updateWorkspaceChrome();
    if (this.selection.length > 0) {
      this.bridge.clearElementSelection();
      this.bridge.setCustomSelectionActive(true);
    } else {
      this.bridge.setCustomSelectionActive(false);
    }
    this.bridge.refreshInspector();
  }

  /* ---------------------------------------------------------------------- */
  /* Host surface pinning, host-bound points and point parameter panel       */
  /* ---------------------------------------------------------------------- */

  private hostRectWorld(element: HTMLElement): Rect {
    const rect = element.getBoundingClientRect();
    const desktop = this.desktopRect();
    return {
      x: roundNumber((rect.left - desktop.left - this.panX) / this.zoom, 2),
      y: roundNumber((rect.top - desktop.top - this.panY) / this.zoom, 2),
      width: roundNumber(Math.max(1, rect.width / this.zoom), 2),
      height: roundNumber(Math.max(1, rect.height / this.zoom), 2),
    };
  }

  /** Resolve an inner panel child to its nearest recognised shell surface. */
  private normalizeHostTarget(element: HTMLElement): HTMLElement {
    const surfaces = this.shellSurfaces();
    if (surfaces.some((surface) => surface.element === element)) return element;
    let best: { element: HTMLElement; area: number } | null = null;
    for (const surface of surfaces) {
      if (!surface.element.contains(element)) continue;
      const rect = surface.element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const area = rect.width * rect.height;
      if (best === null || area < best.area) best = { element: surface.element, area };
    }
    return best?.element ?? element;
  }

  private labelForElement(element: HTMLElement): string {
    const surface = this.shellSurfaces().find(
      (item) => item.element === element || item.element.contains(element),
    );
    if (surface !== undefined) return surface.label;
    const id = element.id !== "" ? `#${element.id}` : "";
    const classes = Array.from(element.classList)
      .slice(0, 2)
      .map((name) => `.${name}`)
      .join("");
    const label = `${element.tagName.toLowerCase()}${id}${classes}`;
    return label !== "" ? label : this.t("Поверхность", "Surface");
  }

  private hostBindingFor(element: HTMLElement): EditorHostBinding | null {
    const rect = this.hostRectWorld(element);
    let selector = "";
    try {
      selector = this.bridge.selectorForElement(element);
    } catch {
      selector = "";
    }
    if (selector.trim() === "") return null;
    return {
      selector,
      label: this.labelForElement(element),
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
  }

  private resolveHostBinding(layer: EditorLayer): HTMLElement | null {
    if (layer.host === null) return null;
    try {
      const element = document.querySelector(layer.host.selector);
      return element instanceof HTMLElement && element.isConnected ? element : null;
    } catch {
      return null;
    }
  }

  /** Keep host-bound layers glued to their live shell surfaces. */
  private syncHostedLayers(updateElements: boolean): void {
    let changed = false;
    const layers = this.doc.layers.map((layer) => {
      const host = layer.host;
      if (host === null) return layer;
      const element = this.resolveHostBinding(layer);
      if (element === null) return layer;
      const liveRect = element.getBoundingClientRect();
      if (liveRect.width < 2 || liveRect.height < 2) return layer;
      const rect = this.hostRectWorld(element);
      if (
        Math.abs(rect.x - host.x) < 0.5 &&
        Math.abs(rect.y - host.y) < 0.5 &&
        Math.abs(rect.width - host.width) < 0.5 &&
        Math.abs(rect.height - host.height) < 0.5
      ) {
        return layer;
      }
      changed = true;
      const next = syncLayerToHostRect(layer, rect);
      if (updateElements) updateEditorLayerElement(next, { rebuild: true });
      return next;
    });
    if (!changed) return;
    this.doc = docWithLayers(this.doc, layers);
    this.persistDocument();
  }

  private findSurfaceAt(clientX: number, clientY: number): HTMLElement | null {
    let best: { element: HTMLElement; area: number } | null = null;
    for (const surface of this.shellSurfaces()) {
      if (surface.hidden) continue;
      const rect = surface.element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        continue;
      }
      const area = rect.width * rect.height;
      if (best === null || area < best.area) best = { element: surface.element, area };
    }
    return best?.element ?? null;
  }

  private canAppendPoints(layer: EditorLayer): boolean {
    return layer.kind === "points" || layer.kind === "polygon";
  }

  private clientInsideHost(clientX: number, clientY: number): boolean {
    if (!this.hostPinned || this.hostSurfaceElement?.isConnected !== true) return false;
    const rect = this.hostSurfaceElement.getBoundingClientRect();
    return (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  }

  private rectTouchesRect(rect: Rect, host: Pick<EditorHostBinding, "x" | "y" | "width" | "height">): boolean {
    return (
      rect.x < host.x + host.width &&
      rect.x + rect.width > host.x &&
      rect.y < host.y + host.height &&
      rect.y + rect.height > host.y
    );
  }

  /** Build the updated layer with one more point at a world coordinate. */
  private withAppendedPoint(
    layer: EditorLayer,
    world: Point,
  ): { layer: EditorLayer; index: number } | null {
    if (!this.canAppendPoints(layer) || layer.locked || layer.hidden) return null;
    let point = { x: roundNumber(world.x, 2), y: roundNumber(world.y, 2) };
    let width = layer.width;
    let height = layer.height;
    let x = layer.x;
    let y = layer.y;
    let points = layer.points.map((item) => ({ ...item }));

    if (layer.host === null) {
      const padding = 12;
      const outside =
        point.x < x || point.y < y || point.x > x + width || point.y > y + height;
      if (outside) {
        const minX = Math.min(x, point.x - padding);
        const minY = Math.min(y, point.y - padding);
        const maxX = Math.max(x + width, point.x + padding);
        const maxY = Math.max(y + height, point.y + padding);
        x = roundNumber(minX, 2);
        y = roundNumber(minY, 2);
        width = roundNumber(Math.max(4, maxX - minX), 2);
        height = roundNumber(Math.max(4, maxY - minY), 2);
        points = points.map((item) => ({
          x: roundNumber(item.x + (layer.x - x), 2),
          y: roundNumber(item.y + (layer.y - y), 2),
        }));
      }
    } else if (
      point.x < x - 6 ||
      point.y < y - 6 ||
      point.x > x + width + 6 ||
      point.y > y + height + 6
    ) {
      return null;
    }

    const local = {
      x: roundNumber(clampNumber(point.x - x, 0, width), 2),
      y: roundNumber(clampNumber(point.y - y, 0, height), 2),
    };
    points.push(local);
    const pointSizes = normalisePointSizes(layer.pointSizes, layer.points.length);
    pointSizes.push(pointSizes[pointSizes.length - 1] ?? DEFAULT_POINT_SIZE);
    return {
      layer: { ...layer, x, y, width, height, points, pointSizes },
      index: points.length - 1,
    };
  }

  private addPointToSelectedLayer(world: Point): boolean {
    const selected = this.selectedLayers();
    const single = selected.length === 1 ? selected[0] : undefined;
    if (single === undefined || !this.canAppendPoints(single)) return false;
    if (single.locked) {
      this.notify(this.t("Слой заблокирован — снимите замок в списке слоёв", "Layer is locked — unlock it in Layers"));
      return false;
    }
    const result = this.withAppendedPoint(single, world);
    if (result === null) return false;
    this.recordHistory();
    this.doc = replaceLayer(this.doc, result.layer);
    const updated = findLayer(this.doc, result.layer.id) ?? result.layer;
    this.persistDocument();
    updateEditorLayerElement(updated, { rebuild: true });
    this.vertexLayerId = updated.id;
    this.vertexIndex = result.index;
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
    return true;
  }

  private findHostedPointsLayer(host: HTMLElement): EditorLayer | undefined {
    let selector = "";
    try {
      selector = this.bridge.selectorForElement(host);
    } catch {
      selector = "";
    }
    if (selector === "") return undefined;
    const candidates = this.doc.layers.filter(
      (layer) =>
        layer.kind === "points" &&
        layer.host !== null &&
        layer.host.selector === selector &&
        !layer.hidden,
    );
    const selected = candidates.find((layer) => this.selection.includes(layer.id));
    return selected ?? candidates[candidates.length - 1];
  }

  private beginHostPointsLayer(host: HTMLElement, world: Point, quiet = false): string | null {
    const binding = this.hostBindingFor(host);
    if (binding === null) return null;
    const rect = this.hostRectWorld(host);
    if (
      world.x < rect.x - 6 ||
      world.y < rect.y - 6 ||
      world.x > rect.x + rect.width + 6 ||
      world.y > rect.y + rect.height + 6
    ) {
      if (!quiet) {
        this.notify(this.t("Кликните внутри зафиксированной поверхности", "Click inside the pinned surface"));
      }
      return null;
    }
    if (!this.hostPinned || this.hostSurfaceElement !== host) {
      this.hostSurfaceElement = host;
      this.hostPinned = true;
      this.hostLabelValue = binding.label;
    }
    const local = {
      x: roundNumber(clampNumber(world.x - rect.x, 0, rect.width), 2),
      y: roundNumber(clampNumber(world.y - rect.y, 0, rect.height), 2),
    };
    const count = this.doc.layers.filter((layer) => layer.kind === "points").length + 1;
    const layer = createEditorLayer(
      "points",
      { x: binding.x, y: binding.y, width: binding.width, height: binding.height },
      {
        name: `${this.t("Точки", "Points")} ${count}`.slice(0, 80),
        points: [local],
        pointSizes: [DEFAULT_POINT_SIZE],
        host: binding,
        band: this.newBand,
      },
    );
    this.recordHistory();
    this.doc = addLayer(this.doc, layer);
    const created = findLayer(this.doc, layer.id) ?? layer;
    this.persistDocument();
    this.selection = [created.id];
    this.vertexLayerId = created.id;
    this.vertexIndex = 0;
    this.tool = "vertex";
    this.subTab = "points";
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
    if (!quiet) {
      this.notify(
        this.t(
          `Точка поставлена на поверхность «${binding.label}»`,
          `Point placed on “${binding.label}”`,
        ),
      );
    }
    return created.id;
  }

  private beginFreePointsLayer(world: Point): string | null {
    const rect = {
      x: roundNumber(world.x - 120, 2),
      y: roundNumber(world.y - 80, 2),
      width: 240,
      height: 160,
    };
    const local = {
      x: roundNumber(world.x - rect.x, 2),
      y: roundNumber(world.y - rect.y, 2),
    };
    const count = this.doc.layers.filter((layer) => layer.kind === "points").length + 1;
    const layer = createEditorLayer("points", rect, {
      name: `${this.t("Точки", "Points")} ${count}`.slice(0, 80),
      points: [local],
      pointSizes: [DEFAULT_POINT_SIZE],
      band: this.newBand,
    });
    this.recordHistory();
    this.doc = addLayer(this.doc, layer);
    const created = findLayer(this.doc, layer.id) ?? layer;
    this.persistDocument();
    this.selection = [created.id];
    this.vertexLayerId = created.id;
    this.vertexIndex = 0;
    this.tool = "vertex";
    this.subTab = "points";
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
    return created.id;
  }

  private placeHostPoint(world: Point): void {
    const placement = this.hostPlacement;
    if (placement === null) return;
    const host = this.hostPinned && this.hostSurfaceElement?.isConnected
      ? this.hostSurfaceElement
      : this.bridge.selectedElement();
    if (host === null) {
      this.cancelHostPlacement();
      return;
    }
    const rect = this.hostRectWorld(host);
    if (
      world.x < rect.x - 8 ||
      world.y < rect.y - 8 ||
      world.x > rect.x + rect.width + 8 ||
      world.y > rect.y + rect.height + 8
    ) {
      this.notify(this.t("Кликните по выбранной поверхности", "Click inside the pinned surface"));
      return;
    }
    if (placement.layerId === null) {
      const id = this.beginHostPointsLayer(host, world, true);
      if (id === null) return;
      placement.layerId = id;
    } else {
      const layer = findLayer(this.doc, placement.layerId);
      if (layer === undefined) {
        this.hostPlacement = null;
        return;
      }
      const local = {
        x: roundNumber(clampNumber(world.x - layer.x, 0, layer.width), 2),
        y: roundNumber(clampNumber(world.y - layer.y, 0, layer.height), 2),
      };
      this.recordHistory();
      const points = [...layer.points, local];
      const pointSizes = normalisePointSizes(layer.pointSizes, layer.points.length);
      pointSizes.push(pointSizes[pointSizes.length - 1] ?? DEFAULT_POINT_SIZE);
      const next: EditorLayer = { ...layer, points, pointSizes };
      this.doc = replaceLayer(this.doc, next);
      this.persistDocument();
      updateEditorLayerElement(next, { rebuild: true });
      this.selection = [next.id];
      this.vertexLayerId = next.id;
      this.vertexIndex = points.length - 1;
      this.renderOverlay();
    }
    const current = placement.layerId === null ? undefined : findLayer(this.doc, placement.layerId);
    if (current !== undefined && current.points.length >= placement.target) {
      this.hostPlacement = null;
      this.notify(
        this.t(
          `Расстановка завершена: ${current.points.length} точек`,
          `Placement finished: ${current.points.length} point(s)`,
        ),
      );
      this.renderOverlay();
    }
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  private requireHostTarget(): HTMLElement | null {
    if (this.hostPinned && this.hostSurfaceElement?.isConnected) return this.hostSurfaceElement;
    const selected = this.bridge.selectedElement();
    if (selected !== null && selected.isConnected) {
      this.pinHost(selected);
      return this.hostPinned ? this.hostSurfaceElement : null;
    }
    this.notify(
      this.t(
        "Сначала выберите панель, окно или поверхность в списке и зафиксируйте её",
        "Select a panel, window or surface from the list and pin it first",
      ),
    );
    return null;
  }

  /* ---------------------------------------------------------------------- */
  /* Floating point parameter panel                                         */
  /* ---------------------------------------------------------------------- */

  private removePointPanel(): void {
    this.pointPanel?.remove();
    this.pointPanel = null;
    this.pointPanelLayerId = null;
    this.pointPanelIndex = null;
    this.pointPanelTitle = null;
    this.pointPanelX = null;
    this.pointPanelY = null;
    this.pointPanelSize = null;
    this.pointPanelPrev = null;
    this.pointPanelNext = null;
    this.pointPanelDelete = null;
  }

  private buildPointPanel(layer: EditorLayer, index: number): void {
    const workspace = this.workspace;
    if (workspace === null) return;
    this.removePointPanel();
    const panel = h("div", {
      class: "editor-point-panel",
      attrs: {
        "data-inspector-ui": "true",
        role: "group",
        "aria-label": this.t("Параметры точки", "Point parameters"),
      },
    });
    const title = h("b", { class: "editor-point-title" });
    const close = h("button", {
      class: "editor-point-close",
      attrs: {
        type: "button",
        "aria-label": this.t("Закрыть панель точки", "Close point panel"),
        title: this.t("Закрыть", "Close"),
      },
      text: "×",
    }) as HTMLButtonElement;
    close.addEventListener("click", () => {
      this.vertexIndex = null;
      this.vertexLayerId = null;
      this.renderOverlay();
      this.updateWorkspaceChrome();
    });
    const head = h("div", { class: "editor-point-head" }, title, close);

    const field = (
      label: string,
      unit: string,
      min: number,
      max: number,
      onValue: (value: number) => void,
    ): { wrap: HTMLElement; input: HTMLInputElement } => {
      const input = h("input", {
        class: "editor-point-input",
        attrs: {
          type: "number",
          step: "1",
          min: String(min),
          max: String(max),
          "aria-label": label,
        },
      }) as HTMLInputElement;
      input.addEventListener("input", () => {
        const value = Number(input.value);
        if (input.value.trim() === "" || !Number.isFinite(value)) return;
        this.recordHistory();
        onValue(clampNumber(value, min, max));
      });
      const wrap = h(
        "label",
        { class: "editor-point-field" },
        h("span", { text: label }),
        input,
        h("small", { text: unit }),
      );
      return { wrap, input };
    };

    const xField = field("X", "px", -100_000, 100_000, (value) => {
      const layerId = this.pointPanelLayerId;
      const vertex = this.pointPanelIndex;
      if (layerId !== null && vertex !== null) this.updateVertex(layerId, vertex, value, Number.NaN);
    });
    const yField = field("Y", "px", -100_000, 100_000, (value) => {
      const layerId = this.pointPanelLayerId;
      const vertex = this.pointPanelIndex;
      if (layerId !== null && vertex !== null) this.updateVertex(layerId, vertex, Number.NaN, value);
    });
    const sizeField = field(
      this.t("Размер", "Size"),
      "px",
      2,
      256,
      (value) => {
        const layerId = this.pointPanelLayerId;
        const vertex = this.pointPanelIndex;
        if (layerId !== null && vertex !== null) this.updateVertexSize(layerId, vertex, value);
      },
    );

    const prev = h("button", {
      class: "editor-point-step",
      attrs: { type: "button", "aria-label": this.t("Предыдущая точка", "Previous point"), title: this.t("Предыдущая точка", "Previous point") },
      text: "‹",
    }) as HTMLButtonElement;
    const next = h("button", {
      class: "editor-point-step",
      attrs: { type: "button", "aria-label": this.t("Следующая точка", "Next point"), title: this.t("Следующая точка", "Next point") },
      text: "›",
    }) as HTMLButtonElement;
    const remove = h("button", {
      class: "editor-point-delete",
      attrs: { type: "button" },
      text: this.t("Удалить точку", "Delete point"),
    }) as HTMLButtonElement;
    prev.addEventListener("click", () => {
      const layerId = this.pointPanelLayerId;
      const vertex = this.pointPanelIndex;
      if (layerId === null || vertex === null) return;
      this.vertexIndex = Math.max(0, vertex - 1);
      this.renderOverlay();
    });
    next.addEventListener("click", () => {
      const layerId = this.pointPanelLayerId;
      const vertex = this.pointPanelIndex;
      const current = layerId === null ? undefined : findLayer(this.doc, layerId);
      if (layerId === null || vertex === null || current === undefined) return;
      this.vertexIndex = Math.min(current.points.length - 1, vertex + 1);
      this.renderOverlay();
    });
    remove.addEventListener("click", () => {
      const layerId = this.pointPanelLayerId;
      const vertex = this.pointPanelIndex;
      const current = layerId === null ? undefined : findLayer(this.doc, layerId);
      if (layerId === null || vertex === null || current === undefined) return;
      const remaining = current.points.length - 1;
      this.recordHistory();
      this.deleteVertex(layerId, vertex);
      if (remaining >= minVertexCount(current.kind)) {
        this.setSelectedVertex(layerId, Math.min(vertex, remaining - 1));
        this.renderOverlay();
      }
    });

    panel.append(
      head,
      h("div", { class: "editor-point-fields" }, xField.wrap, yField.wrap, sizeField.wrap),
      h("div", { class: "editor-point-actions" }, prev, next, remove),
    );
    workspace.append(panel);
    this.pointPanel = panel;
    this.pointPanelLayerId = layer.id;
    this.pointPanelIndex = index;
    this.pointPanelTitle = title;
    this.pointPanelX = xField.input;
    this.pointPanelY = yField.input;
    this.pointPanelSize = sizeField.input;
    this.pointPanelPrev = prev;
    this.pointPanelNext = next;
    this.pointPanelDelete = remove;
  }

  private syncPointPanel(): void {
    const layerId = this.vertexLayerId;
    const index = this.vertexIndex;
    const layer = layerId === null ? undefined : findLayer(this.doc, layerId);
    const valid =
      this.active &&
      this.hostPlacement === null &&
      layer !== undefined &&
      index !== null &&
      index >= 0 &&
      index < layer.points.length &&
      this.selection.includes(layer.id) &&
      isPointLayer(layer.kind) &&
      !layer.locked &&
      !layer.hidden;
    if (!valid || layer === undefined || index === null) {
      this.removePointPanel();
      return;
    }
    if (
      this.pointPanel === null ||
      this.pointPanelLayerId !== layer.id ||
      this.pointPanelIndex !== index ||
      this.pointPanel.parentElement !== this.workspace
    ) {
      this.buildPointPanel(layer, index);
    }
    const point = layer.points[index];
    if (point === undefined) {
      this.removePointPanel();
      return;
    }
    const size =
      normalisePointSizes(layer.pointSizes, layer.points.length)[index] ?? DEFAULT_POINT_SIZE;
    if (this.pointPanelTitle !== null) {
      this.pointPanelTitle.textContent = this.t(
        `Точка ${index + 1} из ${layer.points.length}`,
        `Point ${index + 1} of ${layer.points.length}`,
      );
    }
    const setValue = (input: HTMLInputElement | null, value: string): void => {
      if (input === null || document.activeElement === input) return;
      if (input.value !== value) input.value = value;
    };
    setValue(this.pointPanelX, String(roundNumber(point.x, 2)));
    setValue(this.pointPanelY, String(roundNumber(point.y, 2)));
    setValue(this.pointPanelSize, String(roundNumber(size, 2)));
    if (this.pointPanelPrev !== null) this.pointPanelPrev.disabled = index <= 0;
    if (this.pointPanelNext !== null) this.pointPanelNext.disabled = index >= layer.points.length - 1;
    if (this.pointPanelDelete !== null) {
      this.pointPanelDelete.disabled = layer.points.length <= minVertexCount(layer.kind);
    }
    this.positionPointPanel();
  }

  private positionPointPanel(): void {
    const panel = this.pointPanel;
    const workspace = this.workspace;
    if (panel === null || workspace === null) return;
    const ws = workspace.getBoundingClientRect();
    const layer = this.pointPanelLayerId === null ? undefined : findLayer(this.doc, this.pointPanelLayerId);
    const index = this.pointPanelIndex;
    const point = layer !== undefined && index !== null ? layer.points[index] : undefined;
    if (layer === undefined || point === undefined) return;
    const width = panel.offsetWidth || 236;
    const height = panel.offsetHeight || 150;
    const margin = 10;
    const sidebarReserve = ws.width > 760 ? 424 : 12;
    const maxLeft = Math.max(margin, ws.width - sidebarReserve - width);
    const maxTop = Math.max(margin, ws.height - height - 12);
    const handle = document.querySelector<HTMLElement>(
      ".inspector-editor-overlay .editor-vertex-handle.is-active",
    );
    let left: number;
    let top: number;
    if (handle !== null) {
      const rect = handle.getBoundingClientRect();
      const handleLeft = rect.left - ws.left;
      const handleRight = rect.right - ws.left;
      const handleTop = rect.top - ws.top;
      const handleBottom = rect.bottom - ws.top;
      const rightSide = handleRight + 12;
      const leftSide = handleLeft - width - 12;
      // Prefer the side with free space so the panel never covers the point
      // the user is dragging or editing.
      if (rightSide <= maxLeft) {
        left = rightSide;
        top = handleTop - 8;
      } else if (leftSide >= margin) {
        left = leftSide;
        top = handleTop - 8;
      } else {
        left = handleLeft + rect.width / 2 - width / 2;
        const below = handleBottom + 12;
        const above = handleTop - height - 12;
        top = below <= maxTop ? below : above >= margin ? above : below;
      }
    } else {
      const desktop = this.desktopRect();
      left = desktop.left + (layer.x + point.x) * this.zoom + this.panX - ws.left + 14;
      top = desktop.top + (layer.y + point.y) * this.zoom + this.panY - ws.top - 16;
    }
    panel.style.left = `${Math.round(clampNumber(left, margin, maxLeft))}px`;
    panel.style.top = `${Math.round(clampNumber(top, margin, maxTop))}px`;
  }

  /* ---------------------------------------------------------------------- */
  /* Design panel host implementation                                       */
  /* ---------------------------------------------------------------------- */

  document(): EditorDocument {
    return this.doc;
  }

  selectedLayers(): EditorLayer[] {
    const set = new Set(this.selection);
    return this.doc.layers.filter((layer) => set.has(layer.id));
  }

  selectedIds(): string[] {
    return [...this.selection];
  }

  selectedElement(): HTMLElement | null {
    return this.bridge.selectedElement();
  }

  activeSubTab(): DesignSubTab {
    return this.subTab;
  }

  setSubTab(tab: DesignSubTab): void {
    this.subTab = tab;
    if (tab === "points" && this.tool === "select") {
      // Vertex handles remain available while the Points tab is open.
      this.renderOverlay();
    }
  }

  refreshPanel(): void {
    this.bridge.refreshInspector();
  }

  refreshOverlay(): void {
    this.renderOverlay();
  }

  selectLayers(ids: string[], options: { additive?: boolean; fromCanvas?: boolean } = {}): void {
    let next = ids.filter((id) => findLayer(this.doc, id) !== undefined);
    if (options.additive === true) {
      const merged = new Set(this.selection);
      for (const id of next) {
        if (merged.has(id)) merged.delete(id);
        else merged.add(id);
      }
      next = [...merged];
    }
    this.applySelection(next, options.fromCanvas === true);
  }

  private applySelection(next: string[], fromCanvas: boolean): void {
    this.selection = next;
    if (next.length !== 1) {
      this.vertexIndex = null;
      this.vertexLayerId = null;
    } else {
      const chosen = findLayer(this.doc, next[0] ?? "");
      if (chosen?.host !== null && chosen?.host !== undefined) {
        const host = this.resolveHostBinding(chosen);
        if (host !== null) {
          this.hostSurfaceElement = host;
          this.hostPinned = true;
          this.hostLabelValue = chosen.host.label;
        }
      }
    }
    if (next.length > 0) {
      this.bridge.clearElementSelection();
      this.bridge.setCustomSelectionActive(true);
      if (fromCanvas && this.subTab !== "geometry" && this.subTab !== "transform" && this.subTab !== "points" && this.subTab !== "text" && this.subTab !== "appearance") {
        this.subTab = "geometry";
      }
    } else {
      this.bridge.setCustomSelectionActive(false);
    }
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  selectLayerRow(id: string, additive: boolean): void {
    const layer = findLayer(this.doc, id);
    if (layer === undefined) return;
    if (!this.active) this.activate();
    if (additive) {
      this.selectLayers([id], { additive: true });
      return;
    }
    const ids = layer.groupId === null ? [id] : layersInGroup(this.doc, layer.groupId);
    this.selectLayers(ids);
  }

  selectElement(element: HTMLElement): void {
    this.bridge.selectElement(element);
  }

  /** Refresh workspace chrome after the inspector selects a host element. */
  refreshChrome(): void {
    this.updateWorkspaceChrome();
  }

  hostElement(): HTMLElement | null {
    return this.hostPinned && this.hostSurfaceElement?.isConnected === true
      ? this.hostSurfaceElement
      : null;
  }

  hostLabel(): string {
    const element = this.hostPinned ? this.hostSurfaceElement : this.bridge.selectedElement();
    if (element === null) return "";
    if (this.hostPinned && this.hostLabelValue !== "") return this.hostLabelValue;
    return this.labelForElement(element);
  }

  isHostPinned(): boolean {
    return this.hostPinned && this.hostSurfaceElement?.isConnected === true;
  }

  hostPointCount(): number {
    return this.hostPointCountValue;
  }

  setHostPointCount(value: number): void {
    if (!Number.isFinite(value)) return;
    this.hostPointCountValue = Math.max(3, Math.min(128, Math.round(value)));
    if (this.hostBarCount !== null && document.activeElement !== this.hostBarCount) {
      this.hostBarCount.value = String(this.hostPointCountValue);
    }
    this.updateWorkspaceChrome();
  }

  placementStatus(): { active: boolean; kind: "points" | "polygon"; current: number; target: number } | null {
    const placement = this.hostPlacement;
    if (placement === null) return null;
    const layer = placement.layerId === null ? undefined : findLayer(this.doc, placement.layerId);
    return {
      active: true,
      kind: placement.kind,
      current: layer?.points.length ?? 0,
      target: placement.target,
    };
  }

  pinHost(element?: HTMLElement | null): void {
    const raw = element instanceof HTMLElement ? element : this.bridge.selectedElement();
    const target = raw !== null && raw.isConnected ? this.normalizeHostTarget(raw) : null;
    if (target === null || !target.isConnected) {
      this.notify(
        this.t(
          "Сначала выберите панель, окно или другую поверхность",
          "Select a panel, window or another surface first",
        ),
      );
      return;
    }
    const same = this.hostPinned && this.hostSurfaceElement === target;
    this.hostSurfaceElement = target;
    this.hostPinned = true;
    this.hostLabelValue = this.labelForElement(target);
    this.hostPlacement = null;
    if (this.bridge.selectedElement() !== target) this.bridge.selectElement(target);
    if (!same) {
      this.notify(
        this.t(
          `Поверхность зафиксирована: ${this.hostLabelValue}`,
          `Surface pinned: ${this.hostLabelValue}`,
        ),
      );
    }
    this.updateWorkspaceChrome();
    this.renderOverlay();
  }

  unpinHost(): void {
    if (!this.hostPinned && this.hostSurfaceElement === null) return;
    this.hostPinned = false;
    this.hostSurfaceElement = null;
    this.hostLabelValue = "";
    this.hostPlacement = null;
    this.notify(this.t("Поверхность откреплена", "Surface unpinned"));
    this.updateWorkspaceChrome();
    this.renderOverlay();
  }

  createHostShape(kind: "points" | "polygon" | "star"): void {
    const target = this.requireHostTarget();
    if (target === null) return;
    if (!this.active) this.activate();
    const binding = this.hostBindingFor(target);
    if (binding === null) {
      this.notify(this.t("Не удалось определить поверхность", "Could not resolve the surface"));
      return;
    }
    const count = Math.max(3, Math.min(128, Math.round(this.hostPointCountValue)));
    const pad =
      kind === "points"
        ? Math.min(binding.width, binding.height) * 0.16
        : Math.min(10, Math.min(binding.width, binding.height) * 0.06);
    const innerW = Math.max(8, binding.width - pad * 2);
    const innerH = Math.max(8, binding.height - pad * 2);
    let points: Point[];
    if (kind === "star") {
      points = starPoints(count, this.starInner, innerW, innerH).map((point) => ({
        x: roundNumber(clampNumber(point.x + pad, 0, binding.width), 2),
        y: roundNumber(clampNumber(point.y + pad, 0, binding.height), 2),
      }));
    } else {
      points = ringPoints(count, binding.width, binding.height, pad);
    }
    const pointSizes = normalisePointSizes([], points.length);
    const label =
      kind === "points"
        ? this.t("Точки", "Points")
        : kind === "star"
          ? this.t("Звезда", "Star")
          : this.t("Контур", "Contour");
    const total = this.doc.layers.filter((layer) => layer.kind === kind).length + 1;
    const layer = createEditorLayer(
      kind,
      { x: binding.x, y: binding.y, width: binding.width, height: binding.height },
      {
        name: `${label} ${total}`.slice(0, 80),
        points,
        pointSizes,
        host: binding,
        band: this.newBand,
      },
    );
    this.recordHistory();
    this.doc = addLayer(this.doc, layer);
    const created = findLayer(this.doc, layer.id) ?? layer;
    this.persistDocument();
    this.selection = [created.id];
    this.vertexLayerId = created.id;
    this.vertexIndex = created.points.length > 0 ? 0 : null;
    this.tool = "vertex";
    this.subTab = "points";
    this.hostPlacement = null;
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
    this.notify(
      this.t(
        `Создано точек: ${created.points.length} на поверхности «${binding.label}»`,
        `Created ${created.points.length} point(s) on “${binding.label}”`,
      ),
    );
  }

  startHostPlacement(kind: "points" | "polygon"): void {
    const target = this.requireHostTarget();
    if (target === null) return;
    if (!this.active) this.activate();
    this.hostPlacement = {
      kind,
      target: Math.max(3, Math.min(128, Math.round(this.hostPointCountValue))),
      layerId: null,
    };
    this.tool = "vertex";
    this.subTab = "points";
    this.notify(
      this.t(
        `Расстановка точек: кликайте по поверхности «${this.hostLabel() || this.labelForElement(target)}» (${this.hostPlacement.target} шт.)`,
        `Placing points: click the surface “${this.hostLabel() || this.labelForElement(target)}” (${this.hostPlacement.target})`,
      ),
    );
    this.updateWorkspaceChrome();
    this.renderOverlay();
  }

  cancelHostPlacement(): void {
    if (this.hostPlacement === null) return;
    this.hostPlacement = null;
    this.notify(this.t("Расстановка точек остановлена", "Point placement stopped"));
    this.updateWorkspaceChrome();
    this.renderOverlay();
  }

  arrangePoints(id: string, count: number): void {
    const layer = findLayer(this.doc, id);
    if (layer === undefined || !isPointLayer(layer.kind)) return;
    const n = Math.round(clampNumber(Number.isFinite(count) ? count : 6, 1, 128));
    const pad = Math.min(12, Math.min(layer.width, layer.height) * 0.08);
    const points = ringPoints(n, layer.width, layer.height, pad);
    const pointSizes = normalisePointSizes([], points.length);
    this.recordHistory();
    const next: EditorLayer = { ...layer, kind: "points", points, pointSizes };
    this.doc = replaceLayer(this.doc, next);
    this.persistDocument();
    updateEditorLayerElement(next, { rebuild: true });
    this.selection = [id];
    this.vertexLayerId = id;
    this.vertexIndex = points.length > 0 ? 0 : null;
    this.tool = "vertex";
    this.subTab = "points";
    this.hostPlacement = null;
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
    this.notify(this.t(`Точек расставлено: ${n}`, `Arranged ${n} point(s)`));
  }

  updateVertexSize(id: string, index: number, size: number): void {
    const layer = findLayer(this.doc, id);
    if (layer === undefined || layer.points[index] === undefined || !Number.isFinite(size)) return;
    this.doc = updateLayerPointSize(this.doc, id, index, size);
    const updated = findLayer(this.doc, id);
    if (updated === undefined) return;
    this.persistDocument();
    updateEditorLayerElement(updated, { rebuild: true });
    this.renderOverlay();
  }

  /** Clear custom layer selection when ShellInspector selects a real element. */
  onExternalElementSelected(): void {
    if (this.selection.length === 0 && this.vertexIndex === null) {
      this.updateWorkspaceChrome();
      return;
    }
    this.selection = [];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.hoverLayerId = null;
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.setCustomSelectionActive(false);
  }

  hasCustomSelection(): boolean {
    return this.selection.length > 0;
  }

  selectionLabel(): string | null {
    const layers = this.selectedLayers();
    if (layers.length === 0) return null;
    if (layers.length === 1) {
      const layer = layers[0];
      return layer === undefined ? null : `layer:${layer.name}`;
    }
    return `layers:${layers.length}`;
  }

  renderDesignTab(): HTMLElement {
    return renderDesignPanel(this);
  }

  private defaultRebuild(layer: EditorLayer): boolean {
    return (
      layer.kind === "polygon" ||
      layer.kind === "points" ||
      layer.kind === "star" ||
      layer.kind === "line" ||
      layer.kind === "arrow" ||
      layer.kind === "path"
    );
  }

  updateLayer(id: string, patch: Partial<EditorLayer>, options: { rebuild?: boolean; refresh?: boolean } = {}): void {
    const current = findLayer(this.doc, id);
    if (current === undefined) return;
    const merged = mergeLayerPatch(current, patch);
    if (merged === null) {
      this.notify(
        this.t(
          "Значение отклонено: недопустимый SVG, path или изображение",
          "Value rejected: invalid SVG, path or image",
        ),
      );
      return;
    }
    const nextDoc = replaceLayer(this.doc, merged);
    this.doc = nextDoc;
    this.persistDocument();
    if (patch.band !== undefined && patch.band !== current.band) {
      this.renderStage();
    } else {
      const rebuild = options.rebuild ?? this.defaultRebuild(merged);
      updateEditorLayerElement(merged, { rebuild });
      this.renderOverlay();
    }
    this.updateWorkspaceChrome();
    if (options.refresh === true) this.bridge.refreshInspector();
  }

  resizeLayerFromBase(id: string, base: EditorLayer, rect: LayerResizePatch): void {
    const current = findLayer(this.doc, id);
    if (current === undefined) return;
    if (rect.pathWidth !== undefined || rect.pathHeight !== undefined) {
      this.updateLayer(
        id,
        {
          ...(rect.pathWidth === undefined ? {} : { pathWidth: Math.max(1, rect.pathWidth) }),
          ...(rect.pathHeight === undefined ? {} : { pathHeight: Math.max(1, rect.pathHeight) }),
        },
        { rebuild: true },
      );
      return;
    }
    const resized = resizeLayer(base, {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    });
    const merged: EditorLayer = {
      ...current,
      x: resized.x,
      y: resized.y,
      width: resized.width,
      height: resized.height,
      points: resized.points,
    };
    this.doc = replaceLayer(this.doc, merged);
    this.persistDocument();
    const rebuild = merged.kind === "path" || merged.kind === "polygon" || merged.kind === "star" || merged.kind === "line" || merged.kind === "arrow";
    updateEditorLayerElement(merged, { rebuild });
    this.renderOverlay();
    this.updateWorkspaceChrome();
  }

  setLayerZOrder(id: string, z: number): void {
    const next = setLayerZ(this.doc, id, z);
    if (next === this.doc) return;
    this.doc = next;
    this.persistDocument();
    for (const layer of this.doc.layers) updateEditorLayerElement(layer, { rebuild: false });
    this.renderOverlay();
    this.updateWorkspaceChrome();
  }

  toggleLayerHidden(id: string): void {
    const current = findLayer(this.doc, id);
    if (current === undefined) return;
    this.updateLayer(id, { hidden: !current.hidden });
    this.renderStage();
    this.bridge.refreshInspector();
  }

  toggleLayerLocked(id: string): void {
    const current = findLayer(this.doc, id);
    if (current === undefined) return;
    this.updateLayer(id, { locked: !current.locked });
    this.bridge.refreshInspector();
  }

  duplicateSelectedLayers(): void {
    if (this.selection.length === 0) return;
    this.recordHistory();
    const result = duplicateLayers(this.doc, this.selection);
    this.doc = result.doc;
    this.selection = result.newIds;
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.persistDocument();
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
  }

  copySelectedLayers(): void {
    if (this.selection.length === 0) return;
    const set = new Set(this.selection);
    this.clipboardLayers = this.doc.layers
      .filter((layer) => set.has(layer.id))
      .map((layer) => cloneLayer(layer));
    this.notify(
      this.t(`Скопировано слоёв: ${this.clipboardLayers.length}`, `Copied layers: ${this.clipboardLayers.length}`),
    );
  }

  pasteLayers(): void {
    if (this.clipboardLayers.length === 0) {
      this.notify(this.t("Буфер обмена холста пуст", "Canvas clipboard is empty"));
      return;
    }
    this.recordHistory();
    const groupMap = new Map<string, string>();
    const newIds: string[] = [];
    let next = this.doc;
    for (const source of this.clipboardLayers) {
      const copy = cloneLayer(source);
      copy.id = newLayerId(source.kind);
      copy.x = roundNumber(source.x + 24, 2);
      copy.y = roundNumber(source.y + 24, 2);
      copy.zIndex = next.layers.length + 1;
      if (copy.groupId !== null) {
        let mapped = groupMap.get(copy.groupId);
        if (mapped === undefined) {
          mapped = newGroupId();
          groupMap.set(copy.groupId, mapped);
        }
        copy.groupId = mapped;
      }
      next = addLayer(next, copy);
      newIds.push(copy.id);
    }
    this.doc = next;
    this.selection = newIds;
    this.persistDocument();
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
  }

  deleteSelectedLayers(): void {
    const layers = this.selectedLayers();
    if (layers.length === 0) return;
    const confirmed = window.confirm(
      layers.length === 1
        ? this.t(`Удалить слой «${layers[0]?.name ?? ""}»?`, `Delete layer “${layers[0]?.name ?? ""}”?`)
        : this.t(`Удалить выбранные слои (${layers.length})?`, `Delete selected layers (${layers.length})?`),
    );
    if (!confirmed) return;
    this.recordHistory();
    this.doc = removeLayers(this.doc, this.selection);
    this.selection = [];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.persistDocument();
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.setCustomSelectionActive(false);
    this.bridge.refreshInspector();
  }

  groupSelected(): void {
    if (this.selection.length < 2) return;
    this.recordHistory();
    this.doc = groupLayers(this.doc, this.selection);
    this.persistDocument();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  ungroupSelected(): void {
    if (this.selection.length === 0) return;
    this.recordHistory();
    this.doc = ungroupLayers(this.doc, this.selection);
    this.persistDocument();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  reorderSelected(action: ReorderAction): void {
    if (this.selection.length === 0) return;
    this.recordHistory();
    this.doc = reorderLayers(this.doc, this.selection, action);
    this.persistDocument();
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  private replaceLayerInDoc(next: EditorLayer): void {
    this.doc = replaceLayer(this.doc, next);
    this.persistDocument();
    updateEditorLayerElement(next, { rebuild: true });
    this.renderOverlay();
    this.updateWorkspaceChrome();
  }

  applyStar(id: string, count: number, innerRatio: number): void {
    this.doc = setStarShape(this.doc, id, count, innerRatio);
    this.persistDocument();
    const layer = findLayer(this.doc, id);
    if (layer !== undefined) updateEditorLayerElement(layer, { rebuild: true });
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  applyPolygon(id: string, sides: number): void {
    this.doc = setPolygonShape(this.doc, id, sides);
    this.persistDocument();
    const layer = findLayer(this.doc, id);
    if (layer !== undefined) updateEditorLayerElement(layer, { rebuild: true });
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  applyEllipse(id: string): void {
    this.doc = setEllipseShape(this.doc, id);
    this.persistDocument();
    const layer = findLayer(this.doc, id);
    if (layer !== undefined) updateEditorLayerElement(layer, { rebuild: true });
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  updateVertex(id: string, index: number, x: number, y: number): void {
    const layer = findLayer(this.doc, id);
    const point = layer?.points[index];
    if (layer === undefined || point === undefined) return;
    const nextX = Number.isFinite(x) ? x : point.x;
    const nextY = Number.isFinite(y) ? y : point.y;
    this.doc = updateLayerVertex(this.doc, id, index, { x: nextX, y: nextY });
    const updated = findLayer(this.doc, id);
    if (updated === undefined) return;
    this.persistDocument();
    updateEditorLayerElement(updated, { rebuild: true });
    this.renderOverlay();
  }

  addVertex(id: string): void {
    const layer = findLayer(this.doc, id);
    if (layer === undefined) return;
    this.doc = addLayerVertex(this.doc, id);
    const updated = findLayer(this.doc, id);
    if (updated === undefined) return;
    this.vertexLayerId = id;
    this.vertexIndex = Math.min(updated.points.length - 1, Math.max(0, layer.points.length));
    this.persistDocument();
    updateEditorLayerElement(updated, { rebuild: true });
    this.renderOverlay();
    this.bridge.refreshInspector();
  }

  deleteVertex(id: string, index: number): void {
    this.doc = deleteLayerVertex(this.doc, id, index);
    const updated = findLayer(this.doc, id);
    if (updated === undefined) return;
    if (updated.points.length === 0) {
      this.vertexIndex = null;
      this.vertexLayerId = null;
    } else if (this.vertexLayerId === id && this.vertexIndex !== null) {
      if (index === this.vertexIndex) {
        this.vertexIndex = Math.min(index, updated.points.length - 1);
      } else if (index < this.vertexIndex) {
        this.vertexIndex -= 1;
      }
    }
    this.persistDocument();
    updateEditorLayerElement(updated, { rebuild: true });
    this.renderOverlay();
    this.bridge.refreshInspector();
  }

  setSelectedVertex(layerId: string, index: number | null): void {
    this.vertexLayerId = index === null ? null : layerId;
    this.vertexIndex = index;
  }

  selectedVertex(): { layerId: string; index: number } | null {
    if (this.vertexLayerId === null || this.vertexIndex === null) return null;
    return { layerId: this.vertexLayerId, index: this.vertexIndex };
  }

  /* ---------------------------------------------------------------------- */
  /* Shell surfaces                                                         */
  /* ---------------------------------------------------------------------- */

  shellSurfaces(): ShellSurfaceItem[] {
    const result: ShellSurfaceItem[] = [];
    const seen = new Set<HTMLElement>();
    const baseLabels: { element: HTMLElement; base: string; detail: string }[] = [];
    for (const def of SURFACE_DEFS) {
      let nodes: NodeListOf<Element>;
      try {
        nodes = document.querySelectorAll(def.selector);
      } catch {
        continue;
      }
      for (const node of nodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (seen.has(node)) continue;
        if (node.closest(".shell-inspector, .inspector-layer-host, .shell-constructor, [data-inspector-ui]") !== null) {
          continue;
        }
        seen.add(node);
        let detail = "";
        if (node.classList.contains("window")) {
          const title = node.querySelector<HTMLElement>(".window-title")?.textContent?.trim() ?? "";
          const key = node.dataset.key ?? "";
          detail = title !== "" ? title.slice(0, 28) : key;
        } else if (node.id !== "") {
          detail = `#${node.id}`;
        }
        baseLabels.push({ element: node, base: this.t(def.ru, def.en), detail });
      }
    }
    const counts = new Map<string, number>();
    for (const entry of baseLabels) counts.set(entry.base, (counts.get(entry.base) ?? 0) + 1);
    const indexes = new Map<string, number>();
    for (const entry of baseLabels) {
      const index = (indexes.get(entry.base) ?? 0) + 1;
      indexes.set(entry.base, index);
      const total = counts.get(entry.base) ?? 1;
      let hidden = false;
      try {
        const style = getComputedStyle(entry.element);
        hidden = style.display === "none" || style.visibility === "hidden";
      } catch {
        hidden = false;
      }
      let label = entry.base;
      if (total > 1) label += ` ${index}`;
      if (entry.detail !== "") label += ` · ${entry.detail}`;
      result.push({ element: entry.element, label, hidden });
      if (result.length >= 80) break;
    }
    return result;
  }

  toggleHiddenForElement(element: HTMLElement): void {
    this.bridge.toggleHiddenForElement(element);
    this.bridge.refreshInspector();
  }

  /* ---------------------------------------------------------------------- */
  /* Images, SVG and files                                                  */
  /* ---------------------------------------------------------------------- */

  openImagePicker(kind: "raster" | "svg"): void {
    const single = this.selectedLayers().length === 1 ? this.selectedLayers()[0] : undefined;
    const canReplace =
      single !== undefined &&
      ((kind === "raster" && single.kind === "image") || (kind === "svg" && single.kind === "svg"));
    this.pendingReplaceId = canReplace ? single?.id ?? null : null;
    this.pickImages(kind, true);
  }

  private pickImages(kind: "raster" | "svg", _fromPanel: boolean): void {
    if (kind === "raster") this.rasterInput?.click();
    else this.svgInput?.click();
  }

  openProjectPicker(): void {
    this.projectInput?.click();
  }

  private async handlePickedFiles(kind: "raster" | "svg", files: File[]): Promise<void> {
    if (files.length === 0) return;
    if (!this.active) this.activate();
    for (const file of files) {
      if (kind === "svg") {
        await this.importSvgFile(file, undefined, true);
      } else {
        await this.importRasterFile(file, undefined, true);
      }
    }
  }

  private async handleDroppedFiles(files: File[], at: Point): Promise<void> {
    if (!this.active) this.activate();
    for (const file of files.slice(0, 12)) {
      const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
      if (isSvg) await this.importSvgFile(file, at, false);
      else await this.importRasterFile(file, at, false);
    }
  }

  private handleDroppedText(rawText: string, at: Point): boolean {
    const text = rawText.trim();
    if (text === "") return false;
    if (/<svg[\s>]/i.test(text)) {
      const ok = this.insertSvgText(text, "SVG", at);
      if (!ok) this.notify(this.t("Не удалось разобрать SVG", "Could not parse the SVG"));
      return true;
    }
    if (/^data:image\//i.test(text)) {
      const clean = sanitizeDataUrl(text);
      if (clean === null) {
        this.notify(this.t("Неподдерживаемое или повреждённое изображение", "Unsupported or invalid image"));
        return true;
      }
      void this.addImageLayer(clean, "Image", at);
      return true;
    }
    if (/^[Mm]\s*[-.\d]/.test(text) && text.length <= 20_000) {
      const cleanPath = sanitizePathData(text);
      if (cleanPath !== "") {
        this.insertPathLayer(cleanPath, "Path", at);
        return true;
      }
    }
    return false;
  }

  private imageErrorText(error: "type" | "too-large" | "invalid"): string {
    if (error === "too-large") {
      return this.t(
        "Файл слишком большой: изображение до ~1 МБ, SVG до 400 КБ.",
        "File is too large: images up to ~1 MB, SVG up to 400 KB.",
      );
    }
    if (error === "type") {
      return this.t(
        "Поддерживаются PNG, JPEG, WebP, GIF и SVG.",
        "PNG, JPEG, WebP, GIF and SVG are supported.",
      );
    }
    return this.t("Не удалось прочитать изображение", "Could not read the image");
  }

  private readSvgFile(file: File): Promise<string | null> {
    if (file.size > MAX_SVG_LENGTH * 2) return Promise.resolve(null);
    return file
      .text()
      .then((text) => sanitizeSvg(text))
      .catch(() => null);
  }

  private async importSvgFile(file: File, at: Point | undefined, replace: boolean): Promise<void> {
    if (file.size > MAX_SVG_LENGTH * 2) {
      this.notify(this.imageErrorText("too-large"));
      return;
    }
    const clean = await this.readSvgFile(file);
    if (clean === null) {
      this.notify(this.t("SVG не распознан или содержит недопустимую разметку", "SVG is invalid or could not be sanitized"));
      return;
    }
    const name = (file.name || "SVG").replace(/\.svg$/i, "").slice(0, 60) || "SVG";
    const replaceId = replace ? this.pendingReplaceId : null;
    this.pendingReplaceId = null;
    if (replaceId !== null) {
      const target = findLayer(this.doc, replaceId);
      if (target !== undefined && target.kind === "svg") {
        this.recordHistory();
        this.updateLayer(replaceId, { svg: clean, name }, { rebuild: true });
        this.bridge.refreshInspector();
        return;
      }
    }
    const vp = this.viewportSize();
    const dims = this.svgDimensions(clean, vp);
    this.insertSvgLayer(clean, name, at ?? this.viewportCenter(), dims.width, dims.height);
  }

  private svgDimensions(svg: string, fallback: { width: number; height: number }): { width: number; height: number } {
    const viewBox = /viewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(svg);
    let ratio = 1;
    if (viewBox !== null) {
      const w = Number(viewBox[1]);
      const h = Number(viewBox[2]);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) ratio = h / w;
    } else {
      const width = /\bwidth=["']([\d.]+)/i.exec(svg);
      const height = /\bheight=["']([\d.]+)/i.exec(svg);
      if (width !== null && height !== null) {
        const w = Number(width[1]);
        const h = Number(height[1]);
        if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) ratio = h / w;
      }
    }
    const width = clampNumber(roundNumber(Math.min((fallback.width || 1280) * 0.24, 300)), 80, 420);
    const height = clampNumber(roundNumber(width * ratio), 40, 420);
    return { width, height };
  }

  private async importRasterFile(file: File, at: Point | undefined, replace: boolean): Promise<void> {
    const result = await importImageFile(file, "raster");
    if (!result.ok) {
      this.notify(this.imageErrorText(result.error));
      return;
    }
    const replaceId = replace ? this.pendingReplaceId : null;
    this.pendingReplaceId = null;
    if (replaceId !== null) {
      const target = findLayer(this.doc, replaceId);
      if (target !== undefined && target.kind === "image") {
        this.recordHistory();
        this.updateLayer(replaceId, { src: result.dataUrl }, { rebuild: true });
        this.bridge.refreshInspector();
        return;
      }
    }
    const name = (file.name || "Image").replace(/\.[a-z0-9]+$/i, "").slice(0, 60) || "Image";
    await this.addImageLayer(result.dataUrl, name, at);
  }

  private measureImage(src: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve) => {
      try {
        const image = new Image();
        image.onload = () => {
          resolve({
            width: image.naturalWidth || image.width || 240,
            height: image.naturalHeight || image.height || 160,
          });
        };
        image.onerror = () => resolve({ width: 240, height: 160 });
        image.src = src;
      } catch {
        resolve({ width: 240, height: 160 });
      }
    });
  }

  private async addImageLayer(dataUrl: string, name: string, at?: Point): Promise<void> {
    const clean = sanitizeDataUrl(dataUrl);
    if (clean === null) {
      this.notify(this.t("Недопустимое изображение", "Invalid image"));
      return;
    }
    const measured = await this.measureImage(clean);
    const aspect = measured.width > 0 ? measured.height / measured.width : 0.66;
    const width = clampNumber(roundNumber(measured.width), 48, 360);
    const height = clampNumber(roundNumber(width * aspect), 36, 360);
    const center = at ?? this.viewportCenter();
    const count = this.doc.layers.filter((layer) => layer.kind === "image").length + 1;
    const layer = createEditorLayer(
      "image",
      {
        x: roundNumber(center.x - width / 2, 2),
        y: roundNumber(center.y - height / 2, 2),
        width,
        height,
      },
      {
        name: `${name || "Image"}${count > 1 ? ` ${count}` : ""}`.slice(0, 80),
        src: clean,
        band: this.newBand,
        objectFit: "fill",
        preserveAspect: false,
      },
    );
    this.insertLayer(layer);
  }

  private insertSvgLayer(svg: string, name: string, center: Point, width: number, height: number): void {
    const count = this.doc.layers.filter((layer) => layer.kind === "svg").length + 1;
    const layer = createEditorLayer(
      "svg",
      {
        x: roundNumber(center.x - width / 2, 2),
        y: roundNumber(center.y - height / 2, 2),
        width,
        height,
      },
      {
        name: `${name || "SVG"}${count > 1 ? ` ${count}` : ""}`.slice(0, 80),
        svg,
        band: this.newBand,
        preserveAspect: true,
      },
    );
    this.insertLayer(layer);
  }

  insertSvgCode(raw: string): boolean {
    const clean = sanitizeSvg(raw);
    if (clean === null) {
      this.notify(this.t("SVG не распознан или содержит недопустимую разметку", "SVG is invalid or contains unsafe markup"));
      return false;
    }
    const vp = this.viewportSize();
    const dims = this.svgDimensions(clean, vp);
    this.insertSvgLayer(clean, "SVG", this.viewportCenter(), dims.width, dims.height);
    return true;
  }

  insertSvgText(raw: string, name: string, at: Point): boolean {
    const clean = sanitizeSvg(raw);
    if (clean === null) return false;
    const dims = this.svgDimensions(clean, this.viewportSize());
    this.insertSvgLayer(clean, name, at, dims.width, dims.height);
    return true;
  }

  insertPathData(raw: string): boolean {
    const clean = sanitizePathData(raw);
    if (clean === "") {
      this.notify(
        this.t(
          "Данные path должны содержать только команды M/L/C/Q/A/Z и числа",
          "Path data must contain only M/L/C/Q/A/Z commands and numbers",
        ),
      );
      return false;
    }
    this.insertPathLayer(clean, "Path", this.viewportCenter());
    return true;
  }

  private insertPathLayer(pathData: string, name: string, at: Point): void {
    const width = 240;
    const height = 200;
    const count = this.doc.layers.filter((layer) => layer.kind === "path").length + 1;
    const layer = createEditorLayer(
      "path",
      {
        x: roundNumber(at.x - width / 2, 2),
        y: roundNumber(at.y - height / 2, 2),
        width,
        height,
      },
      {
        name: `${name} ${count}`.slice(0, 80),
        pathData,
        pathWidth: width,
        pathHeight: height,
        band: this.newBand,
      },
    );
    this.insertLayer(layer);
  }

  private insertLayer(layer: EditorLayer): void {
    if (!this.active) this.activate();
    this.recordHistory();
    this.doc = addLayer(this.doc, layer);
    const created = findLayer(this.doc, layer.id) ?? layer;
    this.persistDocument();
    this.selection = [created.id];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.tool = "select";
    this.subTab = "geometry";
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
  }

  private createTextLayerAt(point: Point): void {
    const count = this.doc.layers.filter((layer) => layer.kind === "text").length + 1;
    const width = 240;
    const height = 64;
    const directHost =
      this.hostPinned && this.hostSurfaceElement?.isConnected === true
        ? this.hostBindingFor(this.hostSurfaceElement)
        : null;
    const rect = { x: roundNumber(point.x, 2), y: roundNumber(point.y, 2), width, height };
    const layer = createEditorLayer(
      "text",
      rect,
      {
        name: `Text ${count}`,
        text: this.t("Текст", "Text"),
        band: this.newBand,
        host: directHost !== null && this.rectTouchesRect(rect, directHost) ? directHost : null,
      },
    );
    this.recordHistory();
    this.doc = addLayer(this.doc, layer);
    const created = findLayer(this.doc, layer.id) ?? layer;
    this.persistDocument();
    this.selection = [created.id];
    this.tool = "select";
    this.subTab = "text";
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.bridge.refreshInspector();
  }

  /* ---------------------------------------------------------------------- */
  /* Project import / export / reset                                        */
  /* ---------------------------------------------------------------------- */

  exportProject(): void {
    const json = exportEditorProject(this.doc, this.bridge.exportRules(), getEditorScope());
    const filename = `infinityos-inspector-${getEditorScope()}.json`;
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.notify(this.t(`Проект экспортирован: ${filename}`, `Project exported: ${filename}`));
    } catch {
      this.notify(this.t("Не удалось экспортировать проект", "Could not export the project"));
    }
  }

  importProjectText(raw: string): void {
    const parsed: EditorProjectParseResult | null = parseEditorProject(raw);
    if (parsed === null) {
      this.notify(this.t("Файл проекта не распознан", "Project file is not valid"));
      return;
    }
    const hasExisting = this.doc.layers.length > 0;
    if (hasExisting) {
      const confirmed = window.confirm(
        this.t(
          "Заменить текущий холст и правила инспектора импортированным проектом?",
          "Replace the current canvas and inspector rules with the imported project?",
        ),
      );
      if (!confirmed) return;
    }
    this.recordHistory();
    this.doc = parsed.document;
    this.selection = [];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.persistDocument();
    const rulesAccepted = this.bridge.importRules(parsed.rules, "replace");
    if (!rulesAccepted) {
      this.notify(this.t("Правила инспектора в файле недопустимы", "Inspector rules in the file are invalid"));
    }
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.setCustomSelectionActive(false);
    this.bridge.refreshInspector();
    this.notify(
      this.t(
        `Проект импортирован: слоёв ${this.doc.layers.length}`,
        `Project imported: ${this.doc.layers.length} layers`,
      ),
    );
  }

  resetDesignSettings(): void {
    this.bridge.resetDesign();
  }

  resetAllLayers(): void {
    if (this.doc.layers.length === 0) return;
    const confirmed = window.confirm(
      this.t(
        "Удалить все пользовательские слои? Действие можно отменить через Ctrl+Z.",
        "Remove all custom layers? You can undo with Ctrl+Z.",
      ),
    );
    if (!confirmed) return;
    this.recordHistory();
    this.doc = { ...this.doc, layers: [] };
    this.selection = [];
    this.vertexIndex = null;
    this.vertexLayerId = null;
    this.persistDocument();
    this.renderStage();
    this.updateWorkspaceChrome();
    this.bridge.setCustomSelectionActive(false);
    this.bridge.refreshInspector();
    this.notify(this.t("Все слои холста удалены", "All canvas layers removed"));
  }

  /* ---------------------------------------------------------------------- */
  /* Real element bridge helpers                                            */
  /* ---------------------------------------------------------------------- */

  setElementStyle(property: string, value: string): void {
    this.bridge.setElementStyle(property, value);
  }

  getElementStyle(property: string): string {
    return this.bridge.getElementStyle(property);
  }

  getElementTransform(): TransformState {
    return this.bridge.getElementTransform();
  }

  setElementTransform(state: TransformState): void {
    this.bridge.setElementTransform(state);
  }

  resetElementStyle(): void {
    this.bridge.resetElement();
  }

  saveElement(): void {
    this.bridge.saveElement();
  }

  toggleElementHidden(hidden: boolean): void {
    this.bridge.toggleElementHidden(hidden);
  }

  isElementHidden(): boolean {
    return this.bridge.isElementHidden();
  }

  /* ---------------------------------------------------------------------- */
  /* Pointer handling                                                       */
  /* ---------------------------------------------------------------------- */

  /** Index of the point marker under a world-space position, or -1. */
  private pointIndexAtWorld(layer: EditorLayer, world: { x: number; y: number }): number {
    if (!isPointLayer(layer.kind) || layer.locked || layer.hidden) return -1;
    const sizes = normalisePointSizes(layer.pointSizes, layer.points.length);
    let hitIndex = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    layer.points.forEach((point, index) => {
      const dx = world.x - (layer.x + point.x);
      const dy = world.y - (layer.y + point.y);
      const distance = Math.hypot(dx, dy);
      const radius = Math.max(8, ((sizes[index] ?? DEFAULT_POINT_SIZE) / 2 + 5) / this.zoom);
      if (distance <= radius && distance < bestDistance) {
        bestDistance = distance;
        hitIndex = index;
      }
    });
    return hitIndex;
  }

  /** Open a point for numeric editing without touching the live shell element. */
  private openPointEditor(layerId: string, index: number): void {
    this.selection = [layerId];
    this.vertexLayerId = layerId;
    this.vertexIndex = index;
    this.subTab = "points";
    this.bridge.clearElementSelection();
    this.bridge.setCustomSelectionActive(true);
    this.renderOverlay();
    this.updateWorkspaceChrome();
    this.bridge.refreshInspector();
  }

  /** In select mode, clicking a point marker selects that point on a pinned host. */
  private trySelectPointMarker(layerEl: HTMLElement | null, world: { x: number; y: number }): boolean {
    if (layerEl === null) return false;
    const layer = findLayer(this.doc, layerEl.dataset.editorLayerId ?? "");
    if (layer === undefined) return false;
    const hitIndex = this.pointIndexAtWorld(layer, world);
    if (hitIndex < 0) return false;
    this.openPointEditor(layer.id, hitIndex);
    return true;
  }

  private handleVertexPointerDown(
    event: PointerEvent,
    _raw: Element,
    layerEl: HTMLElement | null,
  ): void {
    const world = this.clientToWorld(event.clientX, event.clientY);
    if (this.hostPlacement !== null) {
      this.placeHostPoint(world);
      return;
    }
    if (layerEl !== null) {
      const id = layerEl.dataset.editorLayerId ?? "";
      const layer = findLayer(this.doc, id);
      if (layer === undefined) return;
      if (!this.selection.includes(id)) {
        this.applySelection([id], true);
        if (layer.host !== null) {
          const host = this.resolveHostBinding(layer);
          if (host !== null) {
            this.hostSurfaceElement = host;
            this.hostPinned = true;
            this.hostLabelValue = layer.host.label;
            this.updateWorkspaceChrome();
          }
        }
        this.notify(
          this.t(
            "Слой выбран — кликните по холсту, чтобы добавить точку",
            "Layer selected — click the canvas to add a point",
          ),
        );
        return;
      }
      const selected = this.selectedLayers();
      const single = selected.length === 1 ? selected[0] : undefined;
      if (single !== undefined && single.id === id) {
        if (single.locked) {
          this.notify(
            this.t(
              "Слой заблокирован — снимите замок в списке слоёв",
              "Layer is locked — unlock it in Layers",
            ),
          );
          return;
        }
        if (this.canAppendPoints(single)) {
          if (!this.addPointToSelectedLayer(world)) {
            this.notify(
              this.t(
                "Кликните внутри поверхности слоя, чтобы добавить точку",
                "Click inside the layer surface to add a point",
              ),
            );
          }
        } else {
          this.notify(
            this.t(
              "Новые точки ставятся на слои «Точки» и «Полигон»; у этой фигуры двигайте существующие маркеры",
              "New points are placed on Points and Polygon layers; drag existing handles on this shape",
            ),
          );
        }
      }
      return;
    }
    const selected = this.selectedLayers();
    const single = selected.length === 1 ? selected[0] : undefined;
    if (single !== undefined) {
      if (single.locked) {
        this.notify(
          this.t(
            "Слой заблокирован — снимите замок в списке слоёв",
            "Layer is locked — unlock it in Layers",
          ),
        );
        return;
      }
      if (this.canAppendPoints(single)) {
        if (!this.addPointToSelectedLayer(world)) {
          this.notify(
            this.t(
              "Кликните внутри поверхности слоя, чтобы добавить точку",
              "Click inside the layer surface to add a point",
            ),
          );
        }
        return;
      }
      const insideBox =
        world.x >= single.x - 6 &&
        world.y >= single.y - 6 &&
        world.x <= single.x + single.width + 6 &&
        world.y <= single.y + single.height + 6;
      if (insideBox) {
        this.vertexIndex = null;
        this.vertexLayerId = null;
        this.renderOverlay();
        this.updateWorkspaceChrome();
        return;
      }
      // Clicking away from a star/line shape places fresh points on the host.
    }
    let targetHost =
      this.hostPinned && this.hostSurfaceElement?.isConnected === true
        ? this.hostSurfaceElement
        : null;
    if (targetHost === null) targetHost = this.findSurfaceAt(event.clientX, event.clientY);
    if (targetHost !== null) {
      if (!this.hostPinned || this.hostSurfaceElement !== targetHost) {
        this.hostSurfaceElement = targetHost;
        this.hostPinned = true;
        this.hostLabelValue = this.labelForElement(targetHost);
        this.notify(
          this.t(
            `Поверхность зафиксирована: ${this.hostLabelValue}`,
            `Surface pinned: ${this.hostLabelValue}`,
          ),
        );
      }
      const existing = this.findHostedPointsLayer(targetHost);
      if (existing !== undefined) {
        this.selection = [existing.id];
        this.vertexIndex = existing.points.length > 0 ? existing.points.length - 1 : null;
        this.vertexLayerId = existing.id;
        this.bridge.clearElementSelection();
        this.bridge.setCustomSelectionActive(true);
        if (!this.addPointToSelectedLayer(world)) {
          this.notify(
            this.t(
              "Кликните внутри поверхности, чтобы добавить точку",
              "Click inside the surface to add a point",
            ),
          );
        }
        return;
      }
      this.beginHostPointsLayer(targetHost, world);
      return;
    }
    this.beginFreePointsLayer(world);
  }

  handlePointerDown(event: PointerEvent): boolean {
    this.lastPointerHandled = false;
    if (this.active) this.syncHostedLayers(true);
    const raw = event.target;
    if (!(raw instanceof Element)) return false;
    if (raw.closest(".shell-inspector") !== null || raw.closest(".shell-constructor") !== null) return false;

    const layerEl = raw.closest<HTMLElement>("[data-editor-layer-id]");
    const handleEl = raw.closest<HTMLElement>("[data-editor-handle]");

    if (!this.active) {
      if (layerEl !== null && this.bridge.isInspecting()) {
        const id = layerEl.dataset.editorLayerId ?? "";
        this.activate();
        this.selectLayers([id]);
        this.lastPointerHandled = true;
        this.swallow(event);
        return true;
      }
      return false;
    }

    if (raw.closest("[data-inspector-ui]") !== null && handleEl === null) {
      // Toolbar/panel controls: let normal DOM click handlers run, but keep
      // the legacy inspect pick from intercepting the click.
      return true;
    }
    if (event.button !== 0) return false;

    if (handleEl !== null) {
      const value = handleEl.dataset.editorHandle ?? "";
      this.lastPointerHandled = true;
      this.swallow(event);
      this.beginHandleInteraction(value, event);
      return true;
    }

    if (this.tool === "hand" || this.spaceDown) {
      this.lastPointerHandled = true;
      this.swallow(event);
      this.startInteraction({
        type: "pan",
        startClient: { x: event.clientX, y: event.clientY },
        basePanX: this.panX,
        basePanY: this.panY,
      });
      return true;
    }

    if (isDrawTool(this.tool)) {
      this.lastPointerHandled = true;
      this.swallow(event);
      if (this.tool === "text") {
        this.createTextLayerAt(this.clientToWorld(event.clientX, event.clientY));
        return true;
      }
      const world = this.clientToWorld(event.clientX, event.clientY);
      this.startInteraction({
        type: "draw",
        kind: this.tool,
        startWorld: world,
        currentWorld: world,
        points: [world],
        origin: this.newSnapshot(),
        shift: event.shiftKey,
      });
      return true;
    }

    if (this.tool === "marquee") {
      this.lastPointerHandled = true;
      this.swallow(event);
      const world = this.clientToWorld(event.clientX, event.clientY);
      this.startInteraction({
        type: "marquee",
        startWorld: world,
        currentWorld: world,
        additive: event.shiftKey,
        baseSelection: event.shiftKey ? [...this.selection] : [],
        });
      return true;
    }

    if (this.tool === "vertex") {
      this.lastPointerHandled = true;
      this.swallow(event);
      this.handleVertexPointerDown(event, raw, layerEl);
      return true;
    }

    if (this.tool === "select" && layerEl !== null && raw.closest(".inspector-layer-host") !== null) {
      const world = this.clientToWorld(event.clientX, event.clientY);
      if (this.trySelectPointMarker(layerEl, world)) {
        this.lastPointerHandled = true;
        this.swallow(event);
        return true;
      }
    }

    if (
      this.tool === "select" &&
      raw.closest(".inspector-layer-host") === null &&
      this.hostPinned &&
      this.hostSurfaceElement?.isConnected === true &&
      this.clientInsideHost(event.clientX, event.clientY)
    ) {
      // The pinned surface is fixed as the working host: do not let a click
      // inside it replace the selection with a nested host element.
      this.lastPointerHandled = true;
      this.swallow(event);
      this.updateWorkspaceChrome();
      return true;
    }

    if (raw.closest(".inspector-layer-host") === null) {
      // Select/vertex tool on a live shell element or empty desktop: let
      // ShellInspector select/drag it.
      this.lastPointerHandled = false;
      return false;
    }

    if (layerEl !== null) {
      this.lastPointerHandled = true;
      this.swallow(event);
      const id = layerEl.dataset.editorLayerId ?? "";
      const layer = findLayer(this.doc, id);
      if (layer === undefined) return true;
      const hitWorld = this.clientToWorld(event.clientX, event.clientY);
      const hitIndex = this.pointIndexAtWorld(layer, hitWorld);
      if (hitIndex >= 0) {
        this.openPointEditor(id, hitIndex);
        return true;
      }
      if (event.shiftKey) {
        this.selectLayers([id], { additive: true, fromCanvas: false });
        return true;
      }
      let ids: string[];
      if (this.selection.includes(id)) ids = [...this.selection];
      else if (layer.groupId !== null) ids = layersInGroup(this.doc, layer.groupId);
      else ids = [id];
      const selectionChanged =
        ids.length !== this.selection.length || ids.some((item) => !this.selection.includes(item));
      if (selectionChanged) {
        this.applySelection(ids, true);
      } else if (this.subTab === "layers" && ids.length === 1) {
        this.subTab = "geometry";
        this.bridge.refreshInspector();
      }
      const movable = ids.filter((item) => {
        const candidate = findLayer(this.doc, item);
        return candidate !== undefined && !candidate.locked && !candidate.hidden;
      });
      if (movable.length === 0) return true;
      const vp = this.viewportSize();
      const targets = this.doc.layers
        .filter((candidate) => !ids.includes(candidate.id) && !candidate.hidden)
        .map(layerRect);
      const world = this.clientToWorld(event.clientX, event.clientY);
      this.startInteraction({
        type: "move",
        startWorld: world,
        baseDoc: cloneEditorDocument(this.doc),
        ids: movable,
        clickId: id,
        origin: { document: cloneEditorDocument(this.doc), selectedIds: [...ids] },
        moved: false,
        recorded: false,
        guidesX: [],
        guidesY: [],
        snapTargets: targets,
        viewport: vp,
      });
      return true;
    }

    // Empty overlay area above host: let ShellInspector pick the shell element
    // under the cursor (if any).
    return false;
  }

  shouldIgnoreClick(event: MouseEvent): boolean {
    const raw = event.target;
    if (!(raw instanceof Element)) return false;
    if (raw.closest(".inspector-layer-host, [data-inspector-ui], .inspector-editor-workspace") !== null) {
      return true;
    }
    return this.lastPointerHandled;
  }

  handleHover(event: PointerEvent): boolean {
    if (this.interaction !== null) return this.active;
    const raw = event.target;
    if (!(raw instanceof Element)) return false;
    if (raw.closest(".shell-inspector") !== null) return false;
    if (!this.active && !this.bridge.isInspecting()) return false;
    if (raw.closest(".inspector-editor-overlay") !== null) return true;
    if (raw.closest("[data-inspector-ui]") !== null) {
      if (this.hoverLayerId !== null) {
        this.hoverLayerId = null;
        this.renderOverlay();
      }
      return true;
    }
    const layerEl = raw.closest<HTMLElement>("[data-editor-layer-id]");
    const id = layerEl?.dataset.editorLayerId ?? null;
    if (id !== this.hoverLayerId) {
      this.hoverLayerId = id;
      if (this.active) this.renderOverlay();
    }
    return layerEl !== null;
  }

  private beginHandleInteraction(value: string, event: PointerEvent): void {
    const single = this.selectedLayers().length === 1 ? this.selectedLayers()[0] : undefined;
    if (single === undefined) return;
    if (single.locked) {
      this.notify(this.t("Слой заблокирован — снимите замок в слоях", "Layer is locked — unlock it in Layers"));
      return;
    }
    const [mode, arg] = value.split(":", 2);
    if (mode === "resize") {
      const handle = (RESIZE_HANDLES as readonly string[]).includes(arg ?? "")
        ? (arg as ResizeHandle)
        : "se";
      const vp = this.viewportSize();
      const targets = this.doc.layers
        .filter((candidate) => candidate.id !== single.id && !candidate.hidden)
        .map(layerRect);
      this.startInteraction({
        type: "resize",
        handle,
        startClient: { x: event.clientX, y: event.clientY },
        layerId: single.id,
        baseLayer: cloneLayer(single),
        origin: this.newSnapshot(),
        recorded: false,
        moved: false,
        guidesX: [],
        guidesY: [],
        snapTargets: targets,
        viewport: vp,
      });
      return;
    }
    if (mode === "rotate") {
      this.startInteraction({
        type: "rotate",
        layerId: single.id,
        baseLayer: cloneLayer(single),
        origin: this.newSnapshot(),
        recorded: false,
        moved: false,
        center: { x: single.x + single.width / 2, y: single.y + single.height / 2 },
        startAngle: pointerAngleDeg(
          { x: single.x + single.width / 2, y: single.y + single.height / 2 },
          this.clientToWorld(event.clientX, event.clientY),
        ),
      });
      return;
    }
    if (mode === "vertex" && isPointLayer(single.kind)) {
      const index = Number(arg);
      if (!Number.isInteger(index) || index < 0 || index >= single.points.length) return;
      this.vertexLayerId = single.id;
      this.vertexIndex = index;
      this.renderOverlay();
      this.startInteraction({
        type: "vertex",
        layerId: single.id,
        index,
        startClient: { x: event.clientX, y: event.clientY },
        baseLayer: cloneLayer(single),
        origin: this.newSnapshot(),
        recorded: false,
        moved: false,
      });
      return;
    }
    if (mode === "add-vertex" && isPointLayer(single.kind)) {
      const afterIndex = Number(arg);
      if (!Number.isInteger(afterIndex)) return;
      this.recordHistory();
      this.doc = addLayerVertex(this.doc, single.id, afterIndex);
      const updated = findLayer(this.doc, single.id);
      if (updated === undefined) return;
      this.persistDocument();
      this.vertexLayerId = single.id;
      this.vertexIndex = Math.min(updated.points.length - 1, afterIndex + 1);
      updateEditorLayerElement(updated, { rebuild: true });
      this.renderOverlay();
      this.bridge.refreshInspector();
    }
  }

  private startInteraction(interaction: Interaction): void {
    this.interaction = interaction;
    window.addEventListener("pointermove", this.onWindowPointerMove, true);
    window.addEventListener("pointerup", this.onWindowPointerUp, true);
    window.addEventListener("pointercancel", this.onWindowPointerCancel, true);
    this.workspace?.classList.add("is-interacting");
  }

  private stopInteractionListeners(): void {
    window.removeEventListener("pointermove", this.onWindowPointerMove, true);
    window.removeEventListener("pointerup", this.onWindowPointerUp, true);
    window.removeEventListener("pointercancel", this.onWindowPointerCancel, true);
    this.workspace?.classList.remove("is-interacting");
  }

  private cancelInteraction(silent = false): void {
    const interaction = this.interaction;
    if (interaction === null) return;
    this.stopInteractionListeners();
    this.interaction = null;
    const restore =
      "origin" in interaction && (interaction.type === "move" || interaction.type === "resize" || interaction.type === "rotate" || interaction.type === "vertex")
        ? interaction.recorded
        : false;
    if (restore && "origin" in interaction) {
      this.doc = cloneEditorDocument(interaction.origin.document);
      this.selection = interaction.origin.selectedIds.filter((id) => findLayer(this.doc, id) !== undefined);
      this.persistDocument();
      this.renderStage();
      this.updateWorkspaceChrome();
      if (!silent) this.notify(this.t("Изменение отменено", "Change cancelled"));
    } else {
      this.renderOverlay();
    }
  }

  private handleInteractionMove(event: PointerEvent): void {
    const interaction = this.interaction;
    if (interaction === null) return;
    event.preventDefault();
    switch (interaction.type) {
      case "pan": {
        this.panX = interaction.basePanX + (event.clientX - interaction.startClient.x);
        this.panY = interaction.basePanY + (event.clientY - interaction.startClient.y);
        this.renderStage();
        this.updateWorkspaceChrome();
        break;
      }
      case "move": {
        const world = this.clientToWorld(event.clientX, event.clientY);
        const dx = world.x - interaction.startWorld.x;
        const dy = world.y - interaction.startWorld.y;
        if (!interaction.moved) {
          if (Math.hypot(dx, dy) * this.zoom < 2) return;
          interaction.moved = true;
          if (!interaction.recorded) {
            this.history.record(interaction.origin);
            interaction.recorded = true;
          }
        }
        const primaryBase =
          findLayer(interaction.baseDoc, interaction.clickId) ??
          interaction.baseDoc.layers.find((layer) => interaction.ids.includes(layer.id));
        let adjustX = 0;
        let adjustY = 0;
        interaction.guidesX = [];
        interaction.guidesY = [];
        if (primaryBase !== undefined && this.doc.grid.snap && !event.ctrlKey && !event.metaKey) {
          const candidate: Rect = {
            x: primaryBase.x + dx,
            y: primaryBase.y + dy,
            width: primaryBase.width,
            height: primaryBase.height,
          };
          const snapped = snapRect(candidate, {
            gridSize: this.doc.grid.size,
            threshold: this.doc.grid.threshold / this.zoom,
            targets: interaction.snapTargets,
            viewport: interaction.viewport,
          });
          adjustX = snapped.rect.x - candidate.x;
          adjustY = snapped.rect.y - candidate.y;
          if (snapped.guidesX.length > 0) interaction.guidesX = [...snapped.guidesX];
          if (snapped.guidesY.length > 0) interaction.guidesY = [...snapped.guidesY];
        }
        const ids = new Set(interaction.ids);
        const layers = interaction.baseDoc.layers.map((layer) => {
          if (!ids.has(layer.id)) return layer;
          return {
            ...layer,
            x: roundNumber(layer.x + dx + adjustX, 2),
            y: roundNumber(layer.y + dy + adjustY, 2),
          };
        });
        this.doc = docWithLayers(interaction.baseDoc, layers);
        for (const layer of this.doc.layers) {
          if (ids.has(layer.id)) updateEditorLayerElement(layer, { rebuild: false });
        }
        this.renderOverlay();
        break;
      }
      case "resize": {
        const dx = (event.clientX - interaction.startClient.x) / this.zoom;
        const dy = (event.clientY - interaction.startClient.y) / this.zoom;
        if (!interaction.moved) {
          if (Math.hypot(dx, dy) < 0.5) return;
          interaction.moved = true;
          if (!interaction.recorded) {
            this.history.record(interaction.origin);
            interaction.recorded = true;
          }
        }
        const base = interaction.baseLayer;
        let rect = resizeRect(layerRect(base), interaction.handle, dx, dy, {
          rotation: base.rotation,
          keepAspect: event.shiftKey || base.preserveAspect,
          fromCenter: event.altKey,
          minSize: 4,
        });
        interaction.guidesX = [];
        interaction.guidesY = [];
        if (this.doc.grid.snap && !event.ctrlKey && !event.metaKey && base.rotation === 0) {
          const snapped = snapResizeRect(rect, interaction.handle, {
            gridSize: this.doc.grid.size,
            threshold: this.doc.grid.threshold / this.zoom,
            targets: interaction.snapTargets,
            viewport: interaction.viewport,
            minSize: 4,
          });
          rect = snapped.rect;
          interaction.guidesX = [...snapped.guidesX];
          interaction.guidesY = [...snapped.guidesY];
        }
        const resized = resizeLayer(base, rect);
        const merged: EditorLayer = { ...base, ...resized };
        this.doc = replaceLayer(this.doc, merged);
        const rebuild =
          merged.kind === "polygon" ||
          merged.kind === "star" ||
          merged.kind === "line" ||
          merged.kind === "arrow" ||
          merged.kind === "path";
        updateEditorLayerElement(merged, { rebuild });
        this.renderOverlay();
        break;
      }
      case "rotate": {
        const world = this.clientToWorld(event.clientX, event.clientY);
        if (!interaction.moved) {
          interaction.moved = true;
          if (!interaction.recorded) {
            this.history.record(interaction.origin);
            interaction.recorded = true;
          }
        }
        const angle = pointerAngleDeg(interaction.center, world);
        const delta = angleDeltaDeg(interaction.startAngle, angle);
        let rotation = interaction.baseLayer.rotation + delta;
        rotation = event.shiftKey ? snapAngleDeg(rotation, 15) : roundNumber(rotation, 1);
        const merged: EditorLayer = { ...interaction.baseLayer, rotation };
        this.doc = replaceLayer(this.doc, merged);
        updateEditorLayerElement(merged, { rebuild: false });
        this.renderOverlay();
        break;
      }
      case "vertex": {
        const dx = event.clientX - interaction.startClient.x;
        const dy = event.clientY - interaction.startClient.y;
        if (!interaction.moved) {
          if (Math.hypot(dx, dy) < 1) return;
          interaction.moved = true;
          if (!interaction.recorded) {
            this.history.record(interaction.origin);
            interaction.recorded = true;
          }
        }
        const local = worldDeltaToLocal(dx, dy, {
          rotation: interaction.baseLayer.rotation,
          scaleX: interaction.baseLayer.scaleX,
          scaleY: interaction.baseLayer.scaleY,
          zoom: this.zoom,
        });
        const basePoint = interaction.baseLayer.points[interaction.index];
        if (basePoint === undefined) return;
        this.doc = updateLayerVertex(this.doc, interaction.layerId, interaction.index, {
          x: basePoint.x + local.x,
          y: basePoint.y + local.y,
        });
        const updated = findLayer(this.doc, interaction.layerId);
        if (updated !== undefined) updateEditorLayerElement(updated, { rebuild: true });
        this.renderOverlay();
        break;
      }
      case "marquee": {
        interaction.currentWorld = this.clientToWorld(event.clientX, event.clientY);
        this.renderOverlay();
        break;
      }
      case "draw": {
        const world = this.clientToWorld(event.clientX, event.clientY);
        interaction.currentWorld = world;
        interaction.shift = event.shiftKey;
        if (interaction.kind === "freeform") {
          const last = interaction.points[interaction.points.length - 1];
          if (last === undefined || Math.hypot(world.x - last.x, world.y - last.y) * this.zoom >= 3) {
            if (interaction.points.length < 500) interaction.points.push(world);
          }
        }
        this.renderOverlay();
        break;
      }
    }
  }

  private handleInteractionUp(event: PointerEvent): void {
    const interaction = this.interaction;
    if (interaction === null) return;
    event.preventDefault();
    this.stopInteractionListeners();
    this.interaction = null;
    switch (interaction.type) {
      case "pan":
        this.updateWorkspaceChrome();
        return;
      case "move":
      case "resize":
      case "rotate":
      case "vertex": {
        if (interaction.moved) {
          this.persistDocument();
          this.updateWorkspaceChrome();
          this.bridge.refreshInspector();
        }
        this.renderOverlay();
        return;
      }
      case "marquee": {
        this.finishMarquee(interaction);
        return;
      }
      case "draw": {
        this.finishDraw(interaction);
        return;
      }
    }
  }

  private finishMarquee(interaction: Extract<Interaction, { type: "marquee" }>): void {
    const rect = normalizeRect(
      interaction.startWorld.x,
      interaction.startWorld.y,
      interaction.currentWorld.x,
      interaction.currentWorld.y,
    );
    const hitIds = this.doc.layers
      .filter((layer) => {
        if (layer.hidden) return false;
        const layerBox = layerRect(layer);
        return (
          layerBox.x < rect.x + rect.width &&
          layerBox.x + layerBox.width > rect.x &&
          layerBox.y < rect.y + rect.height &&
          layerBox.y + layerBox.height > rect.y
        );
      })
      .map((layer) => layer.id);
    let next = hitIds;
    if (interaction.additive) {
      const merged = new Set(interaction.baseSelection);
      for (const id of hitIds) merged.add(id);
      next = [...merged];
    }
    this.renderOverlay();
    if (next.length === 0 && !interaction.additive) {
      this.selectLayers([]);
      return;
    }
    this.applySelection(next, false);
  }

  private finishDraw(interaction: Extract<Interaction, { type: "draw" }>): void {
    const start = interaction.startWorld;
    const end = interaction.currentWorld;
    const kind = interaction.kind;
    if (kind === "freeform") {
      const points = interaction.points;
      if (points.length < 3) {
        this.notify(this.t("Нарисуйте контур подольше", "Draw a longer contour"));
        this.renderOverlay();
        return;
      }
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const point of points) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
      const width = Math.max(8, roundNumber(maxX - minX, 2));
      const height = Math.max(8, roundNumber(maxY - minY, 2));
      const localPoints = points.map((point) => ({
        x: roundNumber(clampNumber(point.x - minX, 0, width), 2),
        y: roundNumber(clampNumber(point.y - minY, 0, height), 2),
      }));
      const count = this.doc.layers.filter((layer) => layer.kind === "polygon").length + 1;
      const layer = createEditorLayer(
        "polygon",
        { x: roundNumber(minX, 2), y: roundNumber(minY, 2), width, height },
        {
          name: `Freeform ${count}`,
          points: localPoints,
          band: this.newBand,
          fill: "rgba(122, 162, 255, 0.28)",
          stroke: "rgba(190, 214, 255, 0.9)",
          strokeWidth: 1.5,
        },
      );
      this.insertLayer(layer);
      return;
    }

    let x2 = end.x;
    let y2 = end.y;
    let dx = end.x - start.x;
    let dy = end.y - start.y;
    if (interaction.shift) {
      if (kind === "line" || kind === "arrow") {
        const length = Math.hypot(dx, dy);
        const angle = snapAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI, 45);
        const radians = (angle * Math.PI) / 180;
        x2 = start.x + Math.cos(radians) * length;
        y2 = start.y + Math.sin(radians) * length;
      } else {
        const size = Math.max(Math.abs(dx), Math.abs(dy));
        x2 = start.x + (dx < 0 ? -size : size);
        y2 = start.y + (dy < 0 ? -size : size);
      }
      dx = x2 - start.x;
      dy = y2 - start.y;
    }
    let rect = normalizeRect(start.x, start.y, x2, y2);
    const tiny = Math.abs(dx) * this.zoom < 6 && Math.abs(dy) * this.zoom < 6;
    if (tiny) {
      const size = DEFAULT_DRAW_SIZE[kind];
      rect = {
        x: roundNumber(start.x, 2),
        y: roundNumber(start.y, 2),
        width: size.width,
        height: size.height,
      };
    }
    if (this.doc.grid.snap) {
      const targets = this.doc.layers.filter((layer) => !layer.hidden).map(layerRect);
      const snapped = snapRect(rect, {
        gridSize: this.doc.grid.size,
        threshold: this.doc.grid.threshold / this.zoom,
        targets,
        viewport: this.viewportSize(),
      });
      rect = snapped.rect;
    }
    const width = Math.max(4, roundNumber(rect.width, 2));
    const height = Math.max(4, roundNumber(rect.height, 2));
    const count = this.doc.layers.filter((layer) => layer.kind === kind).length + 1;
    const label = this.t(TOOL_META[kind].ru, TOOL_META[kind].en);
    const directHost =
      this.hostPinned && this.hostSurfaceElement?.isConnected === true
        ? this.hostBindingFor(this.hostSurfaceElement)
        : null;
    const overrides: Partial<EditorLayer> & { points?: Point[] } = {
      name: `${label} ${count}`,
      band: this.newBand,
      host: directHost !== null && this.rectTouchesRect(rect, directHost) ? directHost : null,
    };
    if (kind === "star") {
      overrides.star = { points: this.starCount, innerRatio: this.starInner };
      overrides.points = starPoints(this.starCount, this.starInner, width, height);
    } else if (kind === "polygon") {
      overrides.points = regularPolygonPoints(this.polygonSides, width, height);
    } else if (kind === "line" || kind === "arrow") {
      overrides.points = [
        {
          x: roundNumber(clampNumber(start.x - rect.x, 0, width), 2),
          y: roundNumber(clampNumber(start.y - rect.y, 0, height), 2),
        },
        {
          x: roundNumber(clampNumber(x2 - rect.x, 0, width), 2),
          y: roundNumber(clampNumber(y2 - rect.y, 0, height), 2),
        },
      ];
    }
    const layer = createEditorLayer(
      kind,
      { x: rect.x, y: rect.y, width, height },
      overrides as Parameters<typeof createEditorLayer>[2],
    );
    this.insertLayer(layer);
  }

  /* ---------------------------------------------------------------------- */
  /* Overlay rendering (selection, handles, vertices, guides, previews)      */
  /* ---------------------------------------------------------------------- */

  private renderOverlay(): void {
    const hosts = ensureEditorHosts();
    if (hosts === null) return;
    this.syncHostedLayers(true);
    const overlay = hosts.overlay;
    overlay.replaceChildren();
    if (!this.active) {
      this.removePointPanel();
      return;
    }

    if (this.hostPinned && this.hostSurfaceElement?.isConnected === true) {
      const hostRect = this.hostRectWorld(this.hostSurfaceElement);
      const hostLabel = this.hostLabelValue || this.labelForElement(this.hostSurfaceElement);
      overlay.append(
        h(
          "div",
          {
            class: "editor-host-outline",
            style: {
              left: `${hostRect.x}px`,
              top: `${hostRect.y}px`,
              width: `${hostRect.width}px`,
              height: `${hostRect.height}px`,
            },
          },
          h("span", {
            class: "editor-host-outline-label",
            text: this.t(`Опорная поверхность: ${hostLabel}`, `Host surface: ${hostLabel}`),
            style: hostRect.y < 22 ? { top: "3px", left: "132px" } : undefined,
          }),
        ),
      );
    }

    const selectedSet = new Set(this.selection);
    const selectedLayers = this.doc.layers.filter((layer) => selectedSet.has(layer.id));
    const single = selectedLayers.length === 1 ? selectedLayers[0] : undefined;

    for (const layer of selectedLayers) {
      if (layer.hidden) continue;
      const outline = h("div", {
        class: `editor-layer-outline ${single !== undefined ? "is-primary" : ""} ${layer.locked ? "is-locked" : ""}`,
        style: {
          left: `${layer.x}px`,
          top: `${layer.y}px`,
          width: `${layer.width}px`,
          height: `${layer.height}px`,
          transform: layerTransform(layer) || "none",
          transformOrigin: layer.origin,
        },
      });
      outline.dataset.editorOutlineId = layer.id;
      if (single !== undefined && single.id === layer.id) {
        let measure = `${roundNumber(layer.width, 0)} × ${roundNumber(layer.height, 0)}`;
        if (this.interaction?.type === "rotate") measure = `${roundNumber(layer.rotation, 1)}°`;
        outline.append(h("span", { class: "editor-layer-measure", text: measure }));
        if (!layer.locked) {
          for (const handle of RESIZE_HANDLES) {
            const handleEl = h("span", {
              class: `editor-layer-handle is-${handle}`,
              attrs: { "data-editor-handle": `resize:${handle}`, title: this.t("Изменить размер", "Resize") },
            });
            outline.append(handleEl);
          }
          outline.append(
            h("span", {
              class: "editor-layer-rotate",
              attrs: { "data-editor-handle": "rotate", title: this.t("Повернуть (Shift — 15°)", "Rotate (Shift — 15°)") },
              text: "↻",
            }),
          );
        } else {
          outline.append(h("span", { class: "editor-layer-lock-badge", text: this.t("замок", "locked") }));
        }
        const showVertices =
          isPointLayer(layer.kind) &&
          !layer.locked &&
          (this.tool === "vertex" || this.subTab === "points");
        if (showVertices) {
          const markerSizes = normalisePointSizes(layer.pointSizes, layer.points.length);
          layer.points.forEach((point, index) => {
            const activeVertex =
              this.vertexLayerId === layer.id && this.vertexIndex === index;
            const marker = Math.max(11, markerSizes[index] ?? DEFAULT_POINT_SIZE);
            outline.append(
              h("span", {
                class: `editor-vertex-handle ${activeVertex ? "is-active" : ""}`,
                attrs: {
                  "data-editor-handle": `vertex:${index}`,
                  title: `${this.t("Точка", "Point")} ${index + 1}: ${roundNumber(point.x, 1)}, ${roundNumber(point.y, 1)} · ${roundNumber(markerSizes[index] ?? DEFAULT_POINT_SIZE, 1)} px`,
                },
                style: {
                  left: `${point.x}px`,
                  top: `${point.y}px`,
                  width: `${marker}px`,
                  height: `${marker}px`,
                  margin: `${-marker / 2}px 0 0 ${-marker / 2}px`,
                },
              }),
            );
          });
          const total = layer.points.length;
          const edgeCount = layer.kind === "polygon" || layer.kind === "star" ? total : total - 1;
          for (let index = 0; index < edgeCount; index += 1) {
            const a = layer.points[index];
            const b = layer.points[(index + 1) % total];
            if (a === undefined || b === undefined) continue;
            outline.append(
              h("span", {
                class: "editor-vertex-add",
                attrs: {
                  "data-editor-handle": `add-vertex:${index}`,
                  title: this.t("Добавить точку", "Add point"),
                },
                style: { left: `${(a.x + b.x) / 2}px`, top: `${(a.y + b.y) / 2}px` },
                text: "+",
              }),
            );
          }
        }
      }
      overlay.append(outline);
    }

    if (this.hoverLayerId !== null && !selectedSet.has(this.hoverLayerId)) {
      const hover = findLayer(this.doc, this.hoverLayerId);
      if (hover !== undefined && !hover.hidden) {
        overlay.append(
          h("div", {
            class: "editor-layer-hover",
            style: {
              left: `${hover.x}px`,
              top: `${hover.y}px`,
              width: `${hover.width}px`,
              height: `${hover.height}px`,
              transform: layerTransform(hover) || "none",
              transformOrigin: hover.origin,
            },
          }),
        );
      }
    }

    this.syncPointPanel();

    const interaction = this.interaction;
    if (interaction === null) return;
    if (isSnapInteraction(interaction)) {
      for (const x of interaction.guidesX) {
        overlay.append(
          h("div", {
            class: "editor-guide is-vertical",
            style: { left: `${x}px`, top: "0px", width: "1px", height: `${interaction.viewport.height}px` },
          }),
        );
      }
      for (const y of interaction.guidesY) {
        overlay.append(
          h("div", {
            class: "editor-guide is-horizontal",
            style: { left: "0px", top: `${y}px`, width: `${interaction.viewport.width}px`, height: "1px" },
          }),
        );
      }
    }
    if (interaction.type === "marquee") {
      const rect = normalizeRect(
        interaction.startWorld.x,
        interaction.startWorld.y,
        interaction.currentWorld.x,
        interaction.currentWorld.y,
      );
      overlay.append(
        h("div", {
          class: "editor-marquee",
          style: {
            left: `${rect.x}px`,
            top: `${rect.y}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          },
        }),
      );
    }
    if (interaction.type === "draw") {
      const rect = this.drawPreviewRect(interaction);
      overlay.append(
        h("div", {
          class: "editor-draw-preview",
          style: {
            left: `${rect.x}px`,
            top: `${rect.y}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          },
        }),
      );
      if (interaction.kind === "freeform" && interaction.points.length > 1) {
        const viewport = this.viewportSize();
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "editor-freeform-preview");
        svg.setAttribute("width", String(viewport.width));
        svg.setAttribute("height", String(viewport.height));
        svg.style.left = "0";
        svg.style.top = "0";
        const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        polyline.setAttribute("points", pointsToAttr(interaction.points));
        polyline.setAttribute("fill", "rgba(122, 162, 255, 0.14)");
        polyline.setAttribute("stroke", "var(--accent, #7aa2ff)");
        polyline.setAttribute("stroke-width", String(1.5 / this.zoom));
        svg.append(polyline);
        overlay.append(svg);
      }
    }
  }

  private drawPreviewRect(interaction: Extract<Interaction, { type: "draw" }>): Rect {
    const kind = interaction.kind;
    const start = interaction.startWorld;
    if (kind === "freeform") {
      const points = interaction.points;
      if (points.length === 0) return normalizeRect(start.x, start.y, start.x, start.y);
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const point of points) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
      return normalizeRect(minX, minY, maxX, maxY);
    }
    let end = interaction.currentWorld;
    if (interaction.shift) {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      if (kind === "line" || kind === "arrow") {
        const length = Math.hypot(dx, dy);
        const angle = snapAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI, 45);
        const radians = (angle * Math.PI) / 180;
        end = { x: start.x + Math.cos(radians) * length, y: start.y + Math.sin(radians) * length };
      } else {
        const size = Math.max(Math.abs(dx), Math.abs(dy));
        end = { x: start.x + (dx < 0 ? -size : size), y: start.y + (dy < 0 ? -size : size) };
      }
    }
    return normalizeRect(start.x, start.y, end.x, end.y);
  }

  /* ---------------------------------------------------------------------- */
  /* Keyboard                                                               */
  /* ---------------------------------------------------------------------- */

  handleKey(event: KeyboardEvent): boolean {
    if (!this.active) return false;
    const target = event.target;
    if (isEditableTarget(target)) return false;
    if (event.code === "Space") {
      if (target instanceof Element && target.closest("button, a, [role='button']") !== null) return false;
      this.spaceDown = true;
      this.workspace?.classList.add("is-space");
      event.preventDefault();
      return true;
    }
    const key = event.key;
    const lower = key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;
    const alt = event.altKey;

    if (mod) {
      if (lower === "z") {
        // While a live shell element is selected, Ctrl+Z belongs to the
        // element's own draft/undo stack in ShellInspector.
        if (this.selection.length === 0 && this.bridge.selectedElement() !== null) return false;
        if (event.shiftKey !== true && !this.history.canUndo) return true;
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) this.redoVisual();
        else this.undoVisual();
        return true;
      }
      if (lower === "y") {
        if (this.selection.length === 0 && this.bridge.selectedElement() !== null) return false;
        event.preventDefault();
        event.stopPropagation();
        this.redoVisual();
        return true;
      }
      if (lower === "d") {
        if (this.selection.length === 0) return false;
        event.preventDefault();
        this.duplicateSelectedLayers();
        return true;
      }
      if (lower === "c") {
        if (this.selection.length === 0) return false;
        event.preventDefault();
        this.copySelectedLayers();
        return true;
      }
      if (lower === "v") {
        if (this.clipboardLayers.length === 0) return false;
        event.preventDefault();
        this.pasteLayers();
        return true;
      }
      if (lower === "a") {
        event.preventDefault();
        this.selectLayers(this.doc.layers.filter((layer) => !layer.hidden).map((layer) => layer.id));
        return true;
      }
      if (lower === "g") {
        event.preventDefault();
        if (event.shiftKey) this.ungroupSelected();
        else this.groupSelected();
        return true;
      }
      if (lower === "s") {
        event.preventDefault();
        if (this.selection.length > 0) {
          this.persistDocument();
          this.notify(this.t("Слои холста сохранены", "Canvas layers saved"));
        } else if (this.bridge.selectedElement() !== null) {
          this.bridge.saveElement();
        }
        return true;
      }
      if (key === "0") {
        event.preventDefault();
        this.resetZoom();
        return true;
      }
      if (key === "=" || key === "+") {
        event.preventDefault();
        this.applyZoom(this.zoom * 1.15);
        return true;
      }
      if (key === "-") {
        event.preventDefault();
        this.applyZoom(this.zoom / 1.15);
        return true;
      }
      return false;
    }

    if (alt) return false;

    if (key === "Escape") {
      if (this.interaction !== null) {
        event.preventDefault();
        this.cancelInteraction();
        return true;
      }
      if (this.hostPlacement !== null) {
        event.preventDefault();
        this.cancelHostPlacement();
        this.bridge.refreshInspector();
        return true;
      }
      if (this.tool !== "select") {
        event.preventDefault();
        this.setTool("select");
        this.bridge.refreshInspector();
        return true;
      }
      if (this.vertexIndex !== null) {
        event.preventDefault();
        this.vertexIndex = null;
        this.vertexLayerId = null;
        this.renderOverlay();
        return true;
      }
      if (this.selection.length > 0) {
        event.preventDefault();
        this.selectLayers([]);
        return true;
      }
      return false;
    }

    if (key === "Delete" || key === "Backspace") {
      if (this.selection.length === 0) return false;
      event.preventDefault();
      const single = this.selectedLayers().length === 1 ? this.selectedLayers()[0] : undefined;
      if (
        single !== undefined &&
        isPointLayer(single.kind) &&
        this.vertexIndex !== null &&
        this.vertexLayerId === single.id &&
        this.tool === "vertex"
      ) {
        this.recordHistory();
        this.deleteVertex(single.id, this.vertexIndex);
        return true;
      }
      this.deleteSelectedLayers();
      return true;
    }

    if (key.startsWith("Arrow")) {
      const step = event.shiftKey ? 10 : 1;
      const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
      const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
      if (dx === 0 && dy === 0) return false;
      if (this.selection.length > 0) {
        event.preventDefault();
        this.recordHistory();
        const ids = new Set(this.selection);
        this.doc = docWithLayers(
          this.doc,
          this.doc.layers.map((layer) =>
            ids.has(layer.id) && !layer.locked
              ? { ...layer, x: roundNumber(layer.x + dx, 2), y: roundNumber(layer.y + dy, 2) }
              : layer,
          ),
        );
        for (const layer of this.doc.layers) {
          if (ids.has(layer.id)) updateEditorLayerElement(layer, { rebuild: false });
        }
        this.persistDocument();
        this.renderOverlay();
        this.bridge.refreshInspector();
        return true;
      }
      if (this.bridge.selectedElement() !== null) {
        event.preventDefault();
        this.bridge.nudgeElement(dx, dy);
        return true;
      }
      return false;
    }

    const toolShortcuts: Record<string, EditorTool> = {
      v: "select",
      m: "marquee",
      a: "vertex",
      h: "hand",
      p: "panel",
      r: "rect",
      o: "ellipse",
      l: "line",
      e: "arrow",
      g: "polygon",
      s: "star",
      t: "text",
      f: "freeform",
    };
    const shortcutTool = toolShortcuts[lower];
    if (shortcutTool !== undefined) {
      event.preventDefault();
      this.setTool(shortcutTool);
      if (shortcutTool === "vertex" || this.subTab === "points") this.bridge.refreshInspector();
      return true;
    }
    return false;
  }
}
