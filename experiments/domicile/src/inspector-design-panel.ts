/**
 * Property panel for the visual editor. Rendered inside the inspector's
 * "Design" tab: layer tree, detected shell surfaces, geometry, transform,
 * appearance, effects, point/vertex editing, typography and project tools.
 * Works for custom layers and for live shell elements selected in edit mode.
 */

import { h, icon } from "./dom";
import {
  clampNumber,
  defaultTransform,
  roundNumber,
  type Rect,
  type TransformState,
} from "./inspector-geometry";
import {
  DEFAULT_POINT_SIZE,
  isPointLayer,
  minVertexCount,
  normalisePointSizes,
  type EditorDocument,
  type EditorLayer,
  type EditorLayerKind,
  type ReorderAction,
} from "./inspector-editor-model";

export type EditorTool =
  | "select"
  | "marquee"
  | "vertex"
  | "hand"
  | "panel"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "polygon"
  | "star"
  | "text"
  | "freeform";

export type DesignSubTab =
  | "layers"
  | "geometry"
  | "transform"
  | "appearance"
  | "effects"
  | "points"
  | "text"
  | "project";

export type ShellSurfaceItem = {
  element: HTMLElement;
  label: string;
  hidden: boolean;
};

export type LayerResizePatch = Partial<Rect> & {
  pathWidth?: number;
  pathHeight?: number;
};

export type DesignPanelHost = {
  t(ru: string, en: string): string;
  document(): EditorDocument;
  selectedLayers(): EditorLayer[];
  selectedIds(): string[];
  selectedElement(): HTMLElement | null;
  activeSubTab(): DesignSubTab;
  setSubTab(tab: DesignSubTab): void;
  isWorkspaceActive(): boolean;
  openWorkspace(): void;
  activeTool(): EditorTool;
  setTool(tool: EditorTool): void;
  recordHistory(): void;
  updateLayer(id: string, patch: Partial<EditorLayer>, options?: { rebuild?: boolean; refresh?: boolean }): void;
  resizeLayerFromBase(id: string, base: EditorLayer, rect: LayerResizePatch): void;
  setLayerZOrder(id: string, z: number): void;
  refreshPanel(): void;
  refreshOverlay(): void;
  notify(message: string): void;
  selectLayers(ids: string[]): void;
  selectLayerRow(id: string, additive: boolean): void;
  selectElement(element: HTMLElement): void;
  toggleLayerHidden(id: string): void;
  toggleLayerLocked(id: string): void;
  duplicateSelectedLayers(): void;
  copySelectedLayers(): void;
  pasteLayers(): void;
  deleteSelectedLayers(): void;
  groupSelected(): void;
  ungroupSelected(): void;
  reorderSelected(action: ReorderAction): void;
  applyStar(id: string, count: number, innerRatio: number): void;
  applyPolygon(id: string, sides: number): void;
  applyEllipse(id: string): void;
  arrangePoints(id: string, count: number): void;
  updateVertex(id: string, index: number, x: number, y: number): void;
  updateVertexSize(id: string, index: number, size: number): void;
  addVertex(id: string): void;
  deleteVertex(id: string, index: number): void;
  setSelectedVertex(layerId: string, index: number | null): void;
  selectedVertex(): { layerId: string; index: number } | null;
  shellSurfaces(): ShellSurfaceItem[];
  toggleHiddenForElement(element: HTMLElement): void;
  hostElement(): HTMLElement | null;
  hostLabel(): string;
  isHostPinned(): boolean;
  hostPointCount(): number;
  setHostPointCount(value: number): void;
  placementStatus(): { active: boolean; kind: "points" | "polygon"; current: number; target: number } | null;
  pinHost(element?: HTMLElement | null): void;
  unpinHost(): void;
  createHostShape(kind: "points" | "polygon" | "star"): void;
  startHostPlacement(kind: "points" | "polygon"): void;
  cancelHostPlacement(): void;
  openImagePicker(kind: "raster" | "svg"): void;
  openProjectPicker(): void;
  exportProject(): void;
  importProjectText(raw: string): void;
  resetAllLayers(): void;
  resetDesignSettings(): void;
  insertSvgCode(raw: string): boolean;
  insertPathData(raw: string): boolean;
  setElementStyle(property: string, value: string): void;
  getElementStyle(property: string): string;
  getElementTransform(): TransformState;
  setElementTransform(state: TransformState): void;
  resetElementStyle(): void;
  saveElement(): void;
  toggleElementHidden(hidden: boolean): void;
  isElementHidden(): boolean;
};

const KIND_LABELS: Record<EditorLayerKind, [string, string]> = {
  panel: ["Панель", "Panel"],
  rect: ["Прямоугольник", "Rectangle"],
  ellipse: ["Эллипс", "Ellipse"],
  line: ["Линия", "Line"],
  arrow: ["Стрелка", "Arrow"],
  polygon: ["Полигон", "Polygon"],
  points: ["Точки", "Points"],
  star: ["Звезда", "Star"],
  path: ["SVG path", "SVG path"],
  text: ["Текст", "Text"],
  image: ["Изображение", "Image"],
  svg: ["SVG", "SVG"],
};

const KIND_ICONS: Record<EditorLayerKind, string> = {
  panel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="4"/><path d="M3 9h18"/></svg>',
  rect: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="5" width="16" height="14" rx="1"/></svg>',
  ellipse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="12" rx="9" ry="7"/></svg>',
  line: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20 20 4"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20 20 4M20 4h-7M20 4v7"/></svg>',
  polygon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 3 8 6-3 11H7L4 9l8-6Z"/></svg>',
  points: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="7" r="2.2"/><circle cx="17" cy="6" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="17" r="2.2"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>',
  path: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 18c4-12 12 6 16-10"/><circle cx="4" cy="18" r="1.5" fill="currentColor"/><circle cx="20" cy="8" r="1.5" fill="currentColor"/></svg>',
  text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5h14M12 5v14M9 19h6"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>',
  svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 15 3-4 3 3 2-2 3 4"/></svg>',
};

const SHADOW_PRESETS: readonly (readonly [string, string, string])[] = [
  ["none", "Без тени", "No shadow"],
  ["0 18px 48px rgba(0, 0, 0, 0.35)", "Мягкая", "Soft"],
  ["0 24px 70px rgba(0, 0, 0, 0.55)", "Глубокая", "Deep"],
  ["0 0 24px rgba(122, 162, 255, 0.55)", "Свечение", "Glow"],
  ["0 2px 0 rgba(0, 0, 0, 0.45)", "Жёсткая", "Hard"],
];

const colorToHex = (value: string): string | null => {
  const text = value.trim();
  if (text === "") return null;
  const short = /^#([0-9a-f]{3})$/i.exec(text);
  if (short !== null) {
    return `#${(short[1] ?? "").split("").map((part) => part + part).join("")}`.toLowerCase();
  }
  const hex = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(text);
  if (hex !== null) return `#${hex[1]}`.toLowerCase();
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(text);
  if (rgb !== null) {
    const parts = [rgb[1], rgb[2], rgb[3]].map((part) =>
      Math.max(0, Math.min(255, Math.round(Number(part)))).toString(16).padStart(2, "0"),
    );
    return `#${parts.join("")}`;
  }
  return null;
};

const pxNumber = (value: string): string => {
  const text = value.trim();
  if (text === "" || text === "auto" || text === "none") return "";
  const match = /^(-?(?:\d+\.?\d*|\.\d+))px$/.exec(text);
  if (match !== null) return String(roundNumber(Number(match[1]), 2));
  const numeric = /^(-?(?:\d+\.?\d*|\.\d+))$/.exec(text);
  if (numeric !== null) return String(roundNumber(Number(numeric[1]), 2));
  return "";
};

const bindHistory = (host: DesignPanelHost, element: HTMLElement): void => {
  let recorded = false;
  const record = (): void => {
    if (recorded) return;
    recorded = true;
    host.recordHistory();
  };
  element.addEventListener("input", record);
  element.addEventListener("change", record);
  element.addEventListener("blur", () => {
    recorded = false;
  });
};

const numberField = (
  host: DesignPanelHost,
  options: {
    label: string;
    value: string | number;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    placeholder?: string;
    title?: string;
    onInput: (raw: string, parsed: number | null, input: HTMLInputElement) => void;
  },
): HTMLElement => {
  const input = h("input", {
    class: "inspector-input design-number",
    attrs: {
      type: "number",
      value: String(options.value),
      min: options.min,
      max: options.max,
      step: options.step ?? 1,
      placeholder: options.placeholder ?? "",
      spellcheck: "false",
      "aria-label": options.label,
      title: options.title ?? options.label,
    },
  }) as HTMLInputElement;
  bindHistory(host, input);
  input.addEventListener("input", () => {
    const raw = input.value;
    const parsed = raw.trim() === "" ? null : Number(raw);
    if (parsed !== null && !Number.isFinite(parsed)) return;
    options.onInput(raw, parsed, input);
  });
  return h(
    "label",
    { class: "design-field" },
    h("span", { class: "design-field-label", text: options.label }),
    h(
      "span",
      { class: "design-input-wrap" },
      input,
      options.unit === undefined ? null : h("span", { class: "design-unit", text: options.unit }),
    ),
  );
};

const textField = (
  host: DesignPanelHost,
  options: {
    label?: string;
    value: string;
    placeholder?: string;
    mono?: boolean;
    title?: string;
    onInput: (value: string, input: HTMLInputElement) => void;
  },
): HTMLElement => {
  const input = h("input", {
    class: `inspector-input ${options.mono === true ? "inspector-input-mono" : ""} design-text`,
    attrs: {
      type: "text",
      value: options.value,
      placeholder: options.placeholder ?? "",
      spellcheck: "false",
      "aria-label": options.label ?? options.placeholder ?? "value",
      title: options.title ?? options.label ?? "",
    },
  }) as HTMLInputElement;
  bindHistory(host, input);
  input.addEventListener("input", () => options.onInput(input.value, input));
  if (options.label === undefined) return input;
  return h(
    "label",
    { class: "design-field design-field-wide" },
    h("span", { class: "design-field-label", text: options.label }),
    h("span", { class: "design-input-wrap" }, input),
  );
};

const textAreaField = (
  host: DesignPanelHost,
  options: {
    label?: string;
    value: string;
    rows?: number;
    placeholder?: string;
    onInput: (value: string, area: HTMLTextAreaElement) => void;
  },
): HTMLElement => {
  const area = h("textarea", {
    class: "inspector-code design-textarea",
    attrs: {
      rows: String(options.rows ?? 4),
      placeholder: options.placeholder ?? "",
      spellcheck: "false",
      "aria-label": options.label ?? "text",
    },
  }) as HTMLTextAreaElement;
  area.value = options.value;
  bindHistory(host, area);
  area.addEventListener("input", () => options.onInput(area.value, area));
  if (options.label === undefined) return area;
  return h(
    "label",
    { class: "design-field design-field-wide design-field-column" },
    h("span", { class: "design-field-label", text: options.label }),
    area,
  );
};

const colorField = (
  host: DesignPanelHost,
  label: string,
  value: string,
  onInput: (value: string) => void,
): HTMLElement => {
  const text = h("input", {
    class: "inspector-input design-color-text",
    attrs: {
      type: "text",
      value,
      spellcheck: "false",
      "aria-label": label,
      placeholder: "transparent",
    },
  }) as HTMLInputElement;
  const picker = h("input", {
    class: "inspector-color-input design-color-picker",
    attrs: {
      type: "color",
      value: colorToHex(value) ?? "#7aa2ff",
      "aria-label": label,
      title: label,
    },
  }) as HTMLInputElement;
  bindHistory(host, text);
  bindHistory(host, picker);
  text.addEventListener("input", () => {
    const next = text.value.trim();
    const hex = colorToHex(next);
    if (hex !== null) picker.value = hex;
    onInput(next);
  });
  picker.addEventListener("input", () => {
    text.value = picker.value;
    onInput(picker.value);
  });
  return h(
    "label",
    { class: "design-field design-field-color" },
    h("span", { class: "design-field-label", text: label }),
    h("span", { class: "design-input-wrap" }, text, picker),
  );
};

const sliderField = (
  host: DesignPanelHost,
  options: {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    suffix?: string;
    onInput: (value: number) => void;
  },
): HTMLElement => {
  const step = options.step ?? 1;
  const range = h("input", {
    class: "design-range",
    attrs: {
      type: "range",
      min: String(options.min),
      max: String(options.max),
      step: String(step),
      value: String(options.value),
      "aria-label": options.label,
    },
  }) as HTMLInputElement;
  const number = h("input", {
    class: "inspector-input design-number design-range-number",
    attrs: {
      type: "number",
      min: String(options.min),
      max: String(options.max),
      step: String(step),
      value: String(roundNumber(options.value, 3)),
      "aria-label": options.label,
    },
  }) as HTMLInputElement;
  bindHistory(host, range);
  bindHistory(host, number);
  const apply = (raw: number): void => {
    if (!Number.isFinite(raw)) return;
    const value = clampNumber(raw, options.min, options.max);
    range.value = String(value);
    number.value = String(roundNumber(value, 3));
    options.onInput(value);
  };
  range.addEventListener("input", () => apply(Number(range.value)));
  number.addEventListener("input", () => {
    if (number.value.trim() === "") return;
    apply(Number(number.value));
  });
  return h(
    "label",
    { class: "design-field design-field-wide" },
    h("span", { class: "design-field-label", text: options.label }),
    h(
      "span",
      { class: "design-slider-wrap" },
      range,
      number,
      options.suffix === undefined ? null : h("span", { class: "design-unit", text: options.suffix }),
    ),
  );
};

const selectField = (
  host: DesignPanelHost,
  options: {
    label: string;
    value: string;
    choices: readonly (readonly [string, string])[];
    onChange: (value: string) => void;
  },
): HTMLElement => {
  const select = h("select", {
    class: "inspector-input design-select",
    attrs: { "aria-label": options.label },
  }) as HTMLSelectElement;
  for (const [value, label] of options.choices) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    if (value === options.value) option.selected = true;
    select.append(option);
  }
  bindHistory(host, select);
  select.addEventListener("change", () => options.onChange(select.value));
  return h(
    "label",
    { class: "design-field" },
    h("span", { class: "design-field-label", text: options.label }),
    h("span", { class: "design-input-wrap" }, select),
  );
};

const checkboxField = (
  host: DesignPanelHost,
  label: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
): HTMLElement => {
  const input = h("input", {
    class: "design-checkbox",
    attrs: { type: "checkbox" },
  }) as HTMLInputElement;
  input.checked = checked;
  bindHistory(host, input);
  input.addEventListener("change", () => onChange(input.checked));
  return h("label", { class: "design-check" }, input, h("span", { text: label }));
};

const button = (
  label: string,
  onClick: () => void,
  options: { title?: string; danger?: boolean; active?: boolean; disabled?: boolean } = {},
): HTMLButtonElement =>
  h("button", {
    class: `inspector-text-button design-button ${options.active === true ? "is-active" : ""} ${options.danger === true ? "danger" : ""}`,
    text: label,
    attrs: {
      type: "button",
      title: options.title ?? label,
      disabled: options.disabled === true ? true : undefined,
    },
    on: { click: onClick },
  }) as HTMLButtonElement;

const iconButton = (
  iconMarkup: string,
  title: string,
  onClick: (event: MouseEvent) => void,
  options: { active?: boolean; danger?: boolean; disabled?: boolean; className?: string } = {},
): HTMLButtonElement =>
  h("button", {
    class: `design-icon-button ${options.className ?? ""} ${options.active === true ? "is-active" : ""} ${options.danger === true ? "is-danger" : ""}`,
    html: iconMarkup,
    attrs: {
      type: "button",
      title,
      "aria-label": title,
      "aria-pressed": options.active === true ? "true" : undefined,
      disabled: options.disabled === true ? true : undefined,
    },
    on: {
      click: (event: MouseEvent) => {
        event.stopPropagation();
        onClick(event);
      },
    },
  }) as HTMLButtonElement;

const section = (title: string, ...children: (HTMLElement | null)[]): HTMLElement =>
  h("section", { class: "design-section" }, h("h3", { text: title }), ...children);

const row = (...children: (HTMLElement | null)[]): HTMLElement =>
  h("div", { class: "design-row" }, ...children);

const grid = (...children: (HTMLElement | null)[]): HTMLElement =>
  h("div", { class: "design-grid" }, ...children);

const note = (text: string): HTMLElement => h("p", { class: "inspector-note design-note", text });

type TabDef = { id: DesignSubTab; ru: string; en: string };

const TABS: Record<DesignSubTab, TabDef> = {
  layers: { id: "layers", ru: "Слои", en: "Layers" },
  geometry: { id: "geometry", ru: "Геометрия", en: "Geometry" },
  transform: { id: "transform", ru: "Трансформ", en: "Transform" },
  appearance: { id: "appearance", ru: "Оформление", en: "Look" },
  effects: { id: "effects", ru: "Эффекты", en: "Effects" },
  points: { id: "points", ru: "Точки", en: "Points" },
  text: { id: "text", ru: "Текст", en: "Text" },
  project: { id: "project", ru: "Проект", en: "Project" },
};

const availableTabs = (hasCustom: boolean, hasReal: boolean): DesignSubTab[] => {
  if (!hasCustom) {
    if (!hasReal) return ["layers", "project"];
    return ["layers", "geometry", "transform", "appearance", "effects", "project"];
  }
  return ["layers", "geometry", "transform", "appearance", "effects", "points", "text", "project"];
};

/* -------------------------------------------------------------------------- */
/* Layers tab                                                                 */
/* -------------------------------------------------------------------------- */

const renderLayerRow = (host: DesignPanelHost, layer: EditorLayer, selected: boolean): HTMLElement => {
  const pointsCount = isPointLayer(layer.kind) ? layer.points.length : 0;
  const label = host.t(KIND_LABELS[layer.kind][0], KIND_LABELS[layer.kind][1]);
  const visibility = iconButton(
    icon(layer.hidden ? "eyeOff" : "eye", 14).innerHTML,
    layer.hidden ? host.t("Показать слой", "Show layer") : host.t("Скрыть слой", "Hide layer"),
    () => {
      host.recordHistory();
      host.toggleLayerHidden(layer.id);
    },
  );
  const lock = iconButton(
    icon("lock", 14).innerHTML,
    layer.locked ? host.t("Снять блокировку", "Unlock") : host.t("Заблокировать", "Lock"),
    () => {
      host.recordHistory();
      host.toggleLayerLocked(layer.id);
    },
    { active: layer.locked, className: layer.locked ? "" : "is-unlocked" },
  );
  const up = iconButton(
    icon("chevronUp", 13).innerHTML,
    host.t("Выше", "Move up"),
    () => {
      host.selectLayers([layer.id]);
      host.reorderSelected("forward");
    },
  );
  const down = iconButton(
    icon("chevronDown", 13).innerHTML,
    host.t("Ниже", "Move down"),
    () => {
      host.selectLayers([layer.id]);
      host.reorderSelected("backward");
    },
  );
  const kind = h("span", {
    class: "design-layer-kind",
    html: KIND_ICONS[layer.kind],
    attrs: { title: label, "aria-hidden": "true" },
  });
  return h(
    "div",
    {
      class: `design-layer-row ${selected ? "is-selected" : ""} ${layer.hidden ? "is-hidden" : ""} ${layer.locked ? "is-locked" : ""}`,
      attrs: { title: `${layer.name} · ${label}` },
      dataset: { layerId: layer.id },
      on: {
        click: (event: MouseEvent) => {
          host.selectLayerRow(layer.id, event.shiftKey);
        },
      },
    },
    visibility,
    lock,
    kind,
    h(
      "span",
      { class: "design-layer-copy" },
      h("b", { text: layer.name }),
      h("small", {
        text: pointsCount > 0 ? `${label} · ${pointsCount} ${host.t("точек", "pts")}` : label,
      }),
    ),
    layer.groupId === null ? null : h("span", { class: "design-badge", text: host.t("группа", "group") }),
    up,
    down,
  );
};

const renderLayersTab = (host: DesignPanelHost, wrap: HTMLElement): void => {
  const layers = host.selectedLayers();
  const selectedSet = new Set(host.selectedIds());
  const ordered = [...host.document().layers].reverse();
  const disabled = layers.length === 0;

  wrap.append(
    h(
      "div",
      { class: "design-actions" },
      button(host.t("Дублировать", "Duplicate"), () => host.duplicateSelectedLayers(), {
        title: host.t("Дублировать выбранные слои (Ctrl+D)", "Duplicate selected layers (Ctrl+D)"),
        disabled,
      }),
      button(host.t("Копировать", "Copy"), () => host.copySelectedLayers(), {
        title: host.t("Копировать слои (Ctrl+C)", "Copy layers (Ctrl+C)"),
        disabled,
      }),
      button(host.t("Вставить", "Paste"), () => host.pasteLayers(), {
        title: host.t("Вставить слои (Ctrl+V)", "Paste layers (Ctrl+V)"),
      }),
      button(host.t("Группа", "Group"), () => host.groupSelected(), {
        title: host.t("Сгруппировать выбранные слои (Ctrl+G)", "Group selected layers (Ctrl+G)"),
        disabled: layers.length < 2,
      }),
      button(host.t("Разгруппировать", "Ungroup"), () => host.ungroupSelected(), {
        title: host.t("Разгруппировать (Ctrl+Shift+G)", "Ungroup (Ctrl+Shift+G)"),
        disabled: disabled || layers.every((layer) => layer.groupId === null),
      }),
      button(host.t("Удалить", "Delete"), () => host.deleteSelectedLayers(), {
        title: host.t("Удалить выбранные слои (Del)", "Delete selected layers (Del)"),
        danger: true,
        disabled,
      }),
    ),
    h(
      "div",
      { class: "design-toolbar-strip" },
      button(host.t("На передний план", "Bring to front"), () => host.reorderSelected("front"), {
        disabled,
        title: host.t("На передний план", "Bring to front"),
      }),
      button(host.t("Выше", "Forward"), () => host.reorderSelected("forward"), {
        disabled,
        title: host.t("На один слой выше", "One layer forward"),
      }),
      button(host.t("Ниже", "Backward"), () => host.reorderSelected("backward"), {
        disabled,
        title: host.t("На один слой ниже", "One layer backward"),
      }),
      button(host.t("На задний план", "Send to back"), () => host.reorderSelected("back"), {
        disabled,
        title: host.t("На задний план", "Send to back"),
      }),
    ),
  );

  const list = h("div", {
    class: "design-layer-list",
    attrs: { role: "listbox", "aria-multiselectable": "true" },
  });
  if (ordered.length === 0) {
    list.append(
      h("p", {
        class: "inspector-empty-line",
        text: host.t(
          "Пользовательских слоёв пока нет. Выберите инструмент слева и нарисуйте фигуру на холсте.",
          "No custom layers yet. Pick a tool on the left rail and draw on the canvas.",
        ),
      }),
    );
  }
  for (const layer of ordered) {
    list.append(renderLayerRow(host, layer, selectedSet.has(layer.id)));
  }
  wrap.append(
    section(
      host.t(`Слои холста (${ordered.length})`, `Canvas layers (${ordered.length})`),
      list,
      note(
        host.t(
          "Щелчок выбирает слой, Shift — добавить к выделению. Глаз скрывает слой, замок запрещает перемещение.",
          "Click selects a layer, Shift adds to selection. Eye hides it, lock prevents moving.",
        ),
      ),
    ),
  );

  const surfaces = host.shellSurfaces();
  const selectedElement = host.selectedElement();
  const surfaceList = h("div", { class: "design-surface-list" });
  if (surfaces.length === 0) {
    surfaceList.append(
      h("p", {
        class: "inspector-empty-line",
        text: host.t("Поверхности оболочки не найдены", "No shell surfaces found"),
      }),
    );
  }
  for (const surface of surfaces.slice(0, 80)) {
    const active = surface.element === selectedElement;
    surfaceList.append(
      h(
        "div",
        {
          class: `design-surface-row ${active ? "is-selected" : ""} ${surface.hidden ? "is-hidden" : ""}`,
          attrs: { title: surface.label },
        },
        iconButton(
          icon(surface.hidden ? "eyeOff" : "eye", 13).innerHTML,
          surface.hidden
            ? host.t("Показать элемент", "Show element")
            : host.t("Скрыть элемент", "Hide element"),
          () => host.toggleHiddenForElement(surface.element),
        ),
        h("button", {
          class: "design-surface-select",
          attrs: { type: "button" },
          text: surface.label,
          on: {
            click: () => {
              host.selectElement(surface.element);
              host.refreshPanel();
            },
          },
        }),
      ),
    );
  }
  wrap.append(
    section(
      host.t("Поверхности оболочки", "Shell surfaces"),
      h(
        "div",
        { class: "design-section-head" },
        note(
          host.t(
            "Панели, док, окна, меню, поповеры и другие элементы. Их можно двигать, растягивать и менять стиль прямо в инспекторе.",
            "Panels, dock, windows, menus, popovers and more. Drag, resize and restyle them live in the inspector.",
          ),
        ),
        iconButton(icon("refresh", 13).innerHTML, host.t("Обновить список", "Refresh list"), () => host.refreshPanel()),
      ),
      surfaceList,
    ),
  );
  wrap.append(renderHostSection(host));
};

/* -------------------------------------------------------------------------- */
/* Host / pinned surface controls                                             */
/* -------------------------------------------------------------------------- */

const renderHostSection = (host: DesignPanelHost): HTMLElement => {
  const pinned = host.isHostPinned();
  const selected = host.selectedElement();
  const activeHost = host.hostElement();
  const candidate = activeHost ?? selected;
  const label = host.hostLabel();
  const count = host.hostPointCount();
  const placement = host.placementStatus();
  const canUseHost = pinned || candidate !== null;

  const countInput = h("input", {
    class: "inspector-input design-number design-host-count",
    attrs: {
      type: "number",
      min: "3",
      max: "128",
      step: "1",
      value: String(count),
      "aria-label": host.t("Количество точек", "Point count"),
    },
  }) as HTMLInputElement;
  countInput.addEventListener("input", () => {
    const parsed = Number(countInput.value);
    if (!Number.isFinite(parsed)) return;
    host.setHostPointCount(Math.max(3, Math.min(128, Math.round(parsed))));
    syncCountLabels();
  });
  countInput.addEventListener("change", () => host.refreshPanel());

  const statusText = pinned
    ? host.t(`Зафиксирована: ${label || "поверхность"}`, `Pinned: ${label || "surface"}`)
    : candidate !== null
      ? host.t(`Выбрана: ${label || "поверхность"}`, `Selected: ${label || "surface"}`)
      : host.t("Поверхность не выбрана", "No surface selected");

  const pinButton = button(
    pinned
      ? host.t("Открепить", "Unpin")
      : host.t("Зафиксировать поверхность", "Pin surface"),
    () => {
      if (pinned) host.unpinHost();
      else host.pinHost(candidate);
      host.refreshPanel();
    },
    {
      active: pinned,
      danger: pinned,
      disabled: !pinned && candidate === null,
      title: pinned
        ? host.t("Снять фиксацию поверхности", "Release the pinned surface")
        : host.t(
            "Зафиксировать выбранную панель, окно или поверхность для рисования по ней",
            "Pin the selected panel, window or surface to draw on it",
          ),
    },
  );

  const createPoints = button(
    host.t(`Создать ${count} точек`, `Create ${count} points`),
    () => {
      host.createHostShape("points");
      host.refreshPanel();
    },
    {
      active: true,
      disabled: !canUseHost,
      title: host.t(
        "Разместить точки на выбранной поверхности; каждую точку можно выбрать и настроить",
        "Place points on the selected surface; each can be selected and tuned",
      ),
    },
  );

  const createContour = button(
    host.t(`Контур из ${count} точек`, `Contour of ${count} points`),
    () => {
      host.createHostShape("polygon");
      host.refreshPanel();
    },
    {
      disabled: !canUseHost,
      title: host.t(
        "Создать редактируемый многоугольник с указанным числом точек",
        "Create an editable polygon with the chosen number of points",
      ),
    },
  );

  const createStar = button(
    host.t(`Звезда (${count})`, `Star (${count})`),
    () => {
      host.createHostShape("star");
      host.refreshPanel();
    },
    {
      disabled: !canUseHost,
      title: host.t(
        "Создать звезду с указанным числом лучей",
        "Create a star with the chosen number of points",
      ),
    },
  );

  const placeButton = placement?.active
    ? button(
        host.t(`Остановить расстановку (${placement.current}/${placement.target})`, `Stop placing (${placement.current}/${placement.target})`),
        () => {
          host.cancelHostPlacement();
          host.refreshPanel();
        },
        { danger: true, title: host.t("Остановить расстановку точек", "Stop placing points") },
      )
    : button(
        host.t(`Расставить точки по клику (${count})`, `Place points by click (${count})`),
        () => {
          host.startHostPlacement("points");
          host.refreshPanel();
        },
        {
          disabled: !canUseHost,
          title: host.t(
            "Кликайте по выбранной поверхности, чтобы поставить точки; после набора количества режим завершится",
            "Click the selected surface to place points; finishes when the chosen count is reached",
          ),
        },
      );

  function syncCountLabels(): void {
    const current = Math.max(3, Math.min(128, Math.round(host.hostPointCount())));
    createPoints.textContent = host.t(`Создать ${current} точек`, `Create ${current} points`);
    createContour.textContent = host.t(`Контур из ${current} точек`, `Contour of ${current} points`);
    createStar.textContent = host.t(`Звезда (${current})`, `Star (${current})`);
    if (placement?.active !== true) {
      placeButton.textContent = host.t(`Расставить точки по клику (${current})`, `Place points by click (${current})`);
    }
  }

  return section(
    host.t("Хост-поверхность", "Host surface"),
    note(
      host.t(
        "Выберите панель, окно, док или поповер в списке поверхностей и зафиксируйте его. Пока поверхность зафиксирована, инструмент «Точки» ставит точки прямо на ней, а клик по точке открывает панель её параметров.",
        "Pick a panel, window, dock or popover from the surfaces list and pin it. While pinned, the Points tool places points directly on it and clicking a point opens its parameter panel.",
      ),
    ),
    h(
      "div",
      { class: `design-host-status ${pinned ? "is-pinned" : candidate !== null ? "is-selected" : ""}`.trim() },
      h("span", { class: "design-host-dot", attrs: { "aria-hidden": "true" } }),
      h("span", { class: "design-host-label", text: statusText }),
    ),
    row(pinButton),
    h(
      "div",
      { class: "design-host-controls" },
      h("label", { class: "design-mini-field design-host-count-field" }, h("span", { text: host.t("Точек", "Points") }), countInput),
      placeButton,
    ),
    row(createPoints, createContour, createStar),
  );
};

/* -------------------------------------------------------------------------- */
/* Custom layer tabs                                                          */
/* -------------------------------------------------------------------------- */

const multiNote = (host: DesignPanelHost, count: number): HTMLElement =>
  h(
    "div",
    { class: "design-multi-note" },
    h("b", { text: host.t(`Выбрано слоёв: ${count}`, `${count} layers selected`) }),
    note(
      host.t(
        "Перетаскивайте выделение на холсте, используйте стрелки для сдвига, Delete — удалить. Для точных свойств оставьте один слой.",
        "Drag the selection on the canvas, use arrows to nudge, Delete to remove. Select one layer for detailed properties.",
      ),
    ),
    row(
      button(host.t("Сгруппировать", "Group"), () => host.groupSelected(), { disabled: count < 2 }),
      button(host.t("Разгруппировать", "Ungroup"), () => host.ungroupSelected()),
      button(host.t("Дублировать", "Duplicate"), () => host.duplicateSelectedLayers()),
      button(host.t("Удалить", "Delete"), () => host.deleteSelectedLayers(), { danger: true }),
    ),
  );

const rebuildForPatch = (layer: EditorLayer, patch: Partial<EditorLayer>): boolean => {
  const keys = Object.keys(patch) as (keyof EditorLayer)[];
  if (
    layer.kind === "polygon" ||
    layer.kind === "points" ||
    layer.kind === "star" ||
    layer.kind === "line" ||
    layer.kind === "arrow" ||
    layer.kind === "path"
  ) {
    return true;
  }
  if (layer.kind === "text") {
    return keys.some((key) =>
      ["text", "fontSize", "fontFamily", "fontWeight", "fontStyle", "color", "textAlign", "lineHeight", "letterSpacing", "padding"].includes(key),
    );
  }
  if (layer.kind === "panel" || layer.kind === "rect" || layer.kind === "ellipse") {
    return keys.includes("text");
  }
  if (layer.kind === "image") return keys.some((key) => ["src", "objectFit"].includes(key));
  if (layer.kind === "svg") return keys.includes("svg");
  return false;
};

const renderCustomGeometryTab = (host: DesignPanelHost, wrap: HTMLElement, layer: EditorLayer): void => {
  const nameInput = textField(host, {
    label: host.t("Имя слоя", "Layer name"),
    value: layer.name,
    onInput: (value) => host.updateLayer(layer.id, { name: value.slice(0, 80) }),
  });
  nameInput.classList.add("design-span-2");

  const baseHolder: { base: EditorLayer | null } = { base: null };
  const prepareBase = (): void => {
    const current = host.selectedLayers()[0];
    baseHolder.base = current === undefined ? null : (JSON.parse(JSON.stringify(current)) as EditorLayer);
  };
  const geometryInput = (key: "x" | "y" | "width" | "height", label: string): HTMLElement => {
    const field = numberField(host, {
      label,
      value: String(roundNumber(layer[key], 2)),
      unit: "px",
      min: key === "width" || key === "height" ? 4 : undefined,
      onInput: (_raw, parsed) => {
        if (parsed === null) return;
        if (key === "x" || key === "y") {
          host.updateLayer(layer.id, { [key]: roundNumber(parsed, 2) }, { rebuild: false });
          return;
        }
        if (baseHolder.base === null) prepareBase();
        const base = baseHolder.base;
        if (base === null) return;
        host.resizeLayerFromBase(layer.id, base, { [key]: Math.max(4, parsed) });
      },
    });
    const input = field.querySelector<HTMLInputElement>("input");
    input?.addEventListener("blur", () => {
      baseHolder.base = null;
    });
    return field;
  };

  wrap.append(
    nameInput,
    section(
      host.t("Позиция и размер", "Position & size"),
      grid(
        geometryInput("x", "X"),
        geometryInput("y", "Y"),
        geometryInput("width", host.t("Ширина", "Width")),
        geometryInput("height", host.t("Высота", "Height")),
      ),
      grid(
        checkboxField(
          host,
          host.t("Пропорции (Shift)", "Keep aspect (Shift)"),
          layer.preserveAspect,
          (checked) => host.updateLayer(layer.id, { preserveAspect: checked }),
        ),
        selectField(host, {
          label: host.t("Слой", "Layer band"),
          value: layer.band,
          choices: [
            ["above", host.t("Поверх панелей", "Above panels")],
            ["below", host.t("Под окнами", "Below windows")],
          ],
          onChange: (value) => {
            host.updateLayer(layer.id, { band: value === "below" ? "below" : "above" });
            host.refreshPanel();
          },
        }),
      ),
    ),
    section(
      host.t("Порядок и состояние", "Order & state"),
      grid(
        numberField(host, {
          label: "Z-index",
          value: layer.zIndex,
          min: 1,
          max: Math.max(1, host.document().layers.length),
          step: 1,
          onInput: (_raw, parsed) => {
            if (parsed !== null) host.setLayerZOrder(layer.id, parsed);
          },
        }),
        h(
          "div",
          { class: "design-field" },
          h("span", { class: "design-field-label", text: host.t("Состояние", "State") }),
          h(
            "div",
            { class: "design-inline-actions" },
            button(
              layer.hidden ? host.t("Показать", "Show") : host.t("Скрыть", "Hide"),
              () => {
                host.recordHistory();
                host.toggleLayerHidden(layer.id);
              },
              { active: layer.hidden },
            ),
            button(
              layer.locked ? host.t("Отпереть", "Unlock") : host.t("Запереть", "Lock"),
              () => {
                host.recordHistory();
                host.toggleLayerLocked(layer.id);
              },
              { active: layer.locked },
            ),
          ),
        ),
      ),
      row(
        button(host.t("Дублировать", "Duplicate"), () => host.duplicateSelectedLayers()),
        button(host.t("Удалить слой", "Delete layer"), () => host.deleteSelectedLayers(), { danger: true }),
      ),
    ),
  );
};

const renderCustomTransformTab = (host: DesignPanelHost, wrap: HTMLElement, layer: EditorLayer): void => {
  const patch = (next: Partial<EditorLayer>): void => {
    host.updateLayer(layer.id, next, { rebuild: false });
  };
  const originChoices: [string, string][] = [
    ["50% 50%", host.t("Центр", "Center")],
    ["0 0", host.t("Левый верх", "Top left")],
    ["50% 0", host.t("Верх", "Top")],
    ["0 50%", host.t("Лево", "Left")],
    ["100% 100%", host.t("Правый низ", "Bottom right")],
    ["100% 0", host.t("Правый верх", "Top right")],
    ["0 100%", host.t("Левый низ", "Bottom left")],
  ];
  const presetOrigins = ["50% 50%", "0 0", "50% 0", "0 50%", "100% 100%", "100% 0", "0 100%"];
  if (!presetOrigins.includes(layer.origin)) originChoices.push(["custom", host.t("Другое", "Custom")]);

  wrap.append(
    section(
      host.t("Трансформация", "Transform"),
      grid(
        numberField(host, {
          label: host.t("Поворот", "Rotation"),
          value: String(layer.rotation),
          unit: "°",
          step: 1,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ rotation: roundNumber(parsed, 2) });
          },
        }),
        selectField(host, {
          label: host.t("Точка отсчёта", "Transform origin"),
          value: presetOrigins.includes(layer.origin) ? layer.origin : "custom",
          choices: originChoices,
          onChange: (value) => {
            if (value === "custom") return;
            host.recordHistory();
            patch({ origin: value });
            host.refreshPanel();
          },
        }),
        textField(host, {
          label: host.t("Своё origin", "Custom origin"),
          value: layer.origin,
          placeholder: "50% 50%",
          onInput: (value) => {
            const trimmed = value.trim();
            if (
              trimmed === "" ||
              /^(left|right|top|bottom|center|0|-?\d+(?:\.\d+)?(?:%|px))(\s+(left|right|top|bottom|center|0|-?\d+(?:\.\d+)?(?:%|px)))?$/.test(trimmed)
            ) {
              patch({ origin: trimmed === "" ? "50% 50%" : trimmed });
            }
          },
        }),
        numberField(host, {
          label: host.t("Z-index", "Z-index"),
          value: layer.zIndex,
          min: 1,
          max: Math.max(1, host.document().layers.length),
          step: 1,
          onInput: (_raw, parsed) => {
            if (parsed !== null) host.setLayerZOrder(layer.id, parsed);
          },
        }),
      ),
      grid(
        numberField(host, {
          label: "Scale X",
          value: String(layer.scaleX),
          step: 0.05,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ scaleX: parsed });
          },
        }),
        numberField(host, {
          label: "Scale Y",
          value: String(layer.scaleY),
          step: 0.05,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ scaleY: parsed });
          },
        }),
        numberField(host, {
          label: "Skew X",
          value: String(layer.skewX),
          unit: "°",
          step: 1,
          min: -89,
          max: 89,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ skewX: clampNumber(parsed, -89, 89) });
          },
        }),
        numberField(host, {
          label: "Skew Y",
          value: String(layer.skewY),
          unit: "°",
          step: 1,
          min: -89,
          max: 89,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ skewY: clampNumber(parsed, -89, 89) });
          },
        }),
      ),
      sliderField(host, {
        label: host.t("Непрозрачность", "Opacity"),
        value: layer.opacity,
        min: 0,
        max: 1,
        step: 0.01,
        onInput: (value) => patch({ opacity: value }),
      }),
      row(
        button(host.t("Сбросить трансформ", "Reset transform"), () => {
          host.recordHistory();
          host.updateLayer(
            layer.id,
            { rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, origin: "50% 50%" },
            { rebuild: false },
          );
          host.refreshPanel();
        }),
        button(host.t("Повернуть на 90°", "Rotate 90°"), () => {
          host.recordHistory();
          patch({ rotation: roundNumber(layer.rotation + 90, 2) });
          host.refreshPanel();
        }),
        button(host.t("Отразить по X", "Flip X"), () => {
          host.recordHistory();
          patch({ scaleX: layer.scaleX === 0 ? 1 : -layer.scaleX });
          host.refreshPanel();
        }),
        button(host.t("Отразить по Y", "Flip Y"), () => {
          host.recordHistory();
          patch({ scaleY: layer.scaleY === 0 ? 1 : -layer.scaleY });
          host.refreshPanel();
        }),
      ),
    ),
    note(
      host.t(
        "На холсте тяните маркер сверху рамки для поворота (Shift — шаг 15°). Маркеры по углам и сторонам меняют размер.",
        "Drag the handle above the frame to rotate (Shift snaps to 15°). Corner and edge handles resize.",
      ),
    ),
  );
};

const renderCustomAppearanceTab = (host: DesignPanelHost, wrap: HTMLElement, layer: EditorLayer): void => {
  const patch = (next: Partial<EditorLayer>): void => {
    host.updateLayer(layer.id, next, { rebuild: rebuildForPatch(layer, next) });
  };
  const swatches = ["#7aa2ff", "#ffd08a", "#7ee2b8", "#ff8fa3", "#eef4ff", "transparent"].map((color) =>
    h("button", {
      class: "design-swatch",
      attrs: { type: "button", title: color, "aria-label": color, style: `background:${color}` },
      on: {
        click: () => {
          host.recordHistory();
          patch({ fill: color });
          host.refreshPanel();
        },
      },
    }),
  );
  wrap.append(
    section(
      host.t("Заливка и обводка", "Fill & stroke"),
      colorField(host, host.t("Заливка", "Fill"), layer.fill, (value) => patch({ fill: value })),
      h("div", { class: "design-swatches" }, ...swatches),
      grid(
        colorField(host, host.t("Обводка", "Stroke"), layer.stroke, (value) => patch({ stroke: value })),
        numberField(host, {
          label: host.t("Толщина обводки", "Stroke width"),
          value: String(layer.strokeWidth),
          unit: "px",
          min: 0,
          step: 0.5,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ strokeWidth: Math.max(0, parsed) });
          },
        }),
        numberField(host, {
          label: host.t("Скругление", "Corner radius"),
          value: String(layer.radius),
          unit: "px",
          min: 0,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ radius: Math.max(0, parsed) });
          },
        }),
        numberField(host, {
          label: host.t("Внутренний отступ", "Padding"),
          value: String(layer.padding),
          unit: "px",
          min: 0,
          max: 2000,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ padding: Math.max(0, parsed) });
          },
        }),
      ),
    ),
    section(
      host.t("Пресеты", "Presets"),
      row(
        button(host.t("Стекло", "Glass"), () => {
          host.recordHistory();
          const next: Partial<EditorLayer> = {
            fill: "rgba(122, 162, 255, 0.16)",
            stroke: "rgba(190, 214, 255, 0.55)",
            strokeWidth: 1,
            radius: 18,
            shadow: "0 18px 48px rgba(0, 0, 0, 0.35)",
            blur: 14,
            filter: "",
          };
          host.updateLayer(layer.id, next, { rebuild: rebuildForPatch(layer, next) });
          host.refreshPanel();
        }),
        button(host.t("Неон", "Neon"), () => {
          host.recordHistory();
          const next: Partial<EditorLayer> = {
            fill: "rgba(12, 24, 54, 0.55)",
            stroke: "#7fd7ff",
            strokeWidth: 2,
            radius: 16,
            shadow: "0 0 26px rgba(127, 215, 255, 0.65)",
            blur: 10,
            filter: "",
          };
          host.updateLayer(layer.id, next, { rebuild: rebuildForPatch(layer, next) });
          host.refreshPanel();
        }),
        button(host.t("Плоский", "Flat"), () => {
          host.recordHistory();
          const next: Partial<EditorLayer> = {
            shadow: "",
            blur: 0,
            filter: "",
            fill: "#1c2740",
            stroke: "#7aa2ff",
            strokeWidth: 1.5,
          };
          host.updateLayer(layer.id, next, { rebuild: rebuildForPatch(layer, next) });
          host.refreshPanel();
        }),
      ),
    ),
  );
};

const renderCustomEffectsTab = (host: DesignPanelHost, wrap: HTMLElement, layer: EditorLayer): void => {
  const patch = (next: Partial<EditorLayer>): void => {
    host.updateLayer(layer.id, next, { rebuild: rebuildForPatch(layer, next) });
  };
  const shadowPresetValue = SHADOW_PRESETS.some(([value]) => value === layer.shadow) ? layer.shadow : "custom";
  const shadowChoices: [string, string][] = SHADOW_PRESETS.map(([value, ru, en]) => [value, host.t(ru, en)]);
  if (shadowPresetValue === "custom") shadowChoices.push(["custom", host.t("Своя", "Custom")]);
  wrap.append(
    section(
      host.t("Тени и фильтры", "Shadows & filters"),
      selectField(host, {
        label: host.t("Пресет тени", "Shadow preset"),
        value: shadowPresetValue,
        choices: shadowChoices,
        onChange: (value) => {
          if (value === "custom") return;
          host.recordHistory();
          patch({ shadow: value === "none" ? "" : value });
          host.refreshPanel();
        },
      }),
      textField(host, {
        label: host.t("Тень (box-shadow)", "Shadow (box-shadow)"),
        value: layer.shadow,
        placeholder: "0 18px 48px rgba(0,0,0,.35)",
        mono: true,
        onInput: (value) => patch({ shadow: value }),
      }),
      sliderField(host, {
        label: host.t("Размытие фона (backdrop)", "Backdrop blur"),
        value: layer.blur,
        min: 0,
        max: 64,
        step: 1,
        suffix: "px",
        onInput: (value) => patch({ blur: value }),
      }),
      textField(host, {
        label: host.t("CSS-фильтр", "CSS filter"),
        value: layer.filter,
        placeholder: "blur(2px) saturate(1.2) drop-shadow(...)",
        mono: true,
        onInput: (value) => patch({ filter: value }),
      }),
    ),
    section(
      host.t("Смешивание", "Blending"),
      selectField(host, {
        label: host.t("Режим наложения", "Blend mode"),
        value: layer.blend === "" ? "normal" : layer.blend,
        choices: ["normal", "multiply", "screen", "overlay", "soft-light", "luminosity", "difference"].map(
          (value) => [value, value] as const,
        ),
        onChange: (value) => {
          host.recordHistory();
          patch({ blend: value });
          host.refreshPanel();
        },
      }),
    ),
  );
};

const renderCustomPointsTab = (host: DesignPanelHost, wrap: HTMLElement, layer: EditorLayer): void => {
  const vertexMode = host.activeTool() === "vertex";

  if (layer.kind === "path") {
    const pathArea = h("textarea", {
      class: "inspector-code design-textarea",
      attrs: { rows: "5", spellcheck: "false", "aria-label": host.t("Данные пути (d)", "Path data (d)") },
    }) as HTMLTextAreaElement;
    pathArea.value = layer.pathData;
    wrap.append(
      section(
        host.t("SVG path", "SVG path"),
        h(
          "label",
          { class: "design-field design-field-wide design-field-column" },
          h("span", { class: "design-field-label", text: host.t("Данные пути (d)", "Path data (d)") }),
          pathArea,
        ),
        grid(
          numberField(host, {
            label: host.t("База W", "Base W"),
            value: String(roundNumber(layer.pathWidth, 2)),
            unit: "px",
            min: 1,
            onInput: (raw, parsed) => {
              if (raw.trim() === "" || parsed === null) return;
              host.updateLayer(layer.id, { pathWidth: Math.max(1, parsed) }, { rebuild: true });
            },
          }),
          numberField(host, {
            label: host.t("База H", "Base H"),
            value: String(roundNumber(layer.pathHeight, 2)),
            unit: "px",
            min: 1,
            onInput: (raw, parsed) => {
              if (raw.trim() === "" || parsed === null) return;
              host.updateLayer(layer.id, { pathHeight: Math.max(1, parsed) }, { rebuild: true });
            },
          }),
        ),
        row(
          button(host.t("Применить путь", "Apply path"), () => {
            host.recordHistory();
            host.updateLayer(layer.id, { pathData: pathArea.value }, { rebuild: true });
            host.refreshPanel();
          }),
        ),
        note(
          host.t(
            "Путь масштабируется вместе с рамкой слоя. Размер системы координат задают поля «База W/H».",
            "The path scales with the layer box. Coordinate system size is set by the Base W/H fields.",
          ),
        ),
      ),
    );
  }

  // Star generator controls (local inputs so values are always read reliably).
  const starCount = h("input", {
    class: "inspector-input design-number",
    attrs: {
      type: "number",
      min: "3",
      max: "128",
      step: "1",
      value: String(layer.kind === "star" ? layer.star.points : 5),
      "aria-label": host.t("Лучей", "Points"),
    },
  }) as HTMLInputElement;
  const starRatio = h("input", {
    class: "inspector-input design-number",
    attrs: {
      type: "number",
      min: "0.05",
      max: "0.95",
      step: "0.01",
      value: String(layer.kind === "star" ? layer.star.innerRatio : 0.45),
      "aria-label": host.t("Внутренний радиус", "Inner ratio"),
    },
  }) as HTMLInputElement;
  const polygonSides = h("input", {
    class: "inspector-input design-number",
    attrs: {
      type: "number",
      min: "3",
      max: "128",
      step: "1",
      value: String(layer.kind === "polygon" && layer.points.length <= 12 ? layer.points.length : 6),
      "aria-label": host.t("Сторон", "Sides"),
    },
  }) as HTMLInputElement;
  wrap.append(
    section(
      host.t("Построение фигур", "Shape generators"),
      note(
        host.t(
          "Любую панель, прямоугольник или эллипс можно превратить в многоугольник или звезду с любым числом лучей (3–128).",
          "Any panel, rectangle or ellipse can be converted into a polygon or star with any point count (3–128).",
        ),
      ),
      h(
        "div",
        { class: "design-field design-field-wide" },
        h("span", { class: "design-field-label", text: host.t("Звезда", "Star") }),
        h(
          "div",
          { class: "design-inline-actions design-inline-wrap" },
          h("label", { class: "design-mini-field" }, h("span", { text: host.t("Лучей", "Points") }), starCount),
          h("label", { class: "design-mini-field" }, h("span", { text: host.t("Внутр.", "Inner") }), starRatio),
          button(host.t("Сделать звезду", "Make star"), () => {
            const count = Number(starCount.value);
            const ratio = Number(starRatio.value);
            host.recordHistory();
            host.applyStar(
              layer.id,
              Number.isFinite(count) ? count : 5,
              Number.isFinite(ratio) ? ratio : 0.45,
            );
          }),
        ),
      ),
      h(
        "div",
        { class: "design-field design-field-wide" },
        h("span", { class: "design-field-label", text: host.t("Правильный многоугольник", "Regular polygon") }),
        h(
          "div",
          { class: "design-inline-actions design-inline-wrap" },
          h("label", { class: "design-mini-field" }, h("span", { text: host.t("Сторон", "Sides") }), polygonSides),
          button(host.t("Сделать полигон", "Make polygon"), () => {
            const sides = Number(polygonSides.value);
            host.recordHistory();
            host.applyPolygon(layer.id, Number.isFinite(sides) ? sides : 6);
          }),
          button(host.t("Эллипс в точки", "Ellipse to points"), () => {
            host.recordHistory();
            host.applyEllipse(layer.id);
          }),
        ),
      ),
      layer.kind === "points"
        ? h(
            "div",
            { class: "design-field design-field-wide" },
            h("span", { class: "design-field-label", text: host.t("Количество точек", "Point count") }),
            h(
              "div",
              { class: "design-inline-actions design-inline-wrap" },
              h(
                "label",
                { class: "design-mini-field" },
                h("span", { text: host.t("Точек", "Points") }),
                (() => {
                  const arrangeCount = h("input", {
                    class: "inspector-input design-number",
                    attrs: { type: "number", min: 1, max: 128, step: 1, value: String(layer.points.length), "aria-label": host.t("Количество точек", "Point count") },
                  }) as HTMLInputElement;
                  arrangeCount.dataset.arrangeCountFor = layer.id;
                  return arrangeCount;
                })(),
              ),
              button(host.t("Расставить точки", "Arrange points"), () => {
                const input = wrap.querySelector<HTMLInputElement>(`[data-arrange-count-for="${layer.id}"]`);
                const parsed = Number(input?.value ?? layer.points.length);
                host.recordHistory();
                host.arrangePoints(layer.id, Number.isFinite(parsed) ? parsed : 6);
              }),
            ),
          )
        : null,
    ),
  );

  if (isPointLayer(layer.kind)) {
    const selectedVertex = host.selectedVertex();
    const activeIndex =
      selectedVertex !== null && selectedVertex.layerId === layer.id ? selectedVertex.index : -1;
    const list = h("div", { class: "design-vertex-list" });
    layer.points.forEach((point, index) => {
      list.append(
        h(
          "div",
          {
            class: `design-vertex-row ${activeIndex === index ? "is-selected" : ""}`,
            on: {
              pointerdown: () => {
                host.setSelectedVertex(layer.id, index);
                host.refreshOverlay();
              },
            },
          },
          h("span", { class: "design-vertex-index", text: String(index + 1) }),
          numberField(host, {
            label: "X",
            value: String(point.x),
            unit: "px",
            step: 1,
            onInput: (_raw, parsed) => {
              if (parsed !== null) host.updateVertex(layer.id, index, parsed, Number.NaN);
            },
          }),
          numberField(host, {
            label: "Y",
            value: String(point.y),
            unit: "px",
            step: 1,
            onInput: (_raw, parsed) => {
              if (parsed !== null) host.updateVertex(layer.id, index, Number.NaN, parsed);
            },
          }),
          numberField(host, {
            label: host.t("Размер", "Size"),
            value: String(normalisePointSizes(layer.pointSizes, layer.points.length)[index] ?? DEFAULT_POINT_SIZE),
            unit: "px",
            min: 2,
            max: 256,
            step: 1,
            title: host.t("Размер точки в пикселях", "Point size in pixels"),
            onInput: (_raw, parsed) => {
              if (parsed !== null) host.updateVertexSize(layer.id, index, parsed);
            },
          }),
          iconButton(
            icon("trash", 13).innerHTML,
            host.t("Удалить точку", "Delete point"),
            () => {
              host.recordHistory();
              host.deleteVertex(layer.id, index);
            },
            { danger: true, disabled: layer.points.length <= minVertexCount(layer.kind) },
          ),
        ),
      );
    });
    wrap.append(
      section(
        host.t(`Точки контура (${layer.points.length})`, `Contour points (${layer.points.length})`),
        row(
          button(
            vertexMode ? host.t("Выйти из режима точек", "Stop editing points") : host.t("Редактировать точки", "Edit points"),
            () => {
              host.setTool(vertexMode ? "select" : "vertex");
              host.refreshPanel();
            },
            { active: vertexMode, title: host.t("Клавиша A", "Key A") },
          ),
          button(host.t("Добавить точку", "Add point"), () => {
            host.recordHistory();
            host.addVertex(layer.id);
          }),
        ),
        list,
        note(
          host.t(
            "В режиме точек кликайте по холсту или зафиксированной поверхности, чтобы ставить точки; тяните маркеры, «+» на рёбрах добавляет точку, Delete удаляет выбранную. Координаты и размер задаются численно, а клик по точке открывает её панель.",
            "In vertex mode click the canvas to place points, drag handles to move them, “+” on edges adds a point, Delete removes the selected vertex. X/Y and Size can be typed numerically, and clicking any point opens its panel.",
          ),
        ),
      ),
    );
  } else if (layer.kind !== "path") {
    wrap.append(
      note(
        host.t(
          "Нажмите «Сделать звезду» или «Сделать полигон», чтобы превратить этот слой в фигуру с редактируемыми точками.",
          "Press “Make star” or “Make polygon” to convert this layer into a shape with editable points.",
        ),
      ),
    );
  }
};

const renderCustomTextTab = (host: DesignPanelHost, wrap: HTMLElement, layer: EditorLayer): void => {
  const patch = (next: Partial<EditorLayer>): void => {
    host.updateLayer(layer.id, next, { rebuild: true });
  };
  const supportsText =
    layer.kind === "panel" || layer.kind === "rect" || layer.kind === "ellipse" || layer.kind === "text";
  wrap.append(
    section(
      host.t("Содержимое", "Content"),
      supportsText
        ? null
        : note(
            host.t(
              "Текст отображается только у панелей, прямоугольников, эллипсов и текстовых слоёв. Остальные свойства типографики сохранятся.",
              "Text is rendered on panels, rectangles, ellipses and text layers. Other typography settings are kept.",
            ),
          ),
      textAreaField(host, {
        label: host.t("Текст", "Text"),
        value: layer.text,
        rows: 3,
        placeholder: host.t("Введите текст…", "Type text…"),
        onInput: (value) => patch({ text: value }),
      }),
      grid(
        textField(host, {
          label: host.t("Шрифт", "Font family"),
          value: layer.fontFamily,
          onInput: (value) => patch({ fontFamily: value }),
        }),
        numberField(host, {
          label: host.t("Размер", "Font size"),
          value: String(layer.fontSize),
          unit: "px",
          min: 1,
          step: 1,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ fontSize: Math.max(1, parsed) });
          },
        }),
        numberField(host, {
          label: host.t("Насыщенность", "Weight"),
          value: String(layer.fontWeight),
          min: 100,
          max: 900,
          step: 100,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ fontWeight: Math.round(clampNumber(parsed, 100, 900)) });
          },
        }),
        selectField(host, {
          label: host.t("Начертание", "Style"),
          value: layer.fontStyle,
          choices: [
            ["normal", host.t("Обычный", "Normal")],
            ["italic", host.t("Курсив", "Italic")],
          ],
          onChange: (value) => patch({ fontStyle: value === "italic" ? "italic" : "normal" }),
        }),
        colorField(host, host.t("Цвет текста", "Text color"), layer.color, (value) => patch({ color: value })),
        selectField(host, {
          label: host.t("Выравнивание", "Align"),
          value: layer.textAlign,
          choices: [
            ["left", host.t("По левому краю", "Left")],
            ["center", host.t("По центру", "Center")],
            ["right", host.t("По правому краю", "Right")],
          ],
          onChange: (value) =>
            patch({ textAlign: value === "right" ? "right" : value === "center" ? "center" : "left" }),
        }),
        numberField(host, {
          label: host.t("Межстрочный", "Line height"),
          value: String(layer.lineHeight),
          min: 0.1,
          max: 10,
          step: 0.05,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ lineHeight: clampNumber(parsed, 0.1, 10) });
          },
        }),
        numberField(host, {
          label: host.t("Межбуквенный", "Letter spacing"),
          value: String(layer.letterSpacing),
          unit: "px",
          step: 0.2,
          onInput: (_raw, parsed) => {
            if (parsed !== null) patch({ letterSpacing: clampNumber(parsed, -100, 100) });
          },
        }),
      ),
    ),
  );
};

const renderSelectedImageExtras = (
  host: DesignPanelHost,
  wrap: HTMLElement,
  layer: EditorLayer | null,
): void => {
  if (layer === null || (layer.kind !== "image" && layer.kind !== "svg")) return;
  const sizeKb =
    layer.kind === "image"
      ? Math.round(layer.src.length / 1024)
      : Math.round(layer.svg.length / 1024);
  wrap.append(
    section(
      layer.kind === "image"
        ? host.t("Выбранное изображение", "Selected image")
        : host.t("Выбранный SVG", "Selected SVG"),
      note(
        layer.kind === "image"
          ? host.t(`Растровое изображение · ~${sizeKb} КБ в localStorage`, `Raster image · ~${sizeKb} KB in localStorage`)
          : host.t(`Векторный SVG · ~${sizeKb} КБ в localStorage`, `Vector SVG · ~${sizeKb} KB in localStorage`),
      ),
      row(
        button(host.t("Заменить файл…", "Replace file…"), () => host.openImagePicker(layer.kind === "svg" ? "svg" : "raster")),
        button(host.t("Удалить слой", "Delete layer"), () => host.deleteSelectedLayers(), { danger: true }),
      ),
      grid(
        layer.kind === "image"
          ? selectField(host, {
              label: host.t("Вписывание", "Object fit"),
              value: layer.objectFit,
              choices: [
                ["fill", host.t("Растянуть", "Fill")],
                ["contain", host.t("Вписать", "Contain")],
                ["cover", host.t("Заполнить", "Cover")],
              ],
              onChange: (value) => {
                const fit = value === "contain" || value === "cover" ? value : "fill";
                host.recordHistory();
                host.updateLayer(layer.id, { objectFit: fit }, { rebuild: true });
              },
            })
          : null,
        checkboxField(
          host,
          host.t("Сохранять пропорции", "Keep aspect ratio"),
          layer.preserveAspect,
          (checked) => host.updateLayer(layer.id, { preserveAspect: checked }),
        ),
      ),
    ),
  );
  if (layer.kind === "svg") {
    const editor = h("textarea", {
      class: "inspector-code design-textarea",
      attrs: { rows: "6", spellcheck: "false", "aria-label": host.t("Код SVG", "SVG code") },
    }) as HTMLTextAreaElement;
    editor.value = layer.svg;
    wrap.append(
      section(
        host.t("Код SVG", "SVG code"),
        editor,
        row(
          button(host.t("Применить SVG", "Apply SVG"), () => {
            host.recordHistory();
            host.updateLayer(layer.id, { svg: editor.value }, { rebuild: true });
            host.refreshPanel();
          }),
        ),
        note(
          host.t(
            "SVG безопасно очищается: скрипты, обработчики событий и внешние ссылки удаляются.",
            "SVG is sanitized: scripts, event handlers and external links are stripped.",
          ),
        ),
      ),
    );
  }
};

/* -------------------------------------------------------------------------- */
/* Live shell element tabs                                                    */
/* -------------------------------------------------------------------------- */

const renderRealGeometryTab = (host: DesignPanelHost, wrap: HTMLElement): void => {
  const pxField = (
    label: string,
    property: string,
    options: { min?: number } = {},
  ): HTMLElement => {
    const current = host.getElementStyle(property);
    return numberField(host, {
      label,
      value: pxNumber(current),
      unit: "px",
      min: options.min,
      step: 1,
      placeholder: "auto",
      title: current,
      onInput: (raw, parsed) => {
        if (raw.trim() === "") host.setElementStyle(property, "");
        else if (parsed !== null) host.setElementStyle(property, `${roundNumber(parsed, 2)}px`);
      },
    });
  };
  const draftValue = (property: string): string => host.getElementStyle(property);
  wrap.append(
    section(
      host.t("Размер и позиция", "Size & position"),
      grid(
        pxField(host.t("Ширина", "Width"), "width", { min: 1 }),
        pxField(host.t("Высота", "Height"), "height", { min: 1 }),
        pxField("min-width", "min-width", { min: 0 }),
        pxField("min-height", "min-height", { min: 0 }),
        pxField("max-width", "max-width", { min: 0 }),
        pxField("max-height", "max-height", { min: 0 }),
        pxField("top", "top"),
        pxField("right", "right"),
        pxField("bottom", "bottom"),
        pxField("left", "left"),
      ),
      grid(
        selectField(host, {
          label: "position",
          value: draftValue("position") || "static",
          choices: ["static", "relative", "absolute", "fixed", "sticky"].map((value) => [value, value] as const),
          onChange: (value) => host.setElementStyle("position", value),
        }),
        selectField(host, {
          label: "box-sizing",
          value: draftValue("box-sizing") || "border-box",
          choices: [
            ["border-box", "border-box"],
            ["content-box", "content-box"],
          ],
          onChange: (value) => host.setElementStyle("box-sizing", value),
        }),
        selectField(host, {
          label: "overflow",
          value: draftValue("overflow") || "visible",
          choices: ["visible", "hidden", "auto", "scroll", "clip"].map((value) => [value, value] as const),
          onChange: (value) => host.setElementStyle("overflow", value),
        }),
      ),
    ),
    section(
      host.t("Отступы", "Spacing"),
      h("div", { class: "design-sublabel", text: "padding" }),
      grid(
        pxField("top", "padding-top", { min: 0 }),
        pxField("right", "padding-right", { min: 0 }),
        pxField("bottom", "padding-bottom", { min: 0 }),
        pxField("left", "padding-left", { min: 0 }),
      ),
      h("div", { class: "design-sublabel", text: "margin" }),
      grid(
        pxField("top", "margin-top"),
        pxField("right", "margin-right"),
        pxField("bottom", "margin-bottom"),
        pxField("left", "margin-left"),
      ),
    ),
  );
};

const renderRealTransformTab = (host: DesignPanelHost, wrap: HTMLElement): void => {
  const state = host.getElementTransform();
  const transformNumber = (
    label: string,
    key: keyof TransformState,
    options: { unit?: string; step?: number; title?: string } = {},
  ): HTMLElement =>
    numberField(host, {
      label,
      value: String(roundNumber(state[key], 3)),
      unit: options.unit,
      step: options.step ?? 1,
      title: options.title,
      onInput: (_raw, parsed) => {
        if (parsed === null) return;
        const next = { ...host.getElementTransform(), [key]: parsed };
        host.setElementTransform(next);
      },
    });
  wrap.append(
    section(
      host.t("Сдвиг и вращение", "Move & rotate"),
      grid(
        transformNumber(host.t("Сдвиг X", "Translate X"), "translateX", { unit: "px" }),
        transformNumber(host.t("Сдвиг Y", "Translate Y"), "translateY", { unit: "px" }),
        transformNumber(host.t("Поворот", "Rotate"), "rotation", { unit: "°" }),
        textField(host, {
          label: "transform-origin",
          value: host.getElementStyle("transform-origin"),
          placeholder: "50% 50%",
          mono: true,
          onInput: (value) => host.setElementStyle("transform-origin", value),
        }),
      ),
      grid(
        transformNumber("Scale X", "scaleX", { step: 0.05 }),
        transformNumber("Scale Y", "scaleY", { step: 0.05 }),
        transformNumber("Skew X", "skewX", { unit: "°" }),
        transformNumber("Skew Y", "skewY", { unit: "°" }),
      ),
      note(
        host.t(
          "Эти поля меняют CSS transform выбранного элемента. На холсте элемент можно тянуть мышью, а маркеры рамки меняют размер.",
          "These fields edit the selected element's CSS transform. Drag it on the canvas, or use the frame handles to resize.",
        ),
      ),
    ),
    section(
      host.t("Слои и прозрачность", "Stacking & opacity"),
      grid(
        numberField(host, {
          label: host.t("Непрозрачность 0–1", "Opacity 0–1"),
          value: pxNumber(host.getElementStyle("opacity")) || "1",
          min: 0,
          max: 1,
          step: 0.01,
          onInput: (raw, parsed) => {
            if (raw.trim() === "") host.setElementStyle("opacity", "");
            else if (parsed !== null) host.setElementStyle("opacity", String(clampNumber(parsed, 0, 1)));
          },
        }),
        numberField(host, {
          label: "z-index",
          value: pxNumber(host.getElementStyle("z-index")),
          step: 1,
          placeholder: "auto",
          onInput: (raw, parsed) => {
            if (raw.trim() === "") host.setElementStyle("z-index", "");
            else if (parsed !== null) host.setElementStyle("z-index", String(Math.round(parsed)));
          },
        }),
      ),
      row(
        button(host.t("Сбросить трансформ", "Reset transform"), () => {
          host.recordHistory();
          host.setElementTransform(defaultTransform());
          host.refreshPanel();
        }),
        button(
          host.isElementHidden() ? host.t("Показать элемент", "Show element") : host.t("Скрыть элемент", "Hide element"),
          () => host.toggleElementHidden(!host.isElementHidden()),
        ),
        button(host.t("Сбросить элемент", "Reset element"), () => host.resetElementStyle(), { danger: true }),
      ),
    ),
  );
};

const renderRealAppearanceTab = (host: DesignPanelHost, wrap: HTMLElement): void => {
  const colorFor = (label: string, property: string): HTMLElement =>
    colorField(host, label, host.getElementStyle(property), (value) => host.setElementStyle(property, value));
  const pxStyleField = (label: string, property: string, min = 0): HTMLElement => {
    const current = host.getElementStyle(property);
    return numberField(host, {
      label,
      value: pxNumber(current),
      unit: "px",
      min,
      step: 1,
      placeholder: "auto",
      title: current,
      onInput: (raw, parsed) => {
        if (raw.trim() === "") host.setElementStyle(property, "");
        else if (parsed !== null) host.setElementStyle(property, `${roundNumber(parsed, 2)}px`);
      },
    });
  };
  wrap.append(
    section(
      host.t("Цвета", "Colors"),
      grid(
        colorFor(host.t("Фон", "Background"), "background-color"),
        colorFor(host.t("Текст", "Text"), "color"),
        colorFor(host.t("Рамка", "Border color"), "border-color"),
      ),
    ),
    section(
      host.t("Рамка и скругление", "Border & radius"),
      grid(
        pxStyleField(host.t("Радиус", "Radius"), "border-radius"),
        pxStyleField(host.t("Толщина рамки", "Border width"), "border-width"),
        selectField(host, {
          label: host.t("Стиль рамки", "Border style"),
          value: host.getElementStyle("border-style") || "solid",
          choices: ["none", "solid", "dashed", "dotted", "double"].map((value) => [value, value] as const),
          onChange: (value) => host.setElementStyle("border-style", value),
        }),
        pxStyleField(host.t("Внутренний отступ", "Padding"), "padding"),
      ),
    ),
    section(
      host.t("Типографика", "Typography"),
      grid(
        textField(host, {
          label: "font-family",
          value: host.getElementStyle("font-family"),
          mono: true,
          onInput: (value) => host.setElementStyle("font-family", value),
        }),
        pxStyleField(host.t("Размер текста", "Font size"), "font-size", 1),
        numberField(host, {
          label: "font-weight",
          value: pxNumber(host.getElementStyle("font-weight")),
          min: 100,
          max: 900,
          step: 100,
          placeholder: "400",
          onInput: (raw, parsed) => {
            if (raw.trim() === "") host.setElementStyle("font-weight", "");
            else if (parsed !== null) {
              host.setElementStyle("font-weight", String(Math.round(clampNumber(parsed, 100, 900))));
            }
          },
        }),
        selectField(host, {
          label: "text-align",
          value: host.getElementStyle("text-align") || "left",
          choices: ["left", "center", "right", "justify"].map((value) => [value, value] as const),
          onChange: (value) => host.setElementStyle("text-align", value),
        }),
      ),
    ),
  );
};

const renderRealEffectsTab = (host: DesignPanelHost, wrap: HTMLElement): void => {
  const shadowCurrent = host.getElementStyle("box-shadow");
  const presetMatch = SHADOW_PRESETS.find(([value]) => value !== "none" && value === shadowCurrent);
  const shadowChoices: [string, string][] = [
    ...SHADOW_PRESETS.map(([value, ru, en]) => [value, host.t(ru, en)] as [string, string]),
    ["custom", host.t("Текущая", "Current")],
  ];
  wrap.append(
    section(
      host.t("Тени и фильтры", "Shadows & filters"),
      selectField(host, {
        label: host.t("Пресет тени", "Shadow preset"),
        value: presetMatch?.[0] ?? "custom",
        choices: shadowChoices,
        onChange: (value) => {
          if (value === "custom") return;
          host.recordHistory();
          host.setElementStyle("box-shadow", value === "none" ? "" : value);
          host.refreshPanel();
        },
      }),
      textField(host, {
        label: "box-shadow",
        value: shadowCurrent,
        mono: true,
        placeholder: "0 18px 48px rgba(0,0,0,.35)",
        onInput: (value) => host.setElementStyle("box-shadow", value),
      }),
      textField(host, {
        label: "filter",
        value: host.getElementStyle("filter"),
        mono: true,
        placeholder: "blur(2px) saturate(1.2)",
        onInput: (value) => host.setElementStyle("filter", value),
      }),
      textField(host, {
        label: "backdrop-filter",
        value: host.getElementStyle("backdrop-filter"),
        mono: true,
        placeholder: "blur(18px) saturate(1.2)",
        onInput: (value) => host.setElementStyle("backdrop-filter", value),
      }),
      selectField(host, {
        label: "mix-blend-mode",
        value: host.getElementStyle("mix-blend-mode") || "normal",
        choices: ["normal", "multiply", "screen", "overlay", "soft-light", "luminosity", "difference"].map(
          (value) => [value, value] as const,
        ),
        onChange: (value) => host.setElementStyle("mix-blend-mode", value === "normal" ? "" : value),
      }),
    ),
    section(
      host.t("Прочее", "Misc"),
      grid(
        selectField(host, {
          label: "cursor",
          value: host.getElementStyle("cursor") || "default",
          choices: ["default", "pointer", "grab", "text", "move", "ew-resize", "ns-resize", "none"].map(
            (value) => [value, value] as const,
          ),
          onChange: (value) => host.setElementStyle("cursor", value),
        }),
        textField(host, {
          label: "transition",
          value: host.getElementStyle("transition"),
          mono: true,
          placeholder: "all 180ms ease",
          onInput: (value) => host.setElementStyle("transition", value),
        }),
      ),
      row(
        button(host.t("Сохранить изменения", "Save changes"), () => host.saveElement()),
        button(host.t("Сбросить элемент", "Reset element"), () => host.resetElementStyle(), { danger: true }),
      ),
    ),
  );
};

/* -------------------------------------------------------------------------- */
/* Project tab                                                                */
/* -------------------------------------------------------------------------- */

const renderProjectTab = (host: DesignPanelHost, wrap: HTMLElement, single: EditorLayer | null): void => {
  renderSelectedImageExtras(host, wrap, single);
  const doc = host.document();
  wrap.append(
    section(
      host.t("Проект и резервная копия", "Project & backup"),
      note(
        host.t(
          `Слоёв: ${doc.layers.length}. Слои и правки инспектора сохраняются в localStorage для текущего оформления.`,
          `Layers: ${doc.layers.length}. Layers and inspector edits persist in localStorage for the current design.`,
        ),
      ),
      row(
        button(host.t("Экспорт JSON", "Export JSON"), () => host.exportProject(), {
          title: host.t(
            "Скачать слои и правила инспектора одним файлом",
            "Download layers and inspector rules as one file",
          ),
        }),
        button(host.t("Импорт JSON", "Import JSON"), () => host.openProjectPicker(), {
          title: host.t("Загрузить проект из JSON-файла", "Load a project JSON file"),
        }),
        button(host.t("Очистить все слои", "Clear all layers"), () => host.resetAllLayers(), {
          danger: true,
          disabled: doc.layers.length === 0,
        }),
        button(host.t("Сбросить настройки дизайна", "Reset design settings"), () => host.resetDesignSettings(), {
          danger: true,
          title: host.t(
            "Вернуть холст, точки, правки элементов и закреплённую поверхность к значениям по умолчанию",
            "Restore the canvas, points, element edits and pinned surface to defaults",
          ),
        }),
      ),
    ),
  );

  const svgArea = h("textarea", {
    class: "inspector-code design-textarea",
    attrs: {
      rows: "4",
      spellcheck: "false",
      placeholder: '<svg viewBox="0 0 100 100"><polygon points="50,5 95,95 5,95" fill="#7aa2ff"/></svg>',
      "aria-label": host.t("Код SVG для вставки", "SVG code to insert"),
    },
  }) as HTMLTextAreaElement;
  const pathInput = h("input", {
    class: "inspector-input inspector-input-mono design-text",
    attrs: {
      type: "text",
      spellcheck: "false",
      placeholder: "M 100 0 L 200 180 L 0 180 Z",
      "aria-label": host.t("Данные SVG path", "SVG path data"),
    },
  }) as HTMLInputElement;
  wrap.append(
    section(
      host.t("Создать из кода", "Create from code"),
      h("div", { class: "design-sublabel", text: "SVG" }),
      svgArea,
      row(
        button(host.t("Добавить SVG", "Insert SVG"), () => {
          if (host.insertSvgCode(svgArea.value)) svgArea.value = "";
        }),
      ),
      h("div", { class: "design-sublabel", text: host.t("SVG path", "SVG path") }),
      pathInput,
      row(
        button(host.t("Создать слой path", "Create path layer"), () => {
          if (host.insertPathData(pathInput.value)) pathInput.value = "";
        }),
      ),
      note(
        host.t(
          "Код SVG очищается от скриптов и внешних ссылок. Данные path должны содержать только команды и числа.",
          "SVG code is stripped of scripts and external links. Path data may only contain path commands and numbers.",
        ),
      ),
    ),
  );
};

/* -------------------------------------------------------------------------- */
/* Main renderer                                                              */
/* -------------------------------------------------------------------------- */

export const renderDesignPanel = (host: DesignPanelHost): HTMLElement => {
  const wrap = h("div", { class: "inspector-tab-pane design-pane" });
  const layers = host.selectedLayers();
  const single = layers.length === 1 ? layers[0] ?? null : null;
  const real = host.selectedElement();
  const tabs = availableTabs(layers.length > 0, real !== null);
  const requested = host.activeSubTab();
  const active: DesignSubTab = tabs.includes(requested) ? requested : "layers";
  const workspaceActive = host.isWorkspaceActive();
  const header = h(
    "div",
    { class: "design-head" },
    h(
      "div",
      { class: "design-head-copy" },
      h("b", { text: host.t("Визуальный редактор", "Visual editor") }),
      h("small", {
        text:
          layers.length > 0
            ? host.t(
                `Слой: ${single !== null ? single.name : `${layers.length} выбрано`}`,
                `Layer: ${single !== null ? single.name : `${layers.length} selected`}`,
              )
            : real !== null
              ? host.t("Живой элемент оболочки", "Live shell element")
              : host.t("Холст и фигуры", "Canvas & shapes"),
      }),
    ),
    workspaceActive
      ? h(
          "span",
          { class: "design-live-pill" },
          h("span", { class: "design-live-dot" }),
          host.t("Холст активен", "Canvas on"),
        )
      : button(host.t("Открыть холст", "Open canvas"), () => host.openWorkspace(), {
          title: host.t("Показать панель инструментов и сетку", "Show the tool rail and grid"),
          active: true,
        }),
  );

  const strip = h(
    "div",
    { class: "design-subtabs", attrs: { role: "tablist" } },
    ...tabs.map((id) => {
      const def = TABS[id];
      return h("button", {
        class: `design-subtab ${id === active ? "active" : ""}`,
        text: host.t(def.ru, def.en),
        attrs: {
          type: "button",
          role: "tab",
          "aria-selected": id === active ? "true" : "false",
        },
        on: {
          click: () => {
            host.setSubTab(id);
            host.refreshPanel();
          },
        },
      });
    }),
  );
  wrap.append(header, strip);

  const content = h("div", { class: "design-content" });
  wrap.append(content);

  if (active === "layers") {
    renderLayersTab(host, content);
    return wrap;
  }
  if (active === "project") {
    renderProjectTab(host, content, single);
    return wrap;
  }

  if (layers.length > 0) {
    if (single === null) {
      content.append(multiNote(host, layers.length));
      return wrap;
    }
    switch (active) {
      case "geometry":
        renderCustomGeometryTab(host, content, single);
        break;
      case "transform":
        renderCustomTransformTab(host, content, single);
        break;
      case "appearance":
        renderCustomAppearanceTab(host, content, single);
        break;
      case "effects":
        renderCustomEffectsTab(host, content, single);
        break;
      case "points":
        renderCustomPointsTab(host, content, single);
        break;
      case "text":
        renderCustomTextTab(host, content, single);
        break;
      default:
        break;
    }
    return wrap;
  }

  if (real === null) {
    content.append(
      h("p", {
        class: "inspector-empty-line",
        text: host.t("Выберите слой или элемент оболочки.", "Select a layer or a shell element."),
      }),
    );
    return wrap;
  }
  switch (active) {
    case "geometry":
      renderRealGeometryTab(host, content);
      break;
    case "transform":
      renderRealTransformTab(host, content);
      break;
    case "appearance":
      renderRealAppearanceTab(host, content);
      break;
    case "effects":
      renderRealEffectsTab(host, content);
      break;
    default:
      break;
  }
  return wrap;
};
