/**
 * Pure geometry, transform and snapping math for the visual inspector editor.
 *
 * Everything here is DOM-free so the canvas interactions, numeric property
 * fields and unit tests all share one implementation.
 */

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

export type TransformState = {
  translateX: number;
  translateY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  skewX: number;
  skewY: number;
};

export type ResizeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export type HandleName = ResizeHandle | "rotate";

export const RESIZE_HANDLES: readonly ResizeHandle[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];

export const finiteNumber = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

export const clampNumber = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

export const roundNumber = (value: number, precision = 2): number => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

export const degToRad = (degrees: number): number => (degrees * Math.PI) / 180;
export const radToDeg = (radians: number): number => (radians * 180) / Math.PI;

export const defaultTransform = (): TransformState => ({
  translateX: 0,
  translateY: 0,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  skewX: 0,
  skewY: 0,
});

/* -------------------------------------------------------------------------- */
/* Shapes                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Points of a star or regular polygon inscribed in a `width × height` box,
 * starting at the top (-90°) and going clockwise. Stars alternate between
 * the outer ellipse (rx/ry) and the inner ellipse scaled by `innerRatio`.
 */
export const starPoints = (
  count: number,
  innerRatio: number,
  width: number,
  height: number,
  rotationDeg = 0,
): Point[] => {
  const spikes = Math.round(clampNumber(finiteNumber(count, 5), 3, 128));
  const ratio = clampNumber(finiteNumber(innerRatio, 0.45), 0.02, 0.98);
  const w = Math.max(1, finiteNumber(width, 100));
  const h = Math.max(1, finiteNumber(height, 100));
  const rx = w / 2;
  const ry = h / 2;
  const cx = rx;
  const cy = ry;
  const start = -Math.PI / 2 + degToRad(rotationDeg);
  const points: Point[] = [];
  for (let index = 0; index < spikes * 2; index += 1) {
    const angle = start + (index * Math.PI) / spikes;
    const factor = index % 2 === 0 ? 1 : ratio;
    points.push({
      x: roundNumber(cx + Math.cos(angle) * rx * factor, 2),
      y: roundNumber(cy + Math.sin(angle) * ry * factor, 2),
    });
  }
  return points;
};

export const regularPolygonPoints = (
  sides: number,
  width: number,
  height: number,
  rotationDeg = 0,
): Point[] => {
  const count = Math.round(clampNumber(finiteNumber(sides, 6), 3, 128));
  const w = Math.max(1, finiteNumber(width, 100));
  const h = Math.max(1, finiteNumber(height, 100));
  const rx = w / 2;
  const ry = h / 2;
  const cx = rx;
  const cy = ry;
  const start = -Math.PI / 2 + degToRad(rotationDeg);
  const points: Point[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = start + (index * Math.PI * 2) / count;
    points.push({
      x: roundNumber(cx + Math.cos(angle) * rx, 2),
      y: roundNumber(cy + Math.sin(angle) * ry, 2),
    });
  }
  return points;
};

export const ellipseOutlinePoints = (
  width: number,
  height: number,
  segments = 40,
): Point[] => {
  const count = Math.round(clampNumber(finiteNumber(segments, 40), 8, 128));
  const w = Math.max(1, finiteNumber(width, 100));
  const h = Math.max(1, finiteNumber(height, 100));
  const rx = w / 2;
  const ry = h / 2;
  const points: Point[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index * Math.PI * 2) / count;
    points.push({
      x: roundNumber(rx + Math.cos(angle) * rx, 2),
      y: roundNumber(ry + Math.sin(angle) * ry, 2),
    });
  }
  return points;
};

/** Distribute `count` points around an inset ring inside a `width` × `height` box. */
export const ringPoints = (
  count: number,
  width: number,
  height: number,
  inset = 0,
): Point[] => {
  const n = Math.round(clampNumber(finiteNumber(count, 3), 1, 128));
  const w = Math.max(1, finiteNumber(width, 100));
  const h = Math.max(1, finiteNumber(height, 100));
  const pad = clampNumber(finiteNumber(inset, 0), 0, Math.max(0, Math.min(w, h) / 2 - 1));
  if (n === 1) return [{ x: roundNumber(w / 2, 2), y: roundNumber(h / 2, 2) }];
  if (n === 2) {
    return [
      { x: roundNumber(pad, 2), y: roundNumber(h / 2, 2) },
      { x: roundNumber(w - pad, 2), y: roundNumber(h / 2, 2) },
    ];
  }
  const innerW = Math.max(1, w - pad * 2);
  const innerH = Math.max(1, h - pad * 2);
  return regularPolygonPoints(n, innerW, innerH).map((point) => ({
    x: roundNumber(point.x + pad, 2),
    y: roundNumber(point.y + pad, 2),
  }));
};

export const pointsToAttr = (points: readonly Point[]): string =>
  points.map((point) => `${roundNumber(point.x, 2)},${roundNumber(point.y, 2)}`).join(" ");

export const pointsToPath = (points: readonly Point[], closed = true): string => {
  if (points.length === 0) return "";
  const first = points[0];
  if (first === undefined) return "";
  const parts = [`M ${roundNumber(first.x, 2)} ${roundNumber(first.y, 2)}`];
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    if (point === undefined) continue;
    parts.push(`L ${roundNumber(point.x, 2)} ${roundNumber(point.y, 2)}`);
  }
  if (closed) parts.push("Z");
  return parts.join(" ");
};

/** Scale point coordinates proportionally when the layer box changes size. */
export const scalePoints = (
  points: readonly Point[],
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number,
): Point[] => {
  const sx = fromWidth > 0 ? toWidth / fromWidth : 1;
  const sy = fromHeight > 0 ? toHeight / fromHeight : 1;
  return points.map((point) => ({
    x: roundNumber(point.x * sx, 2),
    y: roundNumber(point.y * sy, 2),
  }));
};

/* -------------------------------------------------------------------------- */
/* Rectangles                                                                 */
/* -------------------------------------------------------------------------- */

export const normalizeRect = (x1: number, y1: number, x2: number, y2: number): Rect => ({
  x: roundNumber(Math.min(x1, x2), 2),
  y: roundNumber(Math.min(y1, y2), 2),
  width: roundNumber(Math.max(1, Math.abs(x2 - x1)), 2),
  height: roundNumber(Math.max(1, Math.abs(y2 - y1)), 2),
});

export const moveRect = (rect: Rect, dx: number, dy: number): Rect => ({
  x: roundNumber(rect.x + dx, 2),
  y: roundNumber(rect.y + dy, 2),
  width: roundNumber(rect.width, 2),
  height: roundNumber(rect.height, 2),
});

export const rectsIntersect = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width &&
  a.x + a.width > b.x &&
  a.y < b.y + b.height &&
  a.y + a.height > b.y;

export const rectContainsPoint = (rect: Rect, point: Point): boolean =>
  point.x >= rect.x &&
  point.x <= rect.x + rect.width &&
  point.y >= rect.y &&
  point.y <= rect.y + rect.height;

export const rotateVector = (x: number, y: number, degrees: number): Point => {
  const radians = degToRad(degrees);
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};

const anchorForHandle = (rect: Rect, handle: ResizeHandle): Point => {
  const west = handle.includes("w");
  const east = handle.includes("e");
  const north = handle.includes("n");
  const south = handle.includes("s");
  return {
    x: west ? rect.x + rect.width : east ? rect.x : rect.x + rect.width / 2,
    y: north ? rect.y + rect.height : south ? rect.y : rect.y + rect.height / 2,
  };
};

export type ResizeOptions = {
  minSize?: number;
  keepAspect?: boolean;
  rotation?: number;
  fromCenter?: boolean;
};

/**
 * Resize a rectangle by dragging `handle` by (dx, dy). Supports rotation
 * (delta is converted to the local axis frame and the opposite anchor stays
 * fixed in world space), aspect-ratio locking for corners and Alt-style
 * symmetric resizing from the centre.
 */
export const resizeRect = (
  rect: Rect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  options: ResizeOptions = {},
): Rect => {
  const minSize = Math.max(1, finiteNumber(options.minSize, 8));
  const rotation = finiteNumber(options.rotation, 0);
  const fromCenter = options.fromCenter === true;
  const keepAspect = options.keepAspect === true;
  const baseWidth = Math.max(1, finiteNumber(rect.width, 1));
  const baseHeight = Math.max(1, finiteNumber(rect.height, 1));
  const west = handle.includes("w");
  const east = handle.includes("e");
  const north = handle.includes("n");
  const south = handle.includes("s");

  let ldx = finiteNumber(dx, 0);
  let ldy = finiteNumber(dy, 0);
  if (rotation !== 0) {
    const radians = degToRad(rotation);
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const localX = ldx * cos + ldy * sin;
    const localY = -ldx * sin + ldy * cos;
    ldx = localX;
    ldy = localY;
  }

  const centerX = rect.x + baseWidth / 2;
  const centerY = rect.y + baseHeight / 2;
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + baseWidth;
  let bottom = rect.y + baseHeight;

  if (fromCenter && (west || east)) {
    const horizontal = east ? ldx : -ldx;
    left -= horizontal;
    right += horizontal;
  } else {
    if (west) left += ldx;
    if (east) right += ldx;
  }
  if (fromCenter && (north || south)) {
    const vertical = south ? ldy : -ldy;
    top -= vertical;
    bottom += vertical;
  } else {
    if (north) top += ldy;
    if (south) bottom += ldy;
  }

  // Clamp the minimum size while keeping the opposite side anchored.
  if (right - left < minSize) {
    if (fromCenter) {
      left = centerX - minSize / 2;
      right = centerX + minSize / 2;
    } else if (west) {
      left = right - minSize;
    } else {
      right = left + minSize;
    }
  }
  if (bottom - top < minSize) {
    if (fromCenter) {
      top = centerY - minSize / 2;
      bottom = centerY + minSize / 2;
    } else if (north) {
      top = bottom - minSize;
    } else {
      bottom = top + minSize;
    }
  }

  if (keepAspect && (west || east) && (north || south)) {
    const width = right - left;
    const height = bottom - top;
    const scaleX = width / baseWidth;
    const scaleY = height / baseHeight;
    let scale =
      Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
    scale = Math.max(scale, minSize / baseWidth, minSize / baseHeight);
    const newWidth = baseWidth * scale;
    const newHeight = baseHeight * scale;
    if (fromCenter) {
      left = centerX - newWidth / 2;
      right = centerX + newWidth / 2;
      top = centerY - newHeight / 2;
      bottom = centerY + newHeight / 2;
    } else {
      if (west) left = right - newWidth;
      else right = left + newWidth;
      if (north) top = bottom - newHeight;
      else bottom = top + newHeight;
    }
  }

  let next: Rect = {
    x: left,
    y: top,
    width: Math.max(minSize, right - left),
    height: Math.max(minSize, bottom - top),
  };

  if (rotation !== 0 && !fromCenter) {
    const oldCenter = { x: rect.x + baseWidth / 2, y: rect.y + baseHeight / 2 };
    const oldAnchor = anchorForHandle(rect, handle);
    const oldRelative = rotateVector(
      oldAnchor.x - oldCenter.x,
      oldAnchor.y - oldCenter.y,
      rotation,
    );
    const oldAnchorWorld = {
      x: oldCenter.x + oldRelative.x,
      y: oldCenter.y + oldRelative.y,
    };
    const newCenter = { x: next.x + next.width / 2, y: next.y + next.height / 2 };
    const newAnchor = anchorForHandle(next, handle);
    const newRelative = rotateVector(
      newAnchor.x - newCenter.x,
      newAnchor.y - newCenter.y,
      rotation,
    );
    const newAnchorWorld = {
      x: newCenter.x + newRelative.x,
      y: newCenter.y + newRelative.y,
    };
    const shiftX = oldAnchorWorld.x - newAnchorWorld.x;
    const shiftY = oldAnchorWorld.y - newAnchorWorld.y;
    next = { ...next, x: next.x + shiftX, y: next.y + shiftY };
  }

  return {
    x: roundNumber(next.x, 2),
    y: roundNumber(next.y, 2),
    width: roundNumber(next.width, 2),
    height: roundNumber(next.height, 2),
  };
};

export const nudgeRect = (rect: Rect, dx: number, dy: number): Rect =>
  moveRect(rect, dx, dy);

/* -------------------------------------------------------------------------- */
/* Rotation                                                                   */
/* -------------------------------------------------------------------------- */

/** Angle in degrees of the vector centre → point (0° = right, 90° = down). */
export const pointerAngleDeg = (center: Point, point: Point): number =>
  radToDeg(Math.atan2(point.y - center.y, point.x - center.x));

export const snapAngleDeg = (angle: number, step = 15): number => {
  if (!Number.isFinite(step) || step <= 0) return roundNumber(angle, 2);
  return roundNumber(Math.round(angle / step) * step, 2);
};

/** Shortest signed difference between two angles in degrees. */
export const angleDeltaDeg = (from: number, to: number): number => {
  let delta = (to - from) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
};

export const normalizeAngle = (angle: number): number => {
  let value = angle % 360;
  if (value > 180) value -= 360;
  if (value <= -180) value += 360;
  return roundNumber(value, 2);
};

/* -------------------------------------------------------------------------- */
/* Transform strings                                                          */
/* -------------------------------------------------------------------------- */

export const transformToCss = (state: Partial<TransformState>): string => {
  const tx = roundNumber(finiteNumber(state.translateX, 0), 2);
  const ty = roundNumber(finiteNumber(state.translateY, 0), 2);
  const rotation = roundNumber(finiteNumber(state.rotation, 0), 2);
  const sx = roundNumber(finiteNumber(state.scaleX, 1), 3);
  const sy = roundNumber(finiteNumber(state.scaleY, 1), 3);
  const kx = roundNumber(finiteNumber(state.skewX, 0), 2);
  const ky = roundNumber(finiteNumber(state.skewY, 0), 2);
  const parts: string[] = [];
  if (tx !== 0 || ty !== 0) parts.push(`translate(${tx}px, ${ty}px)`);
  if (rotation !== 0) parts.push(`rotate(${rotation}deg)`);
  if (sx !== 1 || sy !== 1) parts.push(`scale(${sx}, ${sy})`);
  if (kx !== 0 || ky !== 0) parts.push(`skew(${kx}deg, ${ky}deg)`);
  return parts.join(" ");
};

const parseNumberList = (raw: string): number[] =>
  (raw.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [])
    .map((part) => Number(part))
    .filter((value) => Number.isFinite(value));

const parseAngle = (raw: string): number => {
  const token = raw.trim().toLowerCase();
  const value = Number.parseFloat(token);
  if (!Number.isFinite(value)) return 0;
  if (token.endsWith("rad")) return radToDeg(value);
  if (token.endsWith("turn")) return value * 360;
  if (token.endsWith("grad")) return value * 0.9;
  return value;
};

/**
 * Parse transform functions written by the editor (translate/rotate/scale/
 * skew). Recognised leading functions become the editable state; any trailing
 * functions (typically a captured `matrix(...)` from the shell stylesheet)
 * are returned untouched as `base`.
 */
export const splitTransformString = (
  value: string,
): { state: TransformState; base: string } => {
  const state = defaultTransform();
  let rest = (value ?? "").trim();
  if (rest === "") return { state, base: "" };
  const token =
    /^\s*(translate|translateX|translateY|rotate|scale|scaleX|scaleY|skew|skewX|skewY)\s*\(([^)]*)\)\s*/i;
  while (rest !== "") {
    const match = token.exec(rest);
    if (match === null) break;
    const fn = (match[1] ?? "").toLowerCase();
    const args = match[2] ?? "";
    const numbers = parseNumberList(args);
    if (fn === "translate") {
      state.translateX = roundNumber(numbers[0] ?? 0, 2);
      state.translateY = roundNumber(numbers[1] ?? 0, 2);
    } else if (fn === "translatex") {
      state.translateX = roundNumber(numbers[0] ?? 0, 2);
    } else if (fn === "translatey") {
      state.translateY = roundNumber(numbers[0] ?? 0, 2);
    } else if (fn === "rotate") {
      state.rotation = roundNumber(parseAngle(args), 2);
    } else if (fn === "scale") {
      const sx = numbers[0] ?? 1;
      state.scaleX = roundNumber(sx, 3);
      state.scaleY = roundNumber(numbers[1] ?? sx, 3);
    } else if (fn === "scalex") {
      state.scaleX = roundNumber(numbers[0] ?? 1, 3);
    } else if (fn === "scaley") {
      state.scaleY = roundNumber(numbers[0] ?? 1, 3);
    } else if (fn === "skew") {
      state.skewX = roundNumber(parseAngle(args.split(",")[0] ?? "0"), 2);
      state.skewY = roundNumber(parseAngle(args.split(",")[1] ?? "0"), 2);
    } else if (fn === "skewx") {
      state.skewX = roundNumber(parseAngle(args), 2);
    } else if (fn === "skewy") {
      state.skewY = roundNumber(parseAngle(args), 2);
    }
    rest = rest.slice(match[0].length).trim();
  }
  return { state, base: rest };
};

export const composeTransform = (state: Partial<TransformState>, base = ""): string => {
  const css = transformToCss(state);
  const suffix = (base ?? "").trim();
  if (css === "") return suffix;
  if (suffix === "") return css;
  return `${css} ${suffix}`;
};

/**
 * Convert a world-space pointer delta into the layer's local axis frame
 * (undo zoom, rotation, scale). Used by resize and vertex handles.
 */
export const worldDeltaToLocal = (
  dx: number,
  dy: number,
  options: {
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
    zoom?: number;
  } = {},
): Point => {
  const zoom = finiteNumber(options.zoom, 1) || 1;
  const rotation = finiteNumber(options.rotation, 0);
  const radians = degToRad(rotation);
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const worldX = dx / zoom;
  const worldY = dy / zoom;
  const rawScaleX = finiteNumber(options.scaleX, 1);
  const rawScaleY = finiteNumber(options.scaleY, 1);
  const scaleX = Math.abs(rawScaleX) < 0.001 ? 1 : rawScaleX;
  const scaleY = Math.abs(rawScaleY) < 0.001 ? 1 : rawScaleY;
  return {
    x: roundNumber((worldX * cos + worldY * sin) / scaleX, 3),
    y: roundNumber((-worldX * sin + worldY * cos) / scaleY, 3),
  };
};

/* -------------------------------------------------------------------------- */
/* Snapping                                                                   */
/* -------------------------------------------------------------------------- */

export type SnapOptions = {
  gridSize?: number;
  threshold?: number;
  targets?: readonly Rect[];
  viewport?: { width: number; height: number };
  minSize?: number;
};

export type SnapResult = {
  rect: Rect;
  guidesX: number[];
  guidesY: number[];
  snappedX: boolean;
  snappedY: boolean;
};

const axisValues = (rect: Rect, axis: "x" | "y"): [number, number, number] =>
  axis === "x"
    ? [rect.x, rect.x + rect.width / 2, rect.x + rect.width]
    : [rect.y, rect.y + rect.height / 2, rect.y + rect.height];

const collectTargetLines = (
  targets: readonly Rect[] | undefined,
  viewport: { width: number; height: number } | undefined,
  axis: "x" | "y",
): number[] => {
  const lines: number[] = [];
  for (const target of targets ?? []) {
    const [start, center, end] = axisValues(target, axis);
    lines.push(roundNumber(start, 2), roundNumber(center, 2), roundNumber(end, 2));
  }
  if (viewport !== undefined) {
    const span = axis === "x" ? viewport.width : viewport.height;
    lines.push(0, roundNumber(span / 2, 2), roundNumber(span, 2));
  }
  return lines;
};

type AxisSnap = { delta: number; guide: number | null };

const bestAxisSnap = (
  values: readonly number[],
  targetLines: readonly number[],
  gridSize: number,
  threshold: number,
): AxisSnap => {
  let best: AxisSnap = { delta: 0, guide: null };
  let bestAbs = Number.POSITIVE_INFINITY;
  for (const value of values) {
    for (const line of targetLines) {
      const delta = line - value;
      const abs = Math.abs(delta);
      if (abs <= threshold && abs < bestAbs) {
        bestAbs = abs;
        best = { delta, guide: line };
      }
    }
  }
  if (gridSize > 0) {
    for (const value of values) {
      const line = Math.round(value / gridSize) * gridSize;
      const delta = line - value;
      const abs = Math.abs(delta);
      // A target alignment with the same distance wins because it is a
      // stronger visual guide (edges/centres of other layers).
      if (abs <= threshold && abs < bestAbs) {
        bestAbs = abs;
        best = { delta, guide: null };
      }
    }
  }
  return best;
};

/** Snap a moved rectangle to other layer edges/centres, viewport or grid. */
export const snapRect = (rect: Rect, options: SnapOptions = {}): SnapResult => {
  const gridSize = Math.max(0, finiteNumber(options.gridSize, 0));
  const threshold = Math.max(0, finiteNumber(options.threshold, 6));
  const xValues = axisValues(rect, "x");
  const yValues = axisValues(rect, "y");
  const targetX = collectTargetLines(options.targets, options.viewport, "x");
  const targetY = collectTargetLines(options.targets, options.viewport, "y");
  const snapX = bestAxisSnap(xValues, targetX, gridSize, threshold);
  const snapY = bestAxisSnap(yValues, targetY, gridSize, threshold);
  const next: Rect = {
    x: roundNumber(rect.x + snapX.delta, 2),
    y: roundNumber(rect.y + snapY.delta, 2),
    width: roundNumber(rect.width, 2),
    height: roundNumber(rect.height, 2),
  };
  return {
    rect: next,
    guidesX: snapX.guide === null ? [] : [snapX.guide],
    guidesY: snapY.guide === null ? [] : [snapY.guide],
    snappedX: snapX.delta !== 0 || snapX.guide !== null,
    snappedY: snapY.delta !== 0 || snapY.guide !== null,
  };
};

const snapEdgeValue = (
  value: number,
  targetLines: readonly number[],
  gridSize: number,
  threshold: number,
): AxisSnap => {
  let best: AxisSnap = { delta: 0, guide: null };
  let bestAbs = Number.POSITIVE_INFINITY;
  for (const line of targetLines) {
    const delta = line - value;
    const abs = Math.abs(delta);
    if (abs <= threshold && abs < bestAbs) {
      bestAbs = abs;
      best = { delta, guide: line };
    }
  }
  if (gridSize > 0) {
    const line = Math.round(value / gridSize) * gridSize;
    const delta = line - value;
    const abs = Math.abs(delta);
    if (abs <= threshold && abs < bestAbs) {
      bestAbs = abs;
      best = { delta, guide: null };
    }
  }
  return best;
};

/**
 * Snap a resized rectangle: only edges moving under the active handle snap,
 * so the anchored edge stays put. Returns guides for the snapped edges.
 */
export const snapResizeRect = (
  rect: Rect,
  handle: ResizeHandle,
  options: SnapOptions = {},
): SnapResult => {
  const gridSize = Math.max(0, finiteNumber(options.gridSize, 0));
  const threshold = Math.max(0, finiteNumber(options.threshold, 6));
  const minSize = Math.max(1, finiteNumber(options.minSize, 8));
  const targetX = collectTargetLines(options.targets, options.viewport, "x");
  const targetY = collectTargetLines(options.targets, options.viewport, "y");
  const guidesX: number[] = [];
  const guidesY: number[] = [];
  let x = rect.x;
  let y = rect.y;
  let width = rect.width;
  let height = rect.height;
  let snappedX = false;
  let snappedY = false;

  if (handle.includes("e")) {
    const edge = rect.x + rect.width;
    const snap = snapEdgeValue(edge, targetX, gridSize, threshold);
    let delta = snap.delta;
    if (width + delta < minSize) delta = minSize - width;
    if (delta !== 0 || snap.guide !== null) {
      width += delta;
      snappedX = true;
      if (snap.guide !== null && delta === snap.delta) guidesX.push(snap.guide);
    }
  } else if (handle.includes("w")) {
    const snap = snapEdgeValue(rect.x, targetX, gridSize, threshold);
    let delta = snap.delta;
    if (width - delta < minSize) delta = width - minSize;
    if (delta !== 0 || snap.guide !== null) {
      x += delta;
      width -= delta;
      snappedX = true;
      if (snap.guide !== null && delta === snap.delta) guidesX.push(snap.guide);
    }
  }
  if (handle.includes("s")) {
    const edge = rect.y + rect.height;
    const snap = snapEdgeValue(edge, targetY, gridSize, threshold);
    let delta = snap.delta;
    if (height + delta < minSize) delta = minSize - height;
    if (delta !== 0 || snap.guide !== null) {
      height += delta;
      snappedY = true;
      if (snap.guide !== null && delta === snap.delta) guidesY.push(snap.guide);
    }
  } else if (handle.includes("n")) {
    const snap = snapEdgeValue(rect.y, targetY, gridSize, threshold);
    let delta = snap.delta;
    if (height - delta < minSize) delta = height - minSize;
    if (delta !== 0 || snap.guide !== null) {
      y += delta;
      height -= delta;
      snappedY = true;
      if (snap.guide !== null && delta === snap.delta) guidesY.push(snap.guide);
    }
  }

  return {
    rect: {
      x: roundNumber(x, 2),
      y: roundNumber(y, 2),
      width: roundNumber(width, 2),
      height: roundNumber(height, 2),
    },
    guidesX,
    guidesY,
    snappedX,
    snappedY,
  };
};

/** Snap a single coordinate (e.g. arrow-key nudge target) to the grid. */
export const snapToGrid = (value: number, gridSize: number): number => {
  if (!Number.isFinite(gridSize) || gridSize <= 0) return roundNumber(value, 2);
  return roundNumber(Math.round(value / gridSize) * gridSize, 2);
};
