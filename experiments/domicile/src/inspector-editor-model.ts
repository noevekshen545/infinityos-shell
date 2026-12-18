/**
 * Data model, persistence, project import/export and pure editing operations
 * for custom layers drawn in the inspector's visual editor.
 */

import {
  clampNumber,
  defaultTransform,
  ellipseOutlinePoints,
  finiteNumber,
  normalizeRect,
  regularPolygonPoints,
  roundNumber,
  scalePoints,
  starPoints,
  transformToCss,
  type Point,
  type Rect,
} from "./inspector-geometry";
import {
  MAX_LAYER_POINTS,
  sanitizeColor,
  sanitizeCssValue,
  sanitizeDataUrl,
  sanitizePathData,
  sanitizePoints,
  sanitizeSvg,
  sanitizeText,
} from "./inspector-sanitize";

export const EDITOR_STORAGE_KEY = "infinityos.domicile.inspector.editor.v1";
export const EDITOR_PROJECT_FORMAT = "infinityos-inspector-project";

export const EDITOR_LAYER_KINDS = [
  "panel",
  "rect",
  "ellipse",
  "line",
  "arrow",
  "polygon",
  "points",
  "star",
  "path",
  "text",
  "image",
  "svg",
] as const;

export type EditorLayerKind = (typeof EDITOR_LAYER_KINDS)[number];
export type EditorLayerBand = "above" | "below";
export type EditorObjectFit = "fill" | "contain" | "cover";
export type EditorTextAlign = "left" | "center" | "right";

/** A shell surface a custom layer is pinned to (coordinates in desktop world px). */
export type EditorHostBinding = {
  selector: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type EditorLayer = {
  id: string;
  name: string;
  kind: EditorLayerKind;
  band: EditorLayerBand;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  skewX: number;
  skewY: number;
  origin: string;
  opacity: number;
  zIndex: number;
  locked: boolean;
  hidden: boolean;
  groupId: string | null;
  fill: string;
  stroke: string;
  strokeWidth: number;
  radius: number;
  shadow: string;
  blur: number;
  filter: string;
  blend: string;
  padding: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  fontStyle: "normal" | "italic";
  color: string;
  textAlign: EditorTextAlign;
  lineHeight: number;
  letterSpacing: number;
  points: Point[];
  /** Per-point marker diameter in CSS px, parallel to `points`. */
  pointSizes: number[];
  /** Optional pinned shell surface this layer follows. */
  host: EditorHostBinding | null;
  star: { points: number; innerRatio: number };
  pathData: string;
  pathWidth: number;
  pathHeight: number;
  src: string;
  svg: string;
  objectFit: EditorObjectFit;
  preserveAspect: boolean;
};

export type EditorGridSettings = {
  visible: boolean;
  snap: boolean;
  size: number;
  threshold: number;
};

export type EditorDocument = {
  version: 1;
  layers: EditorLayer[];
  grid: EditorGridSettings;
};

export type EditorProject = {
  format: typeof EDITOR_PROJECT_FORMAT;
  version: 1;
  scope: string;
  exportedAt: string;
  document: EditorDocument;
  rules: unknown;
};

export type EditorProjectParseResult = {
  document: EditorDocument;
  rules: unknown;
};

export const DEFAULT_GRID: EditorGridSettings = {
  visible: true,
  snap: true,
  size: 8,
  threshold: 6,
};

let activeEditorScope = "default";
let layerCounter = 0;

export const setEditorScope = (scope: string): void => {
  activeEditorScope = /^[a-z0-9-]{1,40}$/.test(scope) ? scope : "default";
};

export const getEditorScope = (): string => activeEditorScope;

export const editorStorageKey = (): string =>
  activeEditorScope === "default"
    ? EDITOR_STORAGE_KEY
    : `${EDITOR_STORAGE_KEY}:${activeEditorScope}`;

export const newLayerId = (prefix = "layer"): string => {
  layerCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${layerCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
};

export const newGroupId = (): string => newLayerId("group");

export const emptyEditorDocument = (): EditorDocument => ({
  version: 1,
  layers: [],
  grid: { ...DEFAULT_GRID },
});

export const cloneLayer = (layer: EditorLayer): EditorLayer =>
  JSON.parse(JSON.stringify(layer)) as EditorLayer;

export const cloneEditorDocument = (doc: EditorDocument): EditorDocument =>
  JSON.parse(JSON.stringify(doc)) as EditorDocument;

export const isEditorLayerKind = (value: unknown): value is EditorLayerKind =>
  typeof value === "string" && (EDITOR_LAYER_KINDS as readonly string[]).includes(value);

const DEFAULT_NAMES: Record<EditorLayerKind, string> = {
  panel: "Panel",
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  arrow: "Arrow",
  polygon: "Polygon",
  points: "Points",
  star: "Star",
  path: "Path",
  text: "Text",
  image: "Image",
  svg: "SVG",
};

const DEFAULT_SIZE: Record<EditorLayerKind, { width: number; height: number }> = {
  panel: { width: 320, height: 180 },
  rect: { width: 180, height: 120 },
  ellipse: { width: 160, height: 160 },
  line: { width: 220, height: 80 },
  arrow: { width: 220, height: 80 },
  polygon: { width: 160, height: 160 },
  points: { width: 160, height: 160 },
  star: { width: 180, height: 180 },
  path: { width: 200, height: 180 },
  text: { width: 220, height: 60 },
  image: { width: 240, height: 160 },
  svg: { width: 200, height: 200 },
};

const DEFAULT_FILL: Partial<Record<EditorLayerKind, string>> = {
  panel: "rgba(122, 162, 255, 0.16)",
  rect: "rgba(122, 162, 255, 0.28)",
  ellipse: "rgba(122, 162, 255, 0.28)",
  polygon: "rgba(122, 162, 255, 0.28)",
  points: "rgba(122, 162, 255, 0.92)",
  star: "rgba(255, 196, 92, 0.32)",
  line: "none",
  arrow: "none",
  path: "rgba(122, 162, 255, 0.24)",
  text: "transparent",
  image: "transparent",
  svg: "transparent",
};

const DEFAULT_STROKE: Partial<Record<EditorLayerKind, string>> = {
  panel: "rgba(190, 214, 255, 0.55)",
  rect: "rgba(190, 214, 255, 0.85)",
  ellipse: "rgba(190, 214, 255, 0.85)",
  polygon: "rgba(190, 214, 255, 0.85)",
  points: "#ffffff",
  star: "#ffd08a",
  line: "#eef4ff",
  arrow: "#eef4ff",
  path: "#bcd2ff",
  text: "none",
  image: "none",
  svg: "none",
};

export const defaultPathData = (width: number, height: number): string => {
  const w = roundNumber(Math.max(1, width), 2);
  const h = roundNumber(Math.max(1, height), 2);
  return `M ${roundNumber(w * 0.5, 2)} 0 L ${w} ${h} L 0 ${h} Z`;
};

export const layerTransform = (layer: EditorLayer): string =>
  transformToCss({
    rotation: layer.rotation,
    scaleX: layer.scaleX,
    scaleY: layer.scaleY,
    skewX: layer.skewX,
    skewY: layer.skewY,
  });

export const layerRect = (layer: EditorLayer): Rect => ({
  x: layer.x,
  y: layer.y,
  width: layer.width,
  height: layer.height,
});

export const isPointLayer = (kind: EditorLayerKind): boolean =>
  kind === "polygon" ||
  kind === "points" ||
  kind === "star" ||
  kind === "line" ||
  kind === "arrow";

export const minVertexCount = (kind: EditorLayerKind): number => {
  if (kind === "line" || kind === "arrow") return 2;
  if (kind === "polygon" || kind === "star") return 3;
  if (kind === "points") return 1;
  return 1;
};

export const DEFAULT_POINT_SIZE = 12;
export const MIN_POINT_SIZE = 2;
export const MAX_POINT_SIZE = 256;

/** One marker diameter per point, preserving supplied values and filling gaps. */
export const normalisePointSizes = (
  raw: unknown,
  count: number,
  fallback = DEFAULT_POINT_SIZE,
): number[] => {
  const source = Array.isArray(raw) ? raw : [];
  const result: number[] = [];
  const safeFallback = roundNumber(clampNumber(finiteNumber(fallback, DEFAULT_POINT_SIZE), MIN_POINT_SIZE, MAX_POINT_SIZE), 2);
  for (let index = 0; index < count; index += 1) {
    const candidate = source[index];
    const number = typeof candidate === "number" ? candidate : finiteNumber(candidate, Number.NaN);
    result.push(
      Number.isFinite(number)
        ? roundNumber(clampNumber(number, MIN_POINT_SIZE, MAX_POINT_SIZE), 2)
        : index > 0 && result[index - 1] !== undefined
          ? result[index - 1]!
          : safeFallback,
    );
  }
  return result;
};

export const sanitizeHostBinding = (raw: unknown): EditorHostBinding | null => {
  if (raw === null || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const selector = typeof source.selector === "string" ? source.selector.trim().slice(0, 400) : "";
  if (selector === "") return null;
  const x = finiteNumber(source.x, Number.NaN);
  const y = finiteNumber(source.y, Number.NaN);
  const width = finiteNumber(source.width, Number.NaN);
  const height = finiteNumber(source.height, Number.NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return null;
  }
  if (width < 1 || height < 1) return null;
  const rawLabel = typeof source.label === "string" ? sanitizeText(source.label, 80).trim() : "";
  return {
    selector,
    label: rawLabel === "" ? selector : rawLabel,
    x: roundNumber(clampNumber(x, -100_000, 100_000), 2),
    y: roundNumber(clampNumber(y, -100_000, 100_000), 2),
    width: roundNumber(clampNumber(width, 1, 100_000), 2),
    height: roundNumber(clampNumber(height, 1, 100_000), 2),
  };
};

export const isClosedPointLayer = (kind: EditorLayerKind): boolean =>
  kind === "polygon" || kind === "star";

const defaultPointsFor = (kind: EditorLayerKind, width: number, height: number): Point[] => {
  if (kind === "star") return starPoints(5, 0.45, width, height);
  if (kind === "polygon") return regularPolygonPoints(6, width, height);
  if (kind === "points") return [{ x: roundNumber(width / 2, 2), y: roundNumber(height / 2, 2) }];
  if (kind === "line" || kind === "arrow") {
    return [
      { x: 0, y: 0 },
      { x: roundNumber(width, 2), y: roundNumber(height, 2) },
    ];
  }
  return [];
};

const ORIGIN_PATTERN =
  /^(?:left|right|top|bottom|center|0|-?\d+(?:\.\d+)?(?:%|px))(?:\s+(?:left|right|top|bottom|center|0|-?\d+(?:\.\d+)?(?:%|px)))?$/;

const readNumber = (value: unknown, fallback: number, min: number, max: number): number => {
  const number = finiteNumber(value, Number.NaN);
  if (!Number.isFinite(number)) return fallback;
  return roundNumber(clampNumber(number, min, max), 2);
};

const readTextAlign = (value: unknown, fallback: EditorTextAlign): EditorTextAlign =>
  value === "left" || value === "center" || value === "right" ? value : fallback;

const readObjectFit = (value: unknown, fallback: EditorObjectFit): EditorObjectFit =>
  value === "fill" || value === "contain" || value === "cover" ? value : fallback;

/** Validate and normalize one persisted layer. Returns null for unusable data. */
export const sanitizeEditorLayer = (raw: unknown, index = 0): EditorLayer | null => {
  if (raw === null || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  if (!isEditorLayerKind(source.kind)) return null;
  const kind = source.kind;
  const defaultSize = DEFAULT_SIZE[kind];

  const rawId = typeof source.id === "string" ? source.id.trim() : "";
  const id = /^[A-Za-z0-9_-]{1,80}$/.test(rawId) ? rawId : `layer-restored-${index + 1}-${Date.now().toString(36)}`;

  const width = readNumber(source.width, defaultSize.width, 4, 100_000);
  const height = readNumber(source.height, defaultSize.height, 4, 100_000);
  const x = readNumber(source.x, 0, -100_000, 100_000);
  const y = readNumber(source.y, 0, -100_000, 100_000);
  const zIndex = Math.round(readNumber(source.zIndex, index + 1, -100_000, 100_000));
  const band: EditorLayerBand = source.band === "below" ? "below" : "above";
  const kindDefault = kind;

  const rawStar = source.star !== null && typeof source.star === "object"
    ? (source.star as Record<string, unknown>)
    : {};
  const star = {
    points: Math.round(readNumber(rawStar.points, 5, 3, 128)),
    innerRatio: readNumber(rawStar.innerRatio, 0.45, 0.02, 0.98),
  };

  let points = sanitizePoints(source.points, width, height);
  if (points.length === 0 && (isPointLayer(kind) || kind === "star" || kind === "polygon")) {
    if (kind === "star") points = starPoints(star.points, star.innerRatio, width, height);
    else if (kind === "polygon") points = regularPolygonPoints(6, width, height);
    else points = defaultPointsFor(kind, width, height);
  }
  if (kind === "polygon" && points.length < 3) points = regularPolygonPoints(6, width, height);
  if (kind === "star" && points.length < 4) points = starPoints(star.points, star.innerRatio, width, height);
  if ((kind === "line" || kind === "arrow") && points.length < 2) {
    points = defaultPointsFor(kind, width, height);
  }
  if (points.length > MAX_LAYER_POINTS) points = points.slice(0, MAX_LAYER_POINTS);
  const pointSizes = normalisePointSizes(source.pointSizes, points.length);
  const host = sanitizeHostBinding(source.host);

  const pathWidth = readNumber(source.pathWidth, width, 1, 100_000);
  const pathHeight = readNumber(source.pathHeight, height, 1, 100_000);
  let pathData = sanitizePathData(source.pathData);
  if (pathData === "" && kind === "path") pathData = defaultPathData(pathWidth, pathHeight);

  let src = "";
  if (kind === "image") {
    if (typeof source.src === "string" && source.src.trim() !== "") {
      const cleanSrc = sanitizeDataUrl(source.src);
      if (cleanSrc === null) return null;
      src = cleanSrc;
    }
  }
  let svg = "";
  if (kind === "svg") {
    if (typeof source.svg === "string" && source.svg.trim() !== "") {
      const cleanSvg = sanitizeSvg(source.svg);
      if (cleanSvg === null) return null;
      svg = cleanSvg;
    }
  }

  const rawOrigin = typeof source.origin === "string" ? source.origin.trim() : "";
  const origin = ORIGIN_PATTERN.test(rawOrigin) ? rawOrigin : "50% 50%";
  const rawGroup = typeof source.groupId === "string" ? source.groupId.trim() : "";
  const groupId = /^[A-Za-z0-9_-]{1,60}$/.test(rawGroup) ? rawGroup : null;

  const rawName = typeof source.name === "string" ? sanitizeText(source.name, 80).trim() : "";
  const name = rawName === "" ? `${DEFAULT_NAMES[kindDefault]} ${index + 1}` : rawName;

  const fontWeight = Math.round(readNumber(source.fontWeight, 600, 100, 900));
  const fontFamilyRaw = sanitizeCssValue(source.fontFamily, 160).replace(/["'\\]/g, "");
  const fontFamily = fontFamilyRaw === "" ? "Inter, Segoe UI, sans-serif" : fontFamilyRaw;

  return {
    id,
    name,
    kind,
    band,
    x,
    y,
    width,
    height,
    rotation: readNumber(source.rotation, 0, -36_000, 36_000),
    scaleX: readNumber(source.scaleX, 1, -100, 100),
    scaleY: readNumber(source.scaleY, 1, -100, 100),
    skewX: readNumber(source.skewX, 0, -89, 89),
    skewY: readNumber(source.skewY, 0, -89, 89),
    origin,
    opacity: readNumber(source.opacity, 1, 0, 1),
    zIndex,
    locked: source.locked === true,
    hidden: source.hidden === true,
    groupId,
    fill: sanitizeColor(source.fill, DEFAULT_FILL[kind] ?? "transparent"),
    stroke: sanitizeColor(source.stroke, DEFAULT_STROKE[kind] ?? "none"),
    strokeWidth: readNumber(source.strokeWidth, kind === "line" || kind === "arrow" ? 2.5 : 1.5, 0, 1000),
    radius: readNumber(source.radius, kind === "panel" ? 18 : 0, 0, 10_000),
    shadow:
      typeof source.shadow === "string"
        ? sanitizeCssValue(source.shadow, 300)
        : kind === "panel" || kind === "rect" || kind === "ellipse"
          ? "0 18px 48px rgba(0, 0, 0, 0.35)"
          : "",
    blur: readNumber(source.blur, kind === "panel" ? 14 : 0, 0, 500),
    filter: sanitizeCssValue(source.filter, 260),
    blend: sanitizeCssValue(source.blend, 40) || "normal",
    padding: readNumber(source.padding, kind === "panel" ? 14 : kind === "text" ? 4 : 0, 0, 2000),
    text: sanitizeText(source.text, 20_000),
    fontSize: readNumber(source.fontSize, kind === "text" ? 24 : 16, 1, 1000),
    fontFamily,
    fontWeight,
    fontStyle: source.fontStyle === "italic" ? "italic" : "normal",
    color: sanitizeColor(source.color, "#eef4ff"),
    textAlign: readTextAlign(source.textAlign, kind === "text" ? "left" : "center"),
    lineHeight: readNumber(source.lineHeight, 1.25, 0.1, 10),
    letterSpacing: readNumber(source.letterSpacing, 0, -100, 100),
    points,
    pointSizes,
    host,
    star,
    pathData,
    pathWidth,
    pathHeight,
    src,
    svg,
    objectFit: readObjectFit(source.objectFit, "fill"),
    preserveAspect: source.preserveAspect === true,
  };
};

const sanitizeGrid = (raw: unknown): EditorGridSettings => {
  if (raw === null || typeof raw !== "object") return { ...DEFAULT_GRID };
  const source = raw as Record<string, unknown>;
  return {
    visible: typeof source.visible === "boolean" ? source.visible : DEFAULT_GRID.visible,
    snap: typeof source.snap === "boolean" ? source.snap : DEFAULT_GRID.snap,
    size: readNumber(source.size, DEFAULT_GRID.size, 2, 256),
    threshold: readNumber(source.threshold, DEFAULT_GRID.threshold, 0, 48),
  };
};

export const reindexLayers = (layers: readonly EditorLayer[]): EditorLayer[] =>
  layers.map((layer, index) => ({ ...layer, zIndex: index + 1 }));

/** Stable sort by zIndex (ties keep their array order); array order is paint order. */
export const sortLayers = (layers: readonly EditorLayer[]): EditorLayer[] =>
  layers
    .map((layer, index) => ({ layer, index }))
    .sort((a, b) => a.layer.zIndex - b.layer.zIndex || a.index - b.index)
    .map((entry) => entry.layer);

export const sanitizeEditorDocument = (raw: unknown): EditorDocument => {
  if (raw === null || typeof raw !== "object") return emptyEditorDocument();
  const source = raw as Record<string, unknown>;
  const list = Array.isArray(source.layers) ? source.layers.slice(0, 500) : [];
  const layers: EditorLayer[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < list.length; index += 1) {
    const layer = sanitizeEditorLayer(list[index], index);
    if (layer === null) continue;
    let id = layer.id;
    while (seen.has(id)) id = newLayerId();
    seen.add(id);
    layers.push(id === layer.id ? layer : { ...layer, id });
  }
  return {
    version: 1,
    layers: reindexLayers(sortLayers(layers)),
    grid: sanitizeGrid(source.grid),
  };
};

export const readEditorDocument = (): EditorDocument => {
  try {
    if (typeof localStorage === "undefined") return emptyEditorDocument();
    const raw = localStorage.getItem(editorStorageKey());
    if (raw === null) return emptyEditorDocument();
    return sanitizeEditorDocument(JSON.parse(raw) as unknown);
  } catch {
    return emptyEditorDocument();
  }
};

export const writeEditorDocument = (doc: EditorDocument): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(editorStorageKey(), JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
};

/* -------------------------------------------------------------------------- */
/* Layer construction                                                         */
/* -------------------------------------------------------------------------- */

export type LayerOverrides = Partial<Omit<EditorLayer, "kind" | "id">> & {
  id?: string;
};

export const createEditorLayer = (
  kind: EditorLayerKind,
  rect?: Partial<Rect>,
  overrides: LayerOverrides = {},
): EditorLayer => {
  const defaultSize = DEFAULT_SIZE[kind];
  const width = roundNumber(Math.max(4, finiteNumber(rect?.width, defaultSize.width)), 2);
  const height = roundNumber(Math.max(4, finiteNumber(rect?.height, defaultSize.height)), 2);
  const x = roundNumber(finiteNumber(rect?.x, 0), 2);
  const y = roundNumber(finiteNumber(rect?.y, 0), 2);
  const star = { points: 5, innerRatio: 0.45, ...(overrides.star ?? {}) };
  const raw: Record<string, unknown> = {
    ...overrides,
    id: overrides.id ?? newLayerId(kind),
    name: overrides.name ?? DEFAULT_NAMES[kind],
    kind,
    x,
    y,
    width,
    height,
    zIndex: overrides.zIndex ?? 1,
    fill: overrides.fill ?? DEFAULT_FILL[kind] ?? "transparent",
    stroke: overrides.stroke ?? DEFAULT_STROKE[kind] ?? "none",
    strokeWidth:
      overrides.strokeWidth ?? (kind === "line" || kind === "arrow" ? 2.5 : kind === "text" || kind === "image" || kind === "svg" ? 0 : 1.5),
    radius: overrides.radius ?? (kind === "panel" ? 18 : 0),
    shadow:
      overrides.shadow ??
      (kind === "panel" || kind === "rect" || kind === "ellipse" ? "0 18px 48px rgba(0, 0, 0, 0.35)" : ""),
    blur: overrides.blur ?? (kind === "panel" ? 14 : 0),
    padding: overrides.padding ?? (kind === "panel" ? 14 : kind === "text" ? 4 : 0),
    text: overrides.text ?? (kind === "text" ? "Text" : ""),
    fontSize: overrides.fontSize ?? (kind === "text" ? 24 : 16),
    fontWeight: overrides.fontWeight ?? 600,
    color: overrides.color ?? "#eef4ff",
    textAlign: overrides.textAlign ?? (kind === "text" ? "left" : "center"),
    preserveAspect: overrides.preserveAspect ?? (kind === "svg"),
    star,
    points: overrides.points ?? defaultPointsFor(kind, width, height),
    pointSizes: overrides.pointSizes ?? [],
    host: overrides.host ?? null,
    pathData: overrides.pathData ?? (kind === "path" ? defaultPathData(width, height) : ""),
    pathWidth: overrides.pathWidth ?? width,
    pathHeight: overrides.pathHeight ?? height,
    src: overrides.src ?? "",
    svg: overrides.svg ?? "",
    objectFit: overrides.objectFit ?? "fill",
    origin: overrides.origin ?? "50% 50%",
    opacity: overrides.opacity ?? 1,
    scaleX: overrides.scaleX ?? 1,
    scaleY: overrides.scaleY ?? 1,
    rotation: overrides.rotation ?? 0,
    skewX: overrides.skewX ?? 0,
    skewY: overrides.skewY ?? 0,
    band: overrides.band ?? "above",
    locked: overrides.locked ?? false,
    hidden: overrides.hidden ?? false,
    groupId: overrides.groupId ?? null,
  };
  const layer = sanitizeEditorLayer(raw, 0);
  if (layer !== null) return layer;
  // Should only happen for an override with an invalid kind-specific payload
  // (e.g. unsafe SVG); fall back to a clean default layer of the same kind.
  const fallback = sanitizeEditorLayer(
    { id: raw.id, kind, x, y, width, height, zIndex: raw.zIndex },
    0,
  );
  if (fallback === null) throw new Error(`Invalid editor layer kind: ${kind}`);
  return fallback;
};

/* -------------------------------------------------------------------------- */
/* Layer list operations                                                      */
/* -------------------------------------------------------------------------- */

const readPatchNumber = (value: unknown, fallback: number, min: number, max: number): number => {
  const number = finiteNumber(value, Number.NaN);
  if (!Number.isFinite(number)) return fallback;
  return roundNumber(clampNumber(number, min, max), 2);
};

/**
 * Sanitize a partial layer edit coming from panel fields or canvas actions.
 * Returns null when the patch contains an unsafe payload (SVG/path/data URL)
 * so the caller can keep the previous layer and tell the user.
 */
export const mergeLayerPatch = (
  current: EditorLayer,
  patch: Partial<EditorLayer>,
): EditorLayer | null => {
  const next: EditorLayer = { ...current };
  if (patch.name !== undefined) {
    const name = sanitizeText(patch.name, 80).trim();
    if (name !== "") next.name = name;
  }
  if (patch.x !== undefined) next.x = readPatchNumber(patch.x, current.x, -100_000, 100_000);
  if (patch.y !== undefined) next.y = readPatchNumber(patch.y, current.y, -100_000, 100_000);
  if (patch.width !== undefined) next.width = readPatchNumber(patch.width, current.width, 4, 100_000);
  if (patch.height !== undefined) next.height = readPatchNumber(patch.height, current.height, 4, 100_000);
  if (
    isPointLayer(current.kind) &&
    (next.width !== current.width || next.height !== current.height) &&
    patch.points === undefined
  ) {
    next.points = scalePoints(current.points, current.width, current.height, next.width, next.height);
  }
  if (patch.points !== undefined) next.points = sanitizePoints(patch.points, next.width, next.height);
  if (patch.pointSizes !== undefined) {
    next.pointSizes = normalisePointSizes(patch.pointSizes, next.points.length);
  } else if (patch.points !== undefined && next.points.length !== current.points.length) {
    next.pointSizes = normalisePointSizes(current.pointSizes, next.points.length);
  }
  if (patch.host !== undefined) {
    if (patch.host === null) next.host = null;
    else {
      const host = sanitizeHostBinding(patch.host);
      if (host !== null) next.host = host;
    }
  }
  if (patch.rotation !== undefined) next.rotation = readPatchNumber(patch.rotation, current.rotation, -36_000, 36_000);
  if (patch.scaleX !== undefined) next.scaleX = readPatchNumber(patch.scaleX, current.scaleX, -100, 100);
  if (patch.scaleY !== undefined) next.scaleY = readPatchNumber(patch.scaleY, current.scaleY, -100, 100);
  if (patch.skewX !== undefined) next.skewX = readPatchNumber(patch.skewX, current.skewX, -89, 89);
  if (patch.skewY !== undefined) next.skewY = readPatchNumber(patch.skewY, current.skewY, -89, 89);
  if (patch.origin !== undefined) {
    const origin = patch.origin.trim();
    if (ORIGIN_PATTERN.test(origin)) next.origin = origin;
  }
  if (patch.opacity !== undefined) next.opacity = readPatchNumber(patch.opacity, current.opacity, 0, 1);
  if (patch.zIndex !== undefined) next.zIndex = Math.round(readPatchNumber(patch.zIndex, current.zIndex, -100_000, 100_000));
  if (patch.locked !== undefined) next.locked = patch.locked === true;
  if (patch.hidden !== undefined) next.hidden = patch.hidden === true;
  if (patch.band !== undefined) next.band = patch.band === "below" ? "below" : "above";
  if (patch.groupId !== undefined) {
    const group = typeof patch.groupId === "string" ? patch.groupId.trim() : "";
    next.groupId = /^[A-Za-z0-9_-]{1,60}$/.test(group) ? group : null;
  }
  if (patch.fill !== undefined) next.fill = sanitizeColor(patch.fill, current.fill);
  if (patch.stroke !== undefined) next.stroke = sanitizeColor(patch.stroke, current.stroke);
  if (patch.strokeWidth !== undefined) next.strokeWidth = readPatchNumber(patch.strokeWidth, current.strokeWidth, 0, 1000);
  if (patch.radius !== undefined) next.radius = readPatchNumber(patch.radius, current.radius, 0, 10_000);
  if (patch.shadow !== undefined) next.shadow = sanitizeCssValue(patch.shadow, 300);
  if (patch.blur !== undefined) next.blur = readPatchNumber(patch.blur, current.blur, 0, 500);
  if (patch.filter !== undefined) next.filter = sanitizeCssValue(patch.filter, 260);
  if (patch.blend !== undefined) next.blend = sanitizeCssValue(patch.blend, 40) || "normal";
  if (patch.padding !== undefined) next.padding = readPatchNumber(patch.padding, current.padding, 0, 2000);
  if (patch.text !== undefined) next.text = sanitizeText(patch.text, 20_000);
  if (patch.fontSize !== undefined) next.fontSize = readPatchNumber(patch.fontSize, current.fontSize, 1, 1000);
  if (patch.fontFamily !== undefined) {
    const family = sanitizeCssValue(patch.fontFamily, 160).replace(/["'\\]/g, "");
    next.fontFamily = family === "" ? current.fontFamily : family;
  }
  if (patch.fontWeight !== undefined) {
    next.fontWeight = Math.round(readPatchNumber(patch.fontWeight, current.fontWeight, 100, 900));
  }
  if (patch.fontStyle !== undefined) next.fontStyle = patch.fontStyle === "italic" ? "italic" : "normal";
  if (patch.color !== undefined) next.color = sanitizeColor(patch.color, current.color);
  if (patch.textAlign !== undefined) next.textAlign = readTextAlign(patch.textAlign, current.textAlign);
  if (patch.lineHeight !== undefined) next.lineHeight = readPatchNumber(patch.lineHeight, current.lineHeight, 0.1, 10);
  if (patch.letterSpacing !== undefined) {
    next.letterSpacing = readPatchNumber(patch.letterSpacing, current.letterSpacing, -100, 100);
  }
  if (patch.star !== undefined && patch.star !== null && typeof patch.star === "object") {
    next.star = {
      points: Math.round(readNumber(patch.star.points, current.star.points, 3, 128)),
      innerRatio: readNumber(patch.star.innerRatio, current.star.innerRatio, 0.02, 0.98),
    };
  }
  if (patch.pathWidth !== undefined) next.pathWidth = readPatchNumber(patch.pathWidth, current.pathWidth, 1, 100_000);
  if (patch.pathHeight !== undefined) next.pathHeight = readPatchNumber(patch.pathHeight, current.pathHeight, 1, 100_000);
  if (patch.objectFit !== undefined) next.objectFit = readObjectFit(patch.objectFit, current.objectFit);
  if (patch.preserveAspect !== undefined) next.preserveAspect = patch.preserveAspect === true;
  if (patch.kind !== undefined && isEditorLayerKind(patch.kind)) next.kind = patch.kind;
  if (patch.pathData !== undefined) {
    const rawPath = typeof patch.pathData === "string" ? patch.pathData : "";
    const cleanPath = sanitizePathData(rawPath);
    if (rawPath.trim() !== "" && cleanPath === "") return null;
    next.pathData = cleanPath;
  }
  if (patch.svg !== undefined) {
    const rawSvg = typeof patch.svg === "string" ? patch.svg : "";
    if (rawSvg.trim() === "") {
      next.svg = "";
    } else {
      const cleanSvg = sanitizeSvg(rawSvg);
      if (cleanSvg === null) return null;
      next.svg = cleanSvg;
    }
  }
  if (patch.src !== undefined) {
    const rawSrc = typeof patch.src === "string" ? patch.src : "";
    if (rawSrc.trim() === "") {
      next.src = "";
    } else {
      const cleanSrc = sanitizeDataUrl(rawSrc);
      if (cleanSrc === null) return null;
      next.src = cleanSrc;
    }
  }
  return next;
};

export const findLayer = (
  doc: EditorDocument,
  id: string,
): EditorLayer | undefined => doc.layers.find((layer) => layer.id === id);

export const docWithLayers = (doc: EditorDocument, layers: readonly EditorLayer[]): EditorDocument => ({
  ...doc,
  layers: reindexLayers(layers),
});

export const addLayer = (doc: EditorDocument, layer: EditorLayer): EditorDocument => {
  const copy = cloneLayer(layer);
  copy.zIndex = doc.layers.length + 1;
  return docWithLayers(doc, [...doc.layers, copy]);
};

export const removeLayers = (doc: EditorDocument, ids: readonly string[]): EditorDocument => {
  const set = new Set(ids);
  return docWithLayers(
    doc,
    doc.layers.filter((layer) => !set.has(layer.id)),
  );
};

export const patchLayer = (
  doc: EditorDocument,
  id: string,
  patch: Partial<EditorLayer>,
): EditorDocument => ({
  ...doc,
  layers: doc.layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
});

export const replaceLayer = (doc: EditorDocument, next: EditorLayer): EditorDocument => ({
  ...doc,
  layers: doc.layers.map((layer) => (layer.id === next.id ? next : layer)),
});

/** Move, resize or scale one layer, proportionally scaling point geometry. */
export const resizeLayer = (layer: EditorLayer, rect: Partial<Rect>): EditorLayer => {
  const width = rect.width === undefined ? layer.width : roundNumber(Math.max(4, rect.width), 2);
  const height = rect.height === undefined ? layer.height : roundNumber(Math.max(4, rect.height), 2);
  const next: EditorLayer = {
    ...layer,
    x: rect.x === undefined ? layer.x : roundNumber(rect.x, 2),
    y: rect.y === undefined ? layer.y : roundNumber(rect.y, 2),
    width,
    height,
  };
  if (isPointLayer(layer.kind) && (width !== layer.width || height !== layer.height)) {
    next.points = scalePoints(layer.points, layer.width, layer.height, width, height);
  }
  return next;
};

export const moveLayer = (doc: EditorDocument, id: string, x: number, y: number): EditorDocument =>
  patchLayer(doc, id, { x: roundNumber(x, 2), y: roundNumber(y, 2) });

export const duplicateLayer = (
  doc: EditorDocument,
  id: string,
  offset = 16,
  groupId: string | null = null,
): { doc: EditorDocument; newId: string } | null => {
  const index = doc.layers.findIndex((layer) => layer.id === id);
  const source = doc.layers[index];
  if (source === undefined) return null;
  const copy = cloneLayer(source);
  const newId = newLayerId(source.kind);
  copy.id = newId;
  copy.name = `${source.name} copy`.slice(0, 80);
  copy.x = roundNumber(source.x + offset, 2);
  copy.y = roundNumber(source.y + offset, 2);
  copy.zIndex = doc.layers.length + 1;
  copy.groupId = groupId;
  const layers = [...doc.layers];
  // Insert the duplicate right above its source, then re-index. This keeps
  // multi-layer duplicates in a predictable paint order while still matching
  // array order == z order.
  layers.splice(Math.min(layers.length, index + 1), 0, copy);
  return { doc: docWithLayers(doc, layers), newId };
};

export const duplicateLayers = (
  doc: EditorDocument,
  ids: readonly string[],
  offset = 16,
): { doc: EditorDocument; newIds: string[] } => {
  const set = new Set(ids);
  let next = doc;
  const newIds: string[] = [];
  const groupMap = new Map<string, string>();
  for (const layer of doc.layers) {
    if (!set.has(layer.id)) continue;
    let targetGroup: string | null = null;
    if (layer.groupId !== null) {
      const existing = groupMap.get(layer.groupId);
      if (existing === undefined) {
        targetGroup = newGroupId();
        groupMap.set(layer.groupId, targetGroup);
      } else {
        targetGroup = existing;
      }
    }
    const result = duplicateLayer(next, layer.id, offset, targetGroup);
    if (result === null) continue;
    next = result.doc;
    newIds.push(result.newId);
  }
  return { doc: next, newIds };
};

export type ReorderAction = "forward" | "backward" | "front" | "back";

export const reorderLayers = (
  doc: EditorDocument,
  ids: readonly string[],
  action: ReorderAction,
): EditorDocument => {
  const selected = new Set(ids);
  if (selected.size === 0) return doc;
  const layers = doc.layers.map((layer) => ({ ...layer }));
  if (action === "front") {
    const picked = layers.filter((layer) => selected.has(layer.id));
    const rest = layers.filter((layer) => !selected.has(layer.id));
    return docWithLayers(doc, [...rest, ...picked]);
  }
  if (action === "back") {
    const picked = layers.filter((layer) => selected.has(layer.id));
    const rest = layers.filter((layer) => !selected.has(layer.id));
    return docWithLayers(doc, [...picked, ...rest]);
  }
  if (action === "forward") {
    for (let index = layers.length - 2; index >= 0; index -= 1) {
      const current = layers[index];
      const next = layers[index + 1];
      if (current === undefined || next === undefined) continue;
      if (selected.has(current.id) && !selected.has(next.id)) {
        layers[index] = next;
        layers[index + 1] = current;
      }
    }
    return docWithLayers(doc, layers);
  }
  for (let index = 1; index < layers.length; index += 1) {
    const current = layers[index];
    const previous = layers[index - 1];
    if (current === undefined || previous === undefined) continue;
    if (selected.has(current.id) && !selected.has(previous.id)) {
      layers[index] = previous;
      layers[index - 1] = current;
    }
  }
  return docWithLayers(doc, layers);
};

/** Move a layer to an explicit 1-based z position. */
export const setLayerZ = (doc: EditorDocument, id: string, z: number): EditorDocument => {
  const layers = doc.layers.map((layer) => ({ ...layer }));
  const index = layers.findIndex((layer) => layer.id === id);
  if (index === -1) return doc;
  const [layer] = layers.splice(index, 1);
  if (layer === undefined) return doc;
  const target = clampNumber(Math.round(finiteNumber(z, index + 1)) - 1, 0, layers.length);
  layers.splice(target, 0, layer);
  return docWithLayers(doc, layers);
};

export const groupLayers = (
  doc: EditorDocument,
  ids: readonly string[],
  groupId = newGroupId(),
): EditorDocument => {
  const selected = new Set(ids);
  if (selected.size < 2) return doc;
  return {
    ...doc,
    layers: doc.layers.map((layer) => (selected.has(layer.id) ? { ...layer, groupId } : layer)),
  };
};

export const ungroupLayers = (doc: EditorDocument, ids: readonly string[]): EditorDocument => {
  const selected = new Set(ids);
  return {
    ...doc,
    layers: doc.layers.map((layer) =>
      selected.has(layer.id) ? { ...layer, groupId: null } : layer,
    ),
  };
};

export const layersInGroup = (doc: EditorDocument, groupId: string): string[] =>
  doc.layers.filter((layer) => layer.groupId === groupId).map((layer) => layer.id);

/* -------------------------------------------------------------------------- */
/* Shape conversion and vertex editing                                        */
/* -------------------------------------------------------------------------- */

export const setStarShape = (
  doc: EditorDocument,
  id: string,
  count: number,
  innerRatio: number,
): EditorDocument => {
  const layer = findLayer(doc, id);
  if (layer === undefined) return doc;
  const points = Math.round(clampNumber(finiteNumber(count, 5), 3, 128));
  const ratio = roundNumber(clampNumber(finiteNumber(innerRatio, 0.45), 0.02, 0.98), 3);
  const vertices = starPoints(points, ratio, layer.width, layer.height);
  return replaceLayer(doc, {
    ...layer,
    kind: "star",
    star: { points, innerRatio: ratio },
    points: vertices,
    pointSizes: normalisePointSizes([], vertices.length),
  });
};

export const setPolygonShape = (
  doc: EditorDocument,
  id: string,
  sides: number,
  rotationDeg = 0,
): EditorDocument => {
  const layer = findLayer(doc, id);
  if (layer === undefined) return doc;
  const count = Math.round(clampNumber(finiteNumber(sides, 6), 3, 128));
  const vertices = regularPolygonPoints(count, layer.width, layer.height, rotationDeg);
  return replaceLayer(doc, {
    ...layer,
    kind: "polygon",
    points: vertices,
    pointSizes: normalisePointSizes([], vertices.length),
  });
};

export const setEllipseShape = (doc: EditorDocument, id: string): EditorDocument => {
  const layer = findLayer(doc, id);
  if (layer === undefined) return doc;
  const vertices = ellipseOutlinePoints(layer.width, layer.height, 40);
  return replaceLayer(doc, {
    ...layer,
    kind: "polygon",
    points: vertices,
    pointSizes: normalisePointSizes([], vertices.length),
  });
};

export const setVerticesFromPath = (
  doc: EditorDocument,
  id: string,
  points: readonly Point[],
): EditorDocument => {
  const layer = findLayer(doc, id);
  if (layer === undefined || points.length < 2) return doc;
  const clamped = points.slice(0, MAX_LAYER_POINTS).map((point) => ({
    x: roundNumber(clampNumber(finiteNumber(point.x, 0), 0, layer.width), 2),
    y: roundNumber(clampNumber(finiteNumber(point.y, 0), 0, layer.height), 2),
  }));
  return replaceLayer(doc, {
    ...layer,
    kind: "polygon",
    points: clamped,
    pointSizes: normalisePointSizes([], clamped.length),
  });
};

export const updateLayerVertex = (
  doc: EditorDocument,
  id: string,
  index: number,
  point: Point,
): EditorDocument => {
  const layer = findLayer(doc, id);
  if (layer === undefined) return doc;
  const current = layer.points[index];
  if (current === undefined) return doc;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return doc;
  const points = layer.points.map((item, itemIndex) =>
    itemIndex === index
      ? {
          x: roundNumber(clampNumber(point.x, 0, layer.width), 2),
          y: roundNumber(clampNumber(point.y, 0, layer.height), 2),
        }
      : item,
  );
  return replaceLayer(doc, { ...layer, points });
};

/** Insert a vertex after `afterIndex` (defaults to the last vertex). */
export const addLayerVertex = (
  doc: EditorDocument,
  id: string,
  afterIndex?: number,
  point?: Point,
): EditorDocument => {
  const layer = findLayer(doc, id);
  if (layer === undefined) return doc;
  if (layer.points.length >= MAX_LAYER_POINTS) return doc;
  const index = afterIndex === undefined ? layer.points.length - 1 : Math.round(afterIndex);
  const clampedIndex = clampNumber(index, -1, layer.points.length - 1);
  const previous = layer.points[clampedIndex];
  const nextIndex = clampedIndex + 1;
  const next =
    nextIndex < layer.points.length
      ? layer.points[nextIndex]
      : isClosedPointLayer(layer.kind)
        ? layer.points[0]
        : undefined;
  const insertAt = clampedIndex + 1;
  let insertPoint: Point;
  if (point !== undefined && Number.isFinite(point.x) && Number.isFinite(point.y)) {
    insertPoint = point;
  } else if (previous !== undefined && next !== undefined) {
    insertPoint = { x: (previous.x + next.x) / 2, y: (previous.y + next.y) / 2 };
  } else if (previous !== undefined) {
    insertPoint = { x: previous.x + 16, y: previous.y };
  } else {
    insertPoint = { x: layer.width / 2, y: layer.height / 2 };
  }
  const clampedPoint = {
    x: roundNumber(clampNumber(insertPoint.x, 0, layer.width), 2),
    y: roundNumber(clampNumber(insertPoint.y, 0, layer.height), 2),
  };
  const points = [...layer.points];
  points.splice(insertAt, 0, clampedPoint);
  const sizes = normalisePointSizes(layer.pointSizes, layer.points.length);
  const inherited = sizes[Math.max(0, clampedIndex)] ?? sizes[insertAt] ?? DEFAULT_POINT_SIZE;
  sizes.splice(insertAt, 0, inherited);
  return replaceLayer(doc, { ...layer, points, pointSizes: sizes });
};

export const deleteLayerVertex = (
  doc: EditorDocument,
  id: string,
  index: number,
): EditorDocument => {
  const layer = findLayer(doc, id);
  if (layer === undefined) return doc;
  if (layer.points.length <= minVertexCount(layer.kind)) return doc;
  if (index < 0 || index >= layer.points.length) return doc;
  const points = layer.points.filter((_, itemIndex) => itemIndex !== index);
  const pointSizes = normalisePointSizes(layer.pointSizes, layer.points.length).filter(
    (_, itemIndex) => itemIndex !== index,
  );
  return replaceLayer(doc, { ...layer, points, pointSizes });
};

/** Update one marker's diameter without touching its position. */
export const updateLayerPointSize = (
  doc: EditorDocument,
  id: string,
  index: number,
  size: number,
): EditorDocument => {
  const layer = findLayer(doc, id);
  const current = layer?.points[index];
  if (layer === undefined || current === undefined || !Number.isFinite(size)) return doc;
  const pointSizes = normalisePointSizes(layer.pointSizes, layer.points.length);
  pointSizes[index] = roundNumber(clampNumber(size, MIN_POINT_SIZE, MAX_POINT_SIZE), 2);
  return replaceLayer(doc, { ...layer, pointSizes });
};

/**
 * Re-anchor a host-bound layer after its shell surface moved or resized.
 * Layer offsets relative to the host scale proportionally, and marker points
 * inside the layer follow the scaled box.
 */
export const syncLayerToHostRect = (layer: EditorLayer, rect: Rect): EditorLayer => {
  const host = layer.host;
  if (host === null) return layer;
  const oldW = Math.max(1, host.width);
  const oldH = Math.max(1, host.height);
  const nextRect = {
    x: roundNumber(rect.x, 2),
    y: roundNumber(rect.y, 2),
    width: roundNumber(Math.max(1, rect.width), 2),
    height: roundNumber(Math.max(1, rect.height), 2),
  };
  const dx = layer.x - host.x;
  const dy = layer.y - host.y;
  const sx = nextRect.width / oldW;
  const sy = nextRect.height / oldH;
  const next: EditorLayer = {
    ...layer,
    x: roundNumber(nextRect.x + dx * sx, 2),
    y: roundNumber(nextRect.y + dy * sy, 2),
    width: roundNumber(Math.max(4, layer.width * sx), 2),
    height: roundNumber(Math.max(4, layer.height * sy), 2),
    host: { ...host, ...nextRect },
  };
  if (layer.points.length > 0) {
    next.points = layer.points.map((point) => ({
      x: roundNumber(clampNumber(point.x * sx, 0, next.width), 2),
      y: roundNumber(clampNumber(point.y * sy, 0, next.height), 2),
    }));
  }
  return next;
};

/* -------------------------------------------------------------------------- */
/* Project export / import                                                    */
/* -------------------------------------------------------------------------- */

export const exportEditorProject = (
  doc: EditorDocument,
  rules: unknown = {},
  scope = activeEditorScope,
): string => {
  const project: EditorProject = {
    format: EDITOR_PROJECT_FORMAT,
    version: 1,
    scope,
    exportedAt: new Date().toISOString(),
    document: sanitizeEditorDocument(doc),
    rules: rules !== null && typeof rules === "object" ? rules : {},
  };
  return JSON.stringify(project, null, 2);
};

export const parseEditorProject = (
  raw: string,
): EditorProjectParseResult | null => {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 8_000_000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  const source = parsed as Record<string, unknown>;
  if (source.format === EDITOR_PROJECT_FORMAT || source.document !== undefined) {
    const document = sanitizeEditorDocument(source.document);
    const rules =
      source.rules !== null && typeof source.rules === "object" && !Array.isArray(source.rules)
        ? source.rules
        : {};
    return { document, rules };
  }
  // Bare document (also accept legacy `{ version, layers }` exports).
  if (Array.isArray(source.layers)) {
    return { document: sanitizeEditorDocument(source), rules: {} };
  }
  return null;
};

/* -------------------------------------------------------------------------- */
/* History                                                                    */
/* -------------------------------------------------------------------------- */

export type EditorSnapshot = {
  document: EditorDocument;
  selectedIds: string[];
};

/** Snapshot undo/redo stack used by the visual editor controller. */
export class EditorHistory<T> {
  private undoStack: T[] = [];
  private redoStack: T[] = [];
  private readonly limit: number;

  constructor(limit = 80) {
    this.limit = Math.max(1, limit);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoSize(): number {
    return this.undoStack.length;
  }

  get redoSize(): number {
    return this.redoStack.length;
  }

  /** Record the state *before* an edit. Any redo branch is discarded. */
  record(snapshot: T): void {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(current: T): T | undefined {
    const previous = this.undoStack.pop();
    if (previous === undefined) return undefined;
    this.redoStack.push(current);
    if (this.redoStack.length > this.limit) this.redoStack.shift();
    return previous;
  }

  redo(current: T): T | undefined {
    const next = this.redoStack.pop();
    if (next === undefined) return undefined;
    this.undoStack.push(current);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    return next;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}

export const normalizeLayerRect = (x1: number, y1: number, x2: number, y2: number): Rect =>
  normalizeRect(x1, y1, x2, y2);

/** Transform fields for a fresh layer (no translate; x/y live in the model). */
export const defaultLayerTransform = (): ReturnType<typeof defaultTransform> => defaultTransform();
