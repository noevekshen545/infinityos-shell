/**
 * Safe parsing helpers for user-provided visual editor content: SVG markup,
 * image data URLs, SVG path data and CSS values. Nothing here executes code:
 * pasted SVG is parsed, whitelisted, stripped of scripts/handlers/foreign
 * content and serialized again from scratch.
 */

import { finiteNumber, roundNumber, type Point } from "./inspector-geometry";

export const MAX_IMAGE_DATA_URL = 1_500_000;
export const MAX_RASTER_BYTES = 1_050_000;
export const MAX_SVG_LENGTH = 400_000;
export const MAX_SVG_ATTR_LENGTH = 12_000;
export const MAX_LAYER_POINTS = 512;

const SVG_NS = "http://www.w3.org/2000/svg";

const ALLOWED_SVG_TAGS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "title",
  "desc",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "mask",
  "use",
  "symbol",
]);

const DROP_SVG_TAGS = new Set([
  "script",
  "style",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "image",
  "audio",
  "video",
  "canvas",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
  "handler",
  "listener",
]);

const CANONICAL_SVG_TAGS: Record<string, string> = {
  svg: "svg",
  g: "g",
  path: "path",
  circle: "circle",
  ellipse: "ellipse",
  rect: "rect",
  line: "line",
  polyline: "polyline",
  polygon: "polygon",
  text: "text",
  tspan: "tspan",
  title: "title",
  desc: "desc",
  defs: "defs",
  lineargradient: "linearGradient",
  radialgradient: "radialGradient",
  stop: "stop",
  clippath: "clipPath",
  mask: "mask",
  use: "use",
  symbol: "symbol",
};

const CANONICAL_SVG_ATTRS: Record<string, string> = {
  viewbox: "viewBox",
  preserveaspectratio: "preserveAspectRatio",
  gradientunits: "gradientUnits",
  gradienttransform: "gradientTransform",
  spreadmethod: "spreadMethod",
  clippathunits: "clipPathUnits",
  maskunits: "maskUnits",
  maskcontentunits: "maskContentUnits",
  patternunits: "patternUnits",
  patterntransform: "patternTransform",
  patterncontentunits: "patternContentUnits",
  vectoreffect: "vectorEffect",
  paintoorder: "paintOrder",
  "paint-order": "paint-order",
  dominantbaseline: "dominantBaseline",
  "dominant-baseline": "dominant-baseline",
  textanchor: "textAnchor",
  "text-anchor": "text-anchor",
  fontsize: "fontSize",
  "font-size": "font-size",
  fontfamily: "fontFamily",
  "font-family": "font-family",
  fontweight: "fontWeight",
  "font-weight": "font-weight",
  fontstyle: "fontStyle",
  "font-style": "font-style",
  letterspacing: "letterSpacing",
  "letter-spacing": "letter-spacing",
  strokewidth: "strokeWidth",
  "stroke-width": "stroke-width",
  strokelinecap: "strokeLinecap",
  "stroke-linecap": "stroke-linecap",
  strokelinejoin: "strokeLinejoin",
  "stroke-linejoin": "stroke-linejoin",
  strokemiterlimit: "strokeMiterlimit",
  "stroke-miterlimit": "stroke-miterlimit",
  strokedasharray: "strokeDasharray",
  "stroke-dasharray": "stroke-dasharray",
  strokedashoffset: "strokeDashoffset",
  "stroke-dashoffset": "stroke-dashoffset",
  strokeopacity: "strokeOpacity",
  "stroke-opacity": "stroke-opacity",
  fillrule: "fillRule",
  "fill-rule": "fill-rule",
  fillopacity: "fillOpacity",
  "fill-opacity": "fill-opacity",
  stopcolor: "stopColor",
  "stop-color": "stop-color",
  stopopacity: "stopOpacity",
  "stop-opacity": "stop-opacity",
};

const ALLOWED_SVG_ATTRS = new Set([
  "viewbox",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "fx",
  "fy",
  "fr",
  "d",
  "points",
  "fill",
  "fill-rule",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-opacity",
  "opacity",
  "transform",
  "font-size",
  "font-family",
  "font-weight",
  "font-style",
  "text-anchor",
  "dominant-baseline",
  "letter-spacing",
  "dx",
  "dy",
  "rotate",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientunits",
  "gradienttransform",
  "spreadmethod",
  "clippathunits",
  "maskunits",
  "maskcontentunits",
  "id",
  "preserveaspectratio",
  "vector-effect",
  "paint-order",
  "href",
  "xlink:href",
]);

const URL_ATTRIBUTES = new Set([
  "fill",
  "stroke",
  "filter",
  "clip-path",
  "mask",
  "marker-start",
  "marker-mid",
  "marker-end",
  "style",
]);

const XML_ESCAPE: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

const escapeXml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => XML_ESCAPE[character] ?? character);

/** Remove control characters and trim user-facing text to a length cap. */
export const sanitizeText = (raw: unknown, maxLength = 4000): string => {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .slice(0, maxLength);
};

/**
 * CSS value sanitizer for inline styles written by the layer model. Rejects
 * declaration separators, HTML delimiters, script URLs and CSS expressions.
 */
export const sanitizeCssValue = (raw: unknown, maxLength = 320): string => {
  if (typeof raw !== "string") return "";
  const value = raw.trim();
  if (value === "" || value.length > maxLength) return "";
  if (/[;{}<>`\n\r]/.test(value)) return "";
  if (/\/\*|\*\/|expression\s*\(|javascript:|vbscript:|@import|behavior\s*:/i.test(value)) {
    return "";
  }
  if (/url\s*\(/i.test(value)) return "";
  return value;
};

export const sanitizeColor = (raw: unknown, fallback: string): string => {
  const value = sanitizeCssValue(raw, 160);
  return value === "" ? fallback : value;
};

/** Validate SVG path data (path commands and numbers only). */
export const sanitizePathData = (raw: unknown): string => {
  if (typeof raw !== "string") return "";
  const value = raw.replace(/\s+/g, " ").trim();
  if (value === "" || value.length > 20_000) return "";
  if (!/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/.test(value)) return "";
  if (!/^[Mm]/.test(value)) return "";
  return value;
};

const attrValueSafe = (name: string, value: string): boolean => {
  if (value.length > MAX_SVG_ATTR_LENGTH) return false;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return false;
  if (/<\s*script|javascript:|vbscript:|data\s*:|expression\s*\(|@import|behavior\s*:/i.test(value)) {
    return false;
  }
  if (name === "transform") {
    return /^[a-zA-Z0-9(),.\s+\-]*$/.test(value);
  }
  if (name === "href" || name === "xlink:href") {
    return /^#[A-Za-z_][\w:-]{0,80}$/.test(value.trim());
  }
  if (name === "id") {
    return /^[A-Za-z_][\w:-]{0,80}$/.test(value.trim());
  }
  if (name === "d") {
    return /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/.test(value);
  }
  if (name === "points") {
    return /^[0-9eE.,+\-\s]*$/.test(value);
  }
  if (name === "viewbox") {
    return /^[0-9eE.,+\-\s]*$/.test(value);
  }
  if (/url\s*\(/i.test(value)) {
    if (!URL_ATTRIBUTES.has(name)) return false;
    const leftovers = value.replace(
      /url\(\s*['"]?#[A-Za-z_][\w:-]{0,80}['"]?\s*\)/g,
      "",
    );
    if (/url\s*\(/i.test(leftovers)) return false;
  }
  return true;
};

const cleanSvgChildren = (source: Element, depth: number): string => {
  let children = "";
  for (const child of Array.from(source.childNodes)) {
    if (child.nodeType === 1) {
      const cleaned = cleanSvgElement(child as Element, depth + 1);
      if (cleaned !== null) children += cleaned;
    } else if (child.nodeType === 3) {
      const text = sanitizeText(child.textContent ?? "", 4000);
      if (text.trim() !== "") children += escapeXml(text);
    }
  }
  return children;
};

const cleanSvgElement = (source: Element, depth: number): string | null => {
  if (depth > 24) return null;
  const tag = (source.localName || source.tagName || "").toLowerCase();
  if (tag === "") return null;
  if (!ALLOWED_SVG_TAGS.has(tag)) {
    // Dangerous elements are dropped with their subtree; harmless unknown
    // wrappers (for example <a>) are unwrapped so their shapes survive.
    if (DROP_SVG_TAGS.has(tag)) return null;
    return cleanSvgChildren(source, depth);
  }
  const canonicalTag = CANONICAL_SVG_TAGS[tag] ?? tag;
  const attrs: string[] = [];
  const seen = new Set<string>();
  for (const attribute of Array.from(source.attributes)) {
    const rawName = attribute.name.toLowerCase();
    if (rawName === "xmlns" || rawName === "xmlns:xlink") continue;
    const key = rawName === "xlink:href" ? "href" : rawName;
    if (!ALLOWED_SVG_ATTRS.has(rawName)) continue;
    if (seen.has(key)) continue;
    const value = attribute.value;
    if (!attrValueSafe(rawName, value)) continue;
    if (rawName === "href" || rawName === "xlink:href") {
      seen.add(key);
      attrs.push(`href="${escapeXml(value.trim())}"`);
      continue;
    }
    seen.add(key);
    const outputName = CANONICAL_SVG_ATTRS[rawName] ?? rawName;
    attrs.push(`${outputName}="${escapeXml(value)}"`);
  }
  if (tag === "svg") {
    if (!seen.has("viewbox")) {
      const width = Number.parseFloat(source.getAttribute("width") ?? "");
      const height = Number.parseFloat(source.getAttribute("height") ?? "");
      if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
        attrs.push(`viewBox="0 0 ${roundNumber(width, 3)} ${roundNumber(height, 3)}"`);
      }
    }
    attrs.unshift(`xmlns="${SVG_NS}"`);
    if (!seen.has("preserveaspectratio")) attrs.push('preserveAspectRatio="xMidYMid meet"');
  }
  const children = cleanSvgChildren(source, depth);
  if (tag === "use" && !seen.has("href")) return null;
  return `<${canonicalTag}${attrs.length > 0 ? ` ${attrs.join(" ")}` : ""}>${children}</${canonicalTag}>`;
};

const extractSvgMarkup = (raw: string): string | null => {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const start = lower.indexOf("<svg");
  if (start === -1) return null;
  const close = lower.lastIndexOf("</svg>");
  if (close !== -1) return trimmed.slice(start, close + 6);
  // Self-closing root such as `<svg ... />` or a truncated `<svg ...>`.
  const tagEnd = trimmed.indexOf(">", start);
  if (tagEnd === -1) return null;
  const candidate = trimmed.slice(start, tagEnd + 1);
  return candidate.endsWith("/>") ? candidate : `${candidate}</svg>`;
};

/**
 * Parse and sanitize an SVG document/fragment. Returns a clean standalone
 * `<svg xmlns="…">…</svg>` string, or null when the input is not SVG.
 */
export const sanitizeSvg = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  if (raw.length === 0 || raw.length > MAX_SVG_LENGTH) return null;
  const markup = extractSvgMarkup(raw);
  if (markup === null) return null;
  if (typeof DOMParser === "undefined") return null;
  let parsed: Document;
  try {
    parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
  } catch {
    return null;
  }
  if (parsed.getElementsByTagName("parsererror").length > 0) return null;
  const root = parsed.documentElement;
  if (root === null) return null;
  if ((root.localName || root.tagName || "").toLowerCase() !== "svg") return null;
  const cleaned = cleanSvgElement(root, 0);
  if (cleaned === null || cleaned.length > MAX_SVG_LENGTH) return null;
  if (!cleaned.startsWith("<svg")) return null;
  return cleaned;
};

export const svgToDataUrl = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const decodeBase64Text = (payload: string): string | null => {
  const compact = payload.replace(/\s+/g, "");
  if (compact === "" || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
  if (compact.length % 4 === 1) return null;
  try {
    const binary = atob(compact);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    }
    let encoded = "";
    for (const byte of bytes) encoded += `%${byte.toString(16).padStart(2, "0")}`;
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
};

const RASTER_MAGIC: Record<string, readonly string[]> = {
  png: ["iVBORw0KGgo"],
  jpeg: ["/9j/"],
  jpg: ["/9j/"],
  webp: ["UklGR"],
  gif: ["R0lGOD"],
};

/**
 * Validate an image data URL. SVG payloads are sanitized and re-encoded;
 * raster URLs must be base64 PNG/JPEG/WebP/GIF with the right magic prefix.
 */
export const sanitizeDataUrl = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (value.length === 0 || value.length > MAX_IMAGE_DATA_URL * 2) return null;
  if (/^data:image\/svg\+xml/i.test(value)) {
    const match = /^data:image\/svg\+xml(?:;charset=[a-z0-9_-]+)?(;base64)?,(.*)$/is.exec(value);
    if (match === null) return null;
    const isBase64 = match[1] !== undefined;
    const payload = match[2] ?? "";
    let svgText: string;
    if (isBase64) {
      const decoded = decodeBase64Text(payload);
      if (decoded === null) return null;
      svgText = decoded;
    } else {
      try {
        svgText = decodeURIComponent(payload);
      } catch {
        return null;
      }
    }
    const clean = sanitizeSvg(svgText);
    if (clean === null) return null;
    const url = svgToDataUrl(clean);
    return url.length <= MAX_IMAGE_DATA_URL ? url : null;
  }
  const raster = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.*)$/is.exec(value);
  if (raster === null) return null;
  const rawMime = (raster[1] ?? "").toLowerCase();
  const mime = rawMime === "jpg" ? "jpeg" : rawMime;
  const payload = (raster[2] ?? "").replace(/\s+/g, "");
  if (payload === "" || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
  const magic = RASTER_MAGIC[rawMime] ?? [];
  if (!magic.some((prefix) => payload.startsWith(prefix))) return null;
  try {
    atob(payload);
  } catch {
    return null;
  }
  value = `data:image/${mime};base64,${payload}`;
  return value.length <= MAX_IMAGE_DATA_URL ? value : null;
};

export type ImageImportResult =
  | { ok: true; dataUrl: string }
  | { ok: false; error: "type" | "too-large" | "invalid" };

const readFileAsDataUrl = (file: File): Promise<string | null> =>
  new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    } catch {
      resolve(null);
    }
  });

const readFileAsText = async (file: File): Promise<string | null> => {
  try {
    if (typeof file.text === "function") return await file.text();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsText(file);
    });
  } catch {
    return null;
  }
};

const RASTER_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const SVG_TYPES = new Set(["image/svg+xml", "image/svg"]);

export const importImageFile = async (
  file: File,
  expected: "auto" | "raster" | "svg" = "auto",
): Promise<ImageImportResult> => {
  const type = (file.type || "").toLowerCase();
  const nameLooksSvg = /\.svg$/i.test(file.name || "");
  const isSvg = type === "" ? (expected === "svg" || nameLooksSvg) : SVG_TYPES.has(type) || (expected === "svg" && type === "text/plain");
  if (isSvg) {
    if (file.size > MAX_SVG_LENGTH * 2) return { ok: false, error: "too-large" };
    const text = await readFileAsText(file);
    if (text === null) return { ok: false, error: "invalid" };
    const clean = sanitizeSvg(text);
    if (clean === null) return { ok: false, error: "invalid" };
    const url = svgToDataUrl(clean);
    if (url.length > MAX_IMAGE_DATA_URL) return { ok: false, error: "too-large" };
    return { ok: true, dataUrl: url };
  }
  const looksRaster = RASTER_TYPES.has(type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name || "");
  if (!looksRaster) return { ok: false, error: "type" };
  if (file.size > MAX_RASTER_BYTES) return { ok: false, error: "too-large" };
  const dataUrl = await readFileAsDataUrl(file);
  if (dataUrl === null) return { ok: false, error: "invalid" };
  const clean = sanitizeDataUrl(dataUrl);
  if (clean === null) return { ok: false, error: "invalid" };
  return { ok: true, dataUrl: clean };
};

/** Sanitize an editable vertex list. */
export const sanitizePoints = (raw: unknown, width: number, height: number): Point[] => {
  if (!Array.isArray(raw)) return [];
  const maxX = Math.max(1, finiteNumber(width, 100));
  const maxY = Math.max(1, finiteNumber(height, 100));
  const result: Point[] = [];
  for (const item of raw.slice(0, MAX_LAYER_POINTS)) {
    if (item === null || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const x = finiteNumber(record.x, Number.NaN);
    const y = finiteNumber(record.y, Number.NaN);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    result.push({
      x: roundNumber(Math.min(Math.max(x, 0), maxX), 2),
      y: roundNumber(Math.min(Math.max(y, 0), maxY), 2),
    });
  }
  return result;
};
