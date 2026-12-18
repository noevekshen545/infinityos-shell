/**
 * DOM rendering for custom visual-editor layers. Persisted layers live in two
 * direct children of `.desktop`: one behind windows and one above panels, each
 * matching the shell stacking order. In normal mode layers are visible but
 * ignore pointer events; in edit mode they become interactive.
 */

import { pointsToAttr } from "./inspector-geometry";
import {
  layerTransform,
  readEditorDocument,
  type EditorDocument,
  type EditorLayer,
} from "./inspector-editor-model";

const SVG_NS = "http://www.w3.org/2000/svg";

export const LAYER_HOST_SELECTOR = ".inspector-layer-host";
export const EDITOR_OVERLAY_SELECTOR = ".inspector-editor-overlay";

export type EditorRenderOptions = {
  editorActive?: boolean;
  zoom?: number;
  panX?: number;
  panY?: number;
  gridVisible?: boolean;
};

export type EditorHosts = {
  desktop: HTMLElement;
  below: HTMLElement;
  above: HTMLElement;
  belowList: HTMLElement;
  aboveList: HTMLElement;
  grid: HTMLElement;
  overlay: HTMLElement;
};

const setStyle = (element: HTMLElement, property: string, value: string): void => {
  if (value === "") element.style.removeProperty(property);
  else element.style.setProperty(property, value);
};

const buildHost = (desktop: HTMLElement, band: "below" | "above"): HTMLElement => {
  const host = document.createElement("div");
  host.className = `inspector-layer-host is-${band}`;
  host.dataset.inspectorLayerHost = band;
  host.setAttribute("data-inspector-own", "true");
  const list = document.createElement("div");
  list.className = "inspector-layer-list";
  list.dataset.editorLayerList = band;
  host.append(list);
  if (band === "above") {
    const grid = document.createElement("div");
    grid.className = "inspector-editor-grid";
    grid.hidden = true;
    grid.setAttribute("aria-hidden", "true");
    host.prepend(grid);
    const overlay = document.createElement("div");
    overlay.className = "inspector-editor-overlay";
    overlay.setAttribute("aria-hidden", "true");
    host.append(overlay);
  }
  desktop.append(host);
  return host;
};

/** Locate (or lazily create) the two custom layer hosts under `.desktop`. */
export const ensureEditorHosts = (): EditorHosts | null => {
  if (typeof document === "undefined") return null;
  const desktop = document.querySelector<HTMLElement>(".desktop");
  if (desktop === null) return null;
  const findHost = (band: "below" | "above"): HTMLElement => {
    const existing = desktop.querySelector<HTMLElement>(
      `:scope > .inspector-layer-host[data-inspector-layer-host="${band}"]`,
    );
    return existing ?? buildHost(desktop, band);
  };
  const below = findHost("below");
  const above = findHost("above");
  const belowList = below.querySelector<HTMLElement>(".inspector-layer-list") ?? below;
  const aboveList = above.querySelector<HTMLElement>(".inspector-layer-list") ?? above;
  let grid = above.querySelector<HTMLElement>(".inspector-editor-grid");
  if (grid === null) {
    grid = document.createElement("div");
    grid.className = "inspector-editor-grid";
    grid.hidden = true;
    grid.setAttribute("aria-hidden", "true");
    above.prepend(grid);
  }
  let overlay = above.querySelector<HTMLElement>(".inspector-editor-overlay");
  if (overlay === null) {
    overlay = document.createElement("div");
    overlay.className = "inspector-editor-overlay";
    overlay.setAttribute("aria-hidden", "true");
    above.append(overlay);
  }
  return { desktop, below, above, belowList, aboveList, grid, overlay };
};

export const getEditorHosts = (): EditorHosts | null => {
  if (typeof document === "undefined") return null;
  const desktop = document.querySelector<HTMLElement>(".desktop");
  if (desktop === null) return null;
  const below = desktop.querySelector<HTMLElement>(
    ':scope > .inspector-layer-host[data-inspector-layer-host="below"]',
  );
  const above = desktop.querySelector<HTMLElement>(
    ':scope > .inspector-layer-host[data-inspector-layer-host="above"]',
  );
  if (below === null || above === null) return null;
  const belowList = below.querySelector<HTMLElement>(".inspector-layer-list");
  const aboveList = above.querySelector<HTMLElement>(".inspector-layer-list");
  const grid = above.querySelector<HTMLElement>(".inspector-editor-grid");
  const overlay = above.querySelector<HTMLElement>(".inspector-editor-overlay");
  if (
    belowList === null ||
    aboveList === null ||
    grid === null ||
    overlay === null
  ) {
    return null;
  }
  return { desktop, below, above, belowList, aboveList, grid, overlay };
};

export const getEditorOverlay = (): HTMLElement | null =>
  ensureEditorHosts()?.overlay ?? null;

const applyTextStyle = (element: HTMLElement, layer: EditorLayer): void => {
  element.style.boxSizing = "border-box";
  element.style.width = "100%";
  element.style.padding = `${layer.padding}px`;
  element.style.pointerEvents = "none";
  element.style.userSelect = "none";
  element.style.whiteSpace = "pre-wrap";
  element.style.wordBreak = "break-word";
  element.style.color = layer.color;
  element.style.fontFamily = layer.fontFamily;
  element.style.fontSize = `${layer.fontSize}px`;
  element.style.fontWeight = String(layer.fontWeight);
  element.style.fontStyle = layer.fontStyle;
  element.style.textAlign = layer.textAlign;
  element.style.lineHeight = String(layer.lineHeight);
  element.style.letterSpacing = `${layer.letterSpacing}px`;
};

const svgNode = (
  tag: string,
  attrs: Record<string, string | number>,
): SVGElement => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
};

const shapeStroke = (layer: EditorLayer): string =>
  layer.stroke === "" || layer.stroke === "none" ? "none" : layer.stroke;

const buildShapeSvg = (layer: EditorLayer): SVGSVGElement => {
  const width = Math.max(1, layer.width);
  const height = Math.max(1, layer.height);
  const svg = svgNode("svg", {
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: "none",
    width: "100%",
    height: "100%",
  }) as SVGSVGElement;
  svg.classList.add("inspector-layer-shape");
  svg.style.display = "block";
  svg.style.width = "100%";
  svg.style.height = "100%";
  svg.style.overflow = "visible";
  svg.style.pointerEvents = "none";
  const stroke = shapeStroke(layer);
  const strokeWidth = Math.max(0, layer.strokeWidth);

  if (layer.kind === "line" || layer.kind === "arrow") {
    const start = layer.points[0] ?? { x: 0, y: 0 };
    const end = layer.points[1] ?? { x: width, y: height };
    if (layer.kind === "arrow") {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = Math.hypot(dx, dy) || 1;
      const ux = dx / length;
      const uy = dy / length;
      const headLength = Math.min(Math.max(10, strokeWidth * 4 + 6), Math.max(10, length * 0.45));
      const headWidth = Math.max(8, headLength * 0.62);
      const baseX = end.x - ux * headLength;
      const baseY = end.y - uy * headLength;
      const left = { x: baseX - uy * (headWidth / 2), y: baseY + ux * (headWidth / 2) };
      const right = { x: baseX + uy * (headWidth / 2), y: baseY - ux * (headWidth / 2) };
      svg.append(
        svgNode("line", {
          x1: round(start.x),
          y1: round(start.y),
          x2: round(end.x - ux * headLength * 0.72),
          y2: round(end.y - uy * headLength * 0.72),
          stroke,
          "stroke-width": strokeWidth,
          "stroke-linecap": "round",
          fill: "none",
        }),
        svgNode("polygon", {
          points: pointsToAttr([end, left, right]),
          fill: stroke === "none" ? "none" : stroke,
          stroke: "none",
        }),
      );
    } else {
      svg.append(
        svgNode("line", {
          x1: round(start.x),
          y1: round(start.y),
          x2: round(end.x),
          y2: round(end.y),
          stroke,
          "stroke-width": strokeWidth,
          "stroke-linecap": "round",
          fill: "none",
        }),
      );
    }
    return svg;
  }

  if (layer.kind === "path") {
    const pathWidth = Math.max(1, layer.pathWidth);
    const pathHeight = Math.max(1, layer.pathHeight);
    const group = svgNode("g", {
      transform: `scale(${round(width / pathWidth, 4)}, ${round(height / pathHeight, 4)})`,
    });
    if (layer.pathData !== "") {
      group.append(
        svgNode("path", {
          d: layer.pathData,
          fill: layer.fill === "" || layer.fill === "none" ? "none" : layer.fill,
          stroke,
          "stroke-width": strokeWidth,
          "stroke-linejoin": "round",
          "stroke-linecap": "round",
        }),
      );
    }
    svg.append(group);
    return svg;
  }

  // Standalone point markers pinned to a surface or placed on the canvas.
  if (layer.kind === "points") {
    const dotFill =
      layer.fill === "" || layer.fill === "none" || layer.fill === "transparent"
        ? "rgba(122, 162, 255, 0.92)"
        : layer.fill;
    layer.points.forEach((point, index) => {
      const size = Math.max(2, layer.pointSizes[index] ?? 12);
      svg.append(
        svgNode("circle", {
          cx: round(point.x),
          cy: round(point.y),
          r: round(size / 2),
          fill: dotFill,
          stroke,
          "stroke-width": stroke === "none" ? 0 : strokeWidth,
          "data-point-index": index,
        }),
      );
    });
    return svg;
  }

  // polygon / star
  if (layer.points.length >= 2) {
    svg.append(
      svgNode("polygon", {
        points: pointsToAttr(layer.points),
        fill: layer.fill === "" || layer.fill === "none" ? "none" : layer.fill,
        stroke,
        "stroke-width": strokeWidth,
        "stroke-linejoin": "round",
      }),
    );
  }
  return svg;
};

const round = (value: number, precision = 2): number => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const buildLayerContent = (wrapper: HTMLElement, layer: EditorLayer): void => {
  const textKinds = layer.kind === "panel" || layer.kind === "rect" || layer.kind === "ellipse" || layer.kind === "text";
  if (textKinds) {
    if (layer.kind === "text" || layer.text !== "") {
      const text = document.createElement("div");
      text.className = "inspector-layer-text";
      text.textContent = layer.text;
      applyTextStyle(text, layer);
      wrapper.append(text);
    }
    return;
  }
  if (layer.kind === "image") {
    if (layer.src !== "") {
      const image = document.createElement("img");
      image.className = "inspector-layer-image";
      image.src = layer.src;
      image.alt = layer.name;
      image.draggable = false;
      image.decoding = "async";
      image.style.width = "100%";
      image.style.height = "100%";
      image.style.display = "block";
      image.style.objectFit = layer.objectFit;
      image.style.pointerEvents = "none";
      image.style.userSelect = "none";
      wrapper.append(image);
    }
    return;
  }
  if (layer.kind === "svg") {
    if (layer.svg !== "") {
      const holder = document.createElement("div");
      holder.className = "inspector-layer-svg";
      holder.style.width = "100%";
      holder.style.height = "100%";
      holder.style.pointerEvents = "none";
      // layer.svg has already been whitelisted and re-serialized by sanitizeSvg.
      holder.innerHTML = layer.svg;
      wrapper.append(holder);
    }
    return;
  }
  wrapper.append(buildShapeSvg(layer));
};

const applyLayerElementStyles = (wrapper: HTMLElement, layer: EditorLayer): void => {
  wrapper.className = `inspector-layer is-kind-${layer.kind}`;
  wrapper.dataset.editorLayerId = layer.id;
  wrapper.dataset.layerKind = layer.kind;
  wrapper.setAttribute("data-editor-layer-element", "true");
  const style = wrapper.style;
  style.position = "absolute";
  style.left = `${layer.x}px`;
  style.top = `${layer.y}px`;
  style.width = `${layer.width}px`;
  style.height = `${layer.height}px`;
  style.transform = layerTransform(layer);
  style.transformOrigin = layer.origin;
  style.opacity = String(layer.opacity);
  style.zIndex = String(layer.zIndex);
  style.boxSizing = "border-box";
  style.display = layer.hidden ? "none" : "flex";
  style.flexDirection = "column";
  if (layer.kind === "panel" || layer.kind === "rect" || layer.kind === "ellipse") {
    style.alignItems = "center";
    style.justifyContent = "center";
  } else if (layer.kind === "text") {
    style.alignItems = "flex-start";
    style.justifyContent = "flex-start";
  } else {
    style.alignItems = "stretch";
    style.justifyContent = "flex-start";
  }

  const boxKind =
    layer.kind === "panel" ||
    layer.kind === "rect" ||
    layer.kind === "ellipse" ||
    layer.kind === "text" ||
    layer.kind === "image" ||
    layer.kind === "svg";
  if (boxKind) {
    setStyle(wrapper, "background", layer.fill === "none" ? "" : layer.fill);
    if (layer.strokeWidth > 0 && layer.stroke !== "" && layer.stroke !== "none") {
      style.border = `${layer.strokeWidth}px solid ${layer.stroke}`;
    } else {
      style.border = "none";
    }
    style.borderRadius = layer.kind === "ellipse" ? "50%" : layer.radius > 0 ? `${layer.radius}px` : "0";
    style.overflow = "hidden";
  } else {
    setStyle(wrapper, "background", "");
    style.border = "none";
    style.borderRadius = "0";
    style.overflow = "visible";
  }
  setStyle(wrapper, "box-shadow", boxKind ? layer.shadow : "");
  if (boxKind && layer.blur > 0) {
    style.setProperty("backdrop-filter", `blur(${layer.blur}px)`);
    style.setProperty("-webkit-backdrop-filter", `blur(${layer.blur}px)`);
  } else {
    style.removeProperty("backdrop-filter");
    style.removeProperty("-webkit-backdrop-filter");
  }
  setStyle(wrapper, "filter", layer.filter);
  setStyle(wrapper, "mix-blend-mode", layer.blend !== "" && layer.blend !== "normal" ? layer.blend : "");
};

export const createEditorLayerElement = (layer: EditorLayer): HTMLElement => {
  const wrapper = document.createElement("div");
  applyLayerElementStyles(wrapper, layer);
  buildLayerContent(wrapper, layer);
  return wrapper;
};

const findLayerElement = (id: string): HTMLElement | null => {
  if (typeof document === "undefined") return null;
  const elements = document.querySelectorAll<HTMLElement>(".inspector-layer");
  for (const element of elements) {
    if (element.dataset.editorLayerId === id) return element;
  }
  return null;
};

/**
 * Update one rendered layer in place. Geometry-only drags pass
 * `{ rebuild: false }` to avoid recreating inner SVG nodes or reloading images.
 */
export const updateEditorLayerElement = (
  layer: EditorLayer,
  options: { rebuild?: boolean } = {},
): boolean => {
  const element = findLayerElement(layer.id);
  if (element === null) return false;
  // Re-running the style pass is cheap for a single element and keeps wrapper
  // fills/borders in sync; only inner content needs an explicit rebuild.
  const rebuild = options.rebuild !== false;
  const previousClass = element.className;
  applyLayerElementStyles(element, layer);
  if (rebuild) {
    element.replaceChildren();
    buildLayerContent(element, layer);
  } else if (previousClass !== element.className) {
    element.replaceChildren();
    buildLayerContent(element, layer);
  }
  return true;
};

/**
 * Remember the active editor stage options so a stylesheet refresh (for
 * example after saving an element rule) does not drop out of canvas mode.
 */
let lastEditorOptions: EditorRenderOptions | null = null;

/** Apply persisted layers and editor stage transforms to the DOM. */
export const renderEditorLayers = (
  doc: EditorDocument,
  options: EditorRenderOptions = {},
): boolean => {
  const hosts = ensureEditorHosts();
  if (hosts === null) return false;
  const editorActive = options.editorActive === true;
  lastEditorOptions = editorActive ? { ...options } : null;
  const zoom = editorActive ? Math.max(0.05, options.zoom ?? 1) : 1;
  const panX = editorActive ? options.panX ?? 0 : 0;
  const panY = editorActive ? options.panY ?? 0 : 0;
  const transform =
    zoom !== 1 || panX !== 0 || panY !== 0
      ? `translate(${round(panX, 2)}px, ${round(panY, 2)}px) scale(${round(zoom, 4)})`
      : "";
  hosts.below.style.transform = transform;
  hosts.above.style.transform = transform;

  const gridVisible =
    editorActive && (options.gridVisible === undefined ? doc.grid.visible : options.gridVisible);
  hosts.grid.hidden = !gridVisible;
  hosts.grid.style.backgroundSize = `${doc.grid.size}px ${doc.grid.size}px`;
  hosts.desktop.classList.toggle("editor-design-active", editorActive);

  const sorted = [...doc.layers].sort((a, b) => a.zIndex - b.zIndex);
  const belowLayers = sorted.filter((layer) => layer.band === "below" && !layer.hidden);
  const aboveLayers = sorted.filter((layer) => layer.band !== "below" && !layer.hidden);
  hosts.belowList.replaceChildren(...belowLayers.map(createEditorLayerElement));
  hosts.aboveList.replaceChildren(...aboveLayers.map(createEditorLayerElement));
  return true;
};

/**
 * Re-render persisted layers for the active design scope. Called from
 * applyInspectorStyles so custom layers survive reloads even when the
 * inspector panel is closed.
 */
export const renderPersistedEditorLayers = (): void => {
  if (typeof document === "undefined") return;
  try {
    renderEditorLayers(readEditorDocument(), lastEditorOptions ?? { editorActive: false });
  } catch (error) {
    console.warn("infinity-domicile: could not render custom inspector layers", error);
  }
};
