/**
 * Domicile edit mode / inspector.
 *
 * A self-contained overlay over the live desktop: hover highlights, click
 * selects without running the app's action, and the glass panel edits style,
 * text, classes, attributes and the element's outerHTML. The panel floats,
 * drags and resizes inside the host overlay, and can collapse to its brand
 * header. Style rules are stored in localStorage under
 * `infinityos.domicile.inspector.v1` and applied on the next boot by
 * `applyInspectorStyles()`, which injects `#infinity-inspector-style`.
 *
 * The module deliberately owns no shell state. A host wires it with:
 *
 *   const inspector = new ShellInspector({ host, notify: showNotice });
 *   inspector.start();
 */

import { copyText } from "./clipboard";
import { h, icon, replace } from "./dom";
import { FloatingPanel } from "./floating-panel";
import { collectPartRules, DESIGN_PARTS_KEY, saveDesignPart } from "./design-parts";
import { ShellConstructor } from "./shell-constructor";
import type { ConstructorLiveBridge } from "./constructor-live";
import {
  angleDeltaDeg,
  composeTransform,
  defaultTransform,
  pointerAngleDeg,
  resizeRect,
  snapAngleDeg,
  splitTransformString,
  type ResizeHandle,
  type TransformState,
} from "./inspector-geometry";
import { EDITOR_STORAGE_KEY, setEditorScope } from "./inspector-editor-model";
import { renderPersistedEditorLayers } from "./inspector-editor-runtime";
import { VisualEditorController, type VisualEditorBridge } from "./inspector-visual-editor";
import {
  listenersForElement,
  listenerTargetLabel,
  type ListenerRecord,
} from "./listener-registry";
import "./inspector.css";

export const INSPECTOR_STORAGE_KEY = "infinityos.domicile.inspector.v1";
export const INSPECTOR_STYLE_ID = "infinity-inspector-style";

const INSPECTOR_GEOMETRY_KEY = "infinityos.domicile.inspector.geometry";
const INSPECTOR_COLLAPSED_KEY = "infinityos.domicile.inspector.collapsed";
const HTML_LIMIT = 40_000;

let activeInspectorScope = "default";

/** Inspector edits are scoped to one shell design. */
export const setInspectorScope = (scope: string): void => {
  activeInspectorScope = /^[a-z0-9-]{1,40}$/.test(scope) ? scope : "default";
  setEditorScope(activeInspectorScope);
};

const inspectorStorageKey = (): string =>
  activeInspectorScope === "default"
    ? INSPECTOR_STORAGE_KEY
    : `${INSPECTOR_STORAGE_KEY}:${activeInspectorScope}`;

export type InspectorRule = {
  style?: Record<string, string>;
  classes?: { add?: string[]; remove?: string[] };
  attrs?: Record<string, string | null>;
  text?: string;
  hidden?: boolean;
};

export type InspectorState = {
  version: 1;
  rules: Record<string, InspectorRule>;
};

type InspectorTab = "design" | "style" | "element" | "events" | "text" | "tree";

type VisualDrag = {
  mode: "move" | "resize" | "rotate";
  handle: string;
  startX: number;
  startY: number;
  rect: { x: number; y: number; width: number; height: number };
  transform: TransformState;
  base: string;
  center?: { x: number; y: number };
  startAngle?: number;
};

type Snapshot = {
  selector: string;
  style: string;
  className: string;
  attrs: [string, string][];
  text: string;
  html: string;
  outerHtml: string;
  value: string;
  replaced?: boolean;
  replacementSelector?: string;
};

type Draft = {
  style: Record<string, string>;
  addClasses: Set<string>;
  removeClasses: Set<string>;
  attrs: Map<string, string | null>;
  text: string | undefined;
  hidden: boolean;
};

type Baseline = {
  style: string;
  className: string;
  attrs: [string, string][];
  text: string;
  html: string;
  value: string;
};

type Options = {
  host: HTMLElement;
  notify?: (message: string) => void;
  language?: () => "ru" | "en";
  constructorLayout?: ConstructorLiveBridge;
};

const SAFE_ATTR = /^(data-[a-z0-9_.:-]+|aria-[a-z0-9_.:-]+|title|alt|placeholder|value)$/i;
const CSS_PROPERTY = /^(--[\w-]+|-{0,2}[a-zA-Z][\w-]*)$/;
const CLASS_NAME = /^[A-Za-z_][\w-]*$/;
const IGNORED = "script,style,head,meta,link,title,noscript,template";
const PANEL_SELECTOR = ".shell-inspector";

const emptyState = (): InspectorState => ({ version: 1, rules: {} });

const readCollapsedState = (): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(INSPECTOR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
};

const writeCollapsedState = (collapsed: boolean): void => {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(INSPECTOR_COLLAPSED_KEY, collapsed ? "true" : "false");
  } catch {
    // A full or unavailable localStorage only loses the remembered state.
  }
};

const cssEscape = (value: string): string => {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, (character) => `\\${character}`);
};

const safeSelector = (selector: string): boolean =>
  selector.length > 0 &&
  selector.length < 600 &&
  !/[{}<\n\r]/.test(selector) &&
  selector !== "__proto__" &&
  selector !== "constructor" &&
  selector !== "prototype";

const sanitiseStyle = (raw: unknown): Record<string, string> => {
  if (raw === null || typeof raw !== "object") return {};
  const result: Record<string, string> = {};
  for (const [property, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!CSS_PROPERTY.test(property)) continue;
    if (typeof value !== "string" || value.length > 2000) continue;
    if (/[;}\n\r]/.test(value)) continue;
    result[property] = value;
  }
  return result;
};

const sanitiseClasses = (raw: unknown): { add?: string[]; remove?: string[] } | undefined => {
  if (raw === null || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const list = (value: unknown): string[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const result = value.filter(
      (item): item is string => typeof item === "string" && CLASS_NAME.test(item),
    );
    return result.length === 0 ? undefined : [...new Set(result)].slice(0, 80);
  };
  const add = list(source.add);
  const remove = list(source.remove);
  if (add === undefined && remove === undefined) return undefined;
  return { ...(add === undefined ? {} : { add }), ...(remove === undefined ? {} : { remove }) };
};

const sanitiseAttrs = (raw: unknown): Record<string, string | null> | undefined => {
  if (raw === null || typeof raw !== "object") return undefined;
  const result: Record<string, string | null> = {};
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!SAFE_ATTR.test(name)) continue;
    if (value === null) {
      result[name] = null;
    } else if (typeof value === "string" && value.length <= 4000) {
      result[name] = value;
    }
  }
  return Object.keys(result).length === 0 ? undefined : result;
};

const sanitiseRule = (raw: unknown): InspectorRule | null => {
  if (raw === null || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const rule: InspectorRule = {};
  const style = sanitiseStyle(source.style);
  if (Object.keys(style).length > 0) rule.style = style;
  const classes = sanitiseClasses(source.classes);
  if (classes !== undefined) rule.classes = classes;
  const attrs = sanitiseAttrs(source.attrs);
  if (attrs !== undefined) rule.attrs = attrs;
  if (typeof source.text === "string" && source.text.length <= 100_000) rule.text = source.text;
  if (source.hidden === true) rule.hidden = true;
  return Object.keys(rule).length === 0 ? null : rule;
};

/** Read and validate the persisted inspector state. Never throws. */
export const readInspectorState = (): InspectorState => {
  try {
    if (typeof localStorage === "undefined") return emptyState();
    const raw = localStorage.getItem(inspectorStorageKey());
    if (raw === null) return emptyState();
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== "object") return emptyState();
    const source = parsed as Record<string, unknown>;
    const rules = source.rules;
    if (rules === null || typeof rules !== "object") return emptyState();
    const result: Record<string, InspectorRule> = {};
    for (const [selector, value] of Object.entries(rules as Record<string, unknown>)) {
      if (!safeSelector(selector)) continue;
      const rule = sanitiseRule(value);
      if (rule !== null) result[selector] = rule;
    }
    return { version: 1, rules: result };
  } catch {
    return emptyState();
  }
};

/** Persist inspector state. Returns false when storage is unavailable. */
export const writeInspectorState = (state: InspectorState): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(inspectorStorageKey(), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
};

export const INSPECTOR_PRESETS_KEY = "infinityos.domicile.inspector.presets.v1";

const inspectorPresetsKey = (): string =>
  activeInspectorScope === "default"
    ? INSPECTOR_PRESETS_KEY
    : `${INSPECTOR_PRESETS_KEY}:${activeInspectorScope}`;

/** A named style captured from one element and re-applied to another. */
export type InspectorPreset = {
  id: string;
  name: string;
  createdAt: number;
  rule: InspectorRule;
};

const presetRule = (rule: InspectorRule): InspectorRule | null => {
  const copy: InspectorRule = {};
  if (rule.style !== undefined && Object.keys(rule.style).length > 0) copy.style = { ...rule.style };
  if (rule.classes !== undefined) copy.classes = { ...rule.classes };
  if (rule.attrs !== undefined) copy.attrs = { ...rule.attrs };
  if (rule.text !== undefined) copy.text = rule.text;
  if (rule.hidden === true) copy.hidden = true;
  return sanitiseRule(copy);
};

/** Read saved user presets for the active design. Never throws. */
export const readInspectorPresets = (): InspectorPreset[] => {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(inspectorPresetsKey());
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const result: InspectorPreset[] = [];
    for (const item of parsed) {
      if (item === null || typeof item !== "object") continue;
      const value = item as Record<string, unknown>;
      if (typeof value.id !== "string" || typeof value.name !== "string") continue;
      const rule = sanitiseRule(value.rule);
      if (rule === null) continue;
      result.push({
        id: value.id.slice(0, 80),
        name: value.name.trim().slice(0, 60) || "Preset",
        createdAt: typeof value.createdAt === "number" ? value.createdAt : Date.now(),
        rule,
      });
      if (result.length >= 40) break;
    }
    return result;
  } catch {
    return [];
  }
};

const writeInspectorPresets = (presets: readonly InspectorPreset[]): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(inspectorPresetsKey(), JSON.stringify(presets.slice(0, 40)));
    return true;
  } catch {
    return false;
  }
};

export type InspectorStorageResetOptions = {
  /** Also remove the saved style-preset library. */
  presets?: boolean;
  /** Also remove saved reusable design parts. */
  designParts?: boolean;
};

const storageKeyMatches = (key: string, base: string): boolean =>
  key === base || key.startsWith(`${base}:`);

/**
 * Clear every persisted inspector/visual-editor design scope and restore the
 * live DOM baselines those rules touched. Used by the settings reset actions
 * and tests; the active editor controller also resets its in-memory canvas.
 */
export const resetInspectorDesignStorage = (
  options: InspectorStorageResetOptions = {},
): void => {
  if (typeof localStorage === "undefined") return;
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key !== null) keys.push(key);
    }
    for (const key of keys) {
      if (!storageKeyMatches(key, INSPECTOR_STORAGE_KEY)) continue;
      if (typeof document !== "undefined") {
        try {
          const raw = localStorage.getItem(key);
          const parsed = raw === null ? null : (JSON.parse(raw) as { rules?: Record<string, InspectorRule> });
          const rules =
            parsed !== null && typeof parsed === "object" && parsed.rules !== null && typeof parsed.rules === "object"
              ? parsed.rules
              : {};
          for (const [selector, rule] of Object.entries(rules)) {
            if (!safeSelector(selector) || rule === null || typeof rule !== "object") continue;
            let nodes: NodeListOf<Element>;
            try {
              nodes = document.querySelectorAll(selector);
            } catch {
              continue;
            }
            for (const node of nodes) {
              if (!(node instanceof HTMLElement)) continue;
              restoreAppliedBaseline(node);
              appliedBaselines.delete(node);
              for (const property of Object.keys(rule.style ?? {})) {
                try {
                  node.style.removeProperty(property);
                } catch {
                  // The browser may reject a malformed legacy declaration.
                }
              }
            }
          }
        } catch {
          // Malformed state is simply removed.
        }
      }
      localStorage.removeItem(key);
    }
    for (const key of keys) {
      if (storageKeyMatches(key, EDITOR_STORAGE_KEY)) {
        localStorage.removeItem(key);
      } else if (options.presets === true && storageKeyMatches(key, INSPECTOR_PRESETS_KEY)) {
        localStorage.removeItem(key);
      }
    }
    if (options.designParts === true) localStorage.removeItem(DESIGN_PARTS_KEY);
  } catch {
    // Unavailable storage must not stop a reset.
  }
  applyInspectorStyles({ version: 1, rules: {} });
};

/** Save the current visual rule as a named preset. */
export const saveInspectorPreset = (
  name: string,
  rule: InspectorRule,
): InspectorPreset | undefined => {
  const clean = presetRule(rule);
  if (clean === null) return undefined;
  const preset: InspectorPreset = {
    id: `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim().slice(0, 60) || "Preset",
    createdAt: Date.now(),
    rule: clean,
  };
  if (!writeInspectorPresets([preset, ...readInspectorPresets()])) return undefined;
  return preset;
};

export const deleteInspectorPreset = (id: string): void => {
  writeInspectorPresets(readInspectorPresets().filter((preset) => preset.id !== id));
};

const stateStylesheet = (state: InspectorState): string => {
  const blocks: string[] = [];
  for (const [selector, rule] of Object.entries(state.rules)) {
    if (!safeSelector(selector)) continue;
    const declarations: string[] = [];
    if (rule.hidden === true) declarations.push("display: none !important");
    for (const [property, value] of Object.entries(rule.style ?? {})) {
      if (!CSS_PROPERTY.test(property)) continue;
      if (/[;}\n\r]/.test(value)) continue;
      declarations.push(`${property}: ${value} !important`);
    }
    if (declarations.length > 0) blocks.push(`${selector} { ${declarations.join("; ")}; }`);
  }
  return blocks.join("\n");
};

let observer: MutationObserver | null = null;
let observerTimer = 0;
let applying = false;
/**
 * The element currently being edited. The mutation observer must not re-apply
 * persisted rules over unsaved live edits (a class added in the panel, text
 * typed into contentEditable, or a preview hide).
 */
const liveTargets = new WeakSet<HTMLElement>();

type AppliedBaseline = {
  html: string;
  attrs: Map<string, string>;
  classes: string[];
  value: string;
};

/** DOM state before the inspector applied class/attribute/text rules. */
const appliedBaselines = new WeakMap<HTMLElement, AppliedBaseline>();

const restoreAppliedBaseline = (element: HTMLElement): boolean => {
  const baseline = appliedBaselines.get(element);
  if (baseline === undefined) return false;
  element.innerHTML = baseline.html;
  for (const attribute of Array.from(element.attributes)) {
    element.removeAttribute(attribute.name);
  }
  for (const [name, value] of baseline.attrs) element.setAttribute(name, value);
  element.className = baseline.classes.join(" ");
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.value = baseline.value;
  }
  return true;
};

const findRule = (state: InspectorState, selector: string): InspectorRule | undefined =>
  state.rules[selector];

const applyDomOverrides = (state: InspectorState): void => {
  if (typeof document === "undefined") return;
  applying = true;
  try {
    for (const [selector, rule] of Object.entries(state.rules)) {
      if (!safeSelector(selector)) continue;
      let nodes: NodeListOf<Element>;
      try {
        nodes = document.querySelectorAll(selector);
      } catch {
        continue;
      }
      for (const node of nodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (liveTargets.has(node)) continue;
        if ((rule.classes !== undefined || rule.attrs !== undefined || rule.text !== undefined) && !appliedBaselines.has(node)) {
          appliedBaselines.set(node, {
            html: node.innerHTML,
            attrs: new Map(Array.from(node.attributes).map((attribute) => [attribute.name, attribute.value])),
            classes: Array.from(node.classList),
            value:
              node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement
                ? node.value
                : "",
          });
        }
        if (rule.classes !== undefined) {
          for (const name of rule.classes.add ?? []) {
            if (!node.classList.contains(name)) node.classList.add(name);
          }
          for (const name of rule.classes.remove ?? []) {
            if (node.classList.contains(name)) node.classList.remove(name);
          }
        }
        for (const [name, value] of Object.entries(rule.attrs ?? {})) {
          if (!SAFE_ATTR.test(name)) continue;
          if (value === null) {
            if (node.hasAttribute(name)) node.removeAttribute(name);
            continue;
          }
          if (node.getAttribute(name) !== value) node.setAttribute(name, value);
        }
        if (rule.text !== undefined) {
          if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
            if (node.value !== rule.text) node.value = rule.text;
          } else if (node.textContent !== rule.text) {
            node.textContent = rule.text;
          }
        }
      }
    }
  } catch (error) {
    console.warn("infinity-domicile: could not apply inspector overrides", error);
  } finally {
    applying = false;
    observer?.takeRecords();
  }
};

const ensureObserver = (): void => {
  if (observer !== null || typeof MutationObserver === "undefined") return;
  if (typeof document === "undefined" || document.body === null) return;
  observer = new MutationObserver(() => {
    if (applying) {
      observer?.takeRecords();
      return;
    }
    if (observerTimer !== 0) return;
    observerTimer = window.setTimeout(() => {
      observerTimer = 0;
      applyDomOverrides(readInspectorState());
    }, 140);
  });
  observer.observe(document.body, { childList: true, subtree: true });
};

/**
 * Inject the persisted rules and start the best-effort DOM override loop.
 * Called from index.ts before the shell boots, so saved CSS and classes are
 * present from the first paint. Safe to call repeatedly.
 */
export const applyInspectorStyles = (state: InspectorState = readInspectorState()): void => {
  if (typeof document === "undefined") return;
  const target = document.head ?? document.documentElement;
  if (target === null) return;
  let style = document.getElementById(INSPECTOR_STYLE_ID) as HTMLStyleElement | null;
  if (style === null) {
    style = document.createElement("style");
    style.id = INSPECTOR_STYLE_ID;
    target.append(style);
  }
  style.textContent = stateStylesheet(state);
  applyDomOverrides(state);
  ensureObserver();
  renderPersistedEditorLayers();
};

const uniqueSelector = (selector: string): boolean => {
  try {
    return document.querySelectorAll(selector).length === 1;
  } catch {
    return false;
  }
};

const tagName = (element: Element): string => element.tagName.toLowerCase();

const validClasses = (element: Element): string[] =>
  Array.from(element.classList).filter((name) => CLASS_NAME.test(name));

type SelectorOptions = {
  /** Skip class-based candidates; used when saving class overrides. */
  pathOnly?: boolean;
};

/**
 * Stable selector for persistence. Prefers a unique id, then a unique
 * tag + class combination, and finally a full tag/nth-of-type path ending at a
 * unique ancestor id. All identifiers are CSS-escaped.
 */
export const buildSelector = (element: Element, options: SelectorOptions = {}): string => {
  if (element.id !== "" && uniqueSelector(`#${cssEscape(element.id)}`)) {
    return `#${cssEscape(element.id)}`;
  }
  if (options.pathOnly !== true) {
    const classes = validClasses(element).slice(0, 3);
    if (classes.length > 0) {
      const candidate = `${tagName(element)}.${classes.map(cssEscape).join(".")}`;
      if (uniqueSelector(candidate)) return candidate;
    }
  }

  const parts: string[] = [];
  let current: Element | null = element;
  let depth = 0;
  while (current !== null && current !== document.documentElement && depth < 16) {
    if (current.id !== "" && uniqueSelector(`#${cssEscape(current.id)}`)) {
      parts.unshift(`#${cssEscape(current.id)}`);
      break;
    }
    const tag = tagName(current);
    const parent: HTMLElement | null = current.parentElement;
    let part = tag;
    if (parent !== null) {
      const currentTag = current.tagName;
      const siblings: Element[] = Array.from(parent.children).filter(
        (sibling: Element) => sibling.tagName === currentTag,
      );
      if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
    }
    parts.unshift(part);
    current = parent;
    depth += 1;
  }
  return parts.length === 0 ? tagName(element) : parts.join(" > ");
};

const cloneAttrs = (element: Element): [string, string][] =>
  Array.from(element.attributes).map((attribute) => [attribute.name, attribute.value]);

const baselineOf = (element: HTMLElement): Baseline => ({
  style: element.style.cssText,
  className: element.className,
  attrs: cloneAttrs(element),
  text: element.textContent ?? "",
  html: element.innerHTML,
  value:
    element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      ? element.value
      : "",
});

const describeElement = (element: Element): string => {
  const tag = tagName(element);
  const id = element.id === "" ? "" : `#${element.id}`;
  const classes = validClasses(element)
    .slice(0, 2)
    .map((name) => `.${name}`)
    .join("");
  return `${tag}${id}${classes}`;
};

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

const isColorProperty = (property: string): boolean =>
  /color$/i.test(property) || property === "fill" || property === "stroke" || property === "background";

const styleValue = (element: HTMLElement, property: string): string => {
  const inline = element.style.getPropertyValue(property);
  if (inline !== "") return inline;
  try {
    return getComputedStyle(element).getPropertyValue(property);
  } catch {
    return "";
  }
};

const STYLE_GROUPS: readonly { id: string; ru: string; en: string; properties: readonly string[] }[] = [
  {
    id: "layout",
    ru: "Макет",
    en: "Layout",
    properties: [
      "display",
      "position",
      "top",
      "right",
      "bottom",
      "left",
      "width",
      "height",
      "min-width",
      "min-height",
      "max-width",
      "max-height",
      "box-sizing",
      "overflow-x",
      "overflow-y",
      "flex-direction",
      "flex-wrap",
      "justify-content",
      "align-items",
      "align-content",
      "gap",
      "grid-template-columns",
      "grid-template-rows",
      "flex",
      "order",
      "z-index",
    ],
  },
  {
    id: "spacing",
    ru: "Отступы",
    en: "Spacing",
    properties: [
      "margin-top",
      "margin-right",
      "margin-bottom",
      "margin-left",
      "padding-top",
      "padding-right",
      "padding-bottom",
      "padding-left",
      "row-gap",
      "column-gap",
    ],
  },
  {
    id: "typography",
    ru: "Типографика",
    en: "Typography",
    properties: [
      "font-family",
      "font-size",
      "font-weight",
      "font-style",
      "font-variant",
      "line-height",
      "letter-spacing",
      "text-align",
      "text-transform",
      "text-decoration-line",
      "text-indent",
      "white-space",
      "word-break",
      "overflow-wrap",
      "text-overflow",
    ],
  },
  {
    id: "color",
    ru: "Цвет",
    en: "Color",
    properties: ["color", "caret-color", "accent-color", "opacity", "mix-blend-mode"],
  },
  {
    id: "background",
    ru: "Фон",
    en: "Background",
    properties: [
      "background-color",
      "background-image",
      "background-size",
      "background-position",
      "background-repeat",
      "background-clip",
      "background-origin",
    ],
  },
  {
    id: "border",
    ru: "Рамка",
    en: "Border",
    properties: [
      "border-top-width",
      "border-right-width",
      "border-bottom-width",
      "border-left-width",
      "border-top-style",
      "border-right-style",
      "border-bottom-style",
      "border-left-style",
      "border-top-color",
      "border-right-color",
      "border-bottom-color",
      "border-left-color",
      "border-top-left-radius",
      "border-top-right-radius",
      "border-bottom-right-radius",
      "border-bottom-left-radius",
      "outline-width",
      "outline-style",
      "outline-color",
      "outline-offset",
    ],
  },
  {
    id: "effects",
    ru: "Эффекты",
    en: "Effects",
    properties: [
      "box-shadow",
      "filter",
      "backdrop-filter",
      "transform",
      "transform-origin",
      "transition",
      "animation",
      "cursor",
      "pointer-events",
      "user-select",
      "visibility",
      "content",
    ],
  },
];

const INLINE_HANDLER = /^on[a-z]+$/i;

export class ShellInspector {
  private readonly host: HTMLElement;
  private readonly notify: ((message: string) => void) | undefined;
  private readonly language: () => "ru" | "en";
  private readonly constructorLayout: ConstructorLiveBridge | undefined;
  private constructorMode: ShellConstructor | null = null;
  private active = false;
  private panel: HTMLElement | null = null;
  private panelBody: HTMLElement | null = null;
  private panelHeader: HTMLElement | null = null;
  private floating: FloatingPanel | null = null;
  private highlight: HTMLElement | null = null;
  private selectionBox: HTMLElement | null = null;
  private hint: HTMLElement | null = null;
  private status: HTMLElement | null = null;
  private undoButton: HTMLButtonElement | null = null;
  private resetButton: HTMLButtonElement | null = null;
  private inspectButton: HTMLButtonElement | null = null;
  private collapseButton: HTMLButtonElement | null = null;
  private collapsed = false;
  private expandedHeight = "";
  private expandedBottom = "";
  private tabButtons = new Map<InspectorTab, HTMLButtonElement>();
  private selected: HTMLElement | null = null;
  private selector = "";
  private tab: InspectorTab = "style";
  private visualMode = false;
  private inspecting = true;
  private visualDrag: VisualDrag | null = null;
  private pendingDrag: { startX: number; startY: number } | null = null;
  private visualButton: HTMLButtonElement | null = null;
  private visualEditor: VisualEditorController | null = null;
  private designButton: HTMLButtonElement | null = null;
  private customSelectionActive = false;
  private original: Baseline | null = null;
  private draft: Draft = {
    style: {},
    addClasses: new Set(),
    removeClasses: new Set(),
    attrs: new Map(),
    text: undefined,
    hidden: false,
  };
  private textChanged = false;
  private dirty = false;
  private styleQuery = "";
  private undoStack: Snapshot[] = [];
  private readonly boundMove = (event: PointerEvent): void => this.onPointerMove(event);
  private readonly boundVisualMove = (event: PointerEvent): void => this.onVisualMove(event);
  private readonly boundVisualUp = (): void => this.onVisualUp();
  private readonly boundDown = (event: PointerEvent): void => this.onPointerDown(event);
  private readonly boundClick = (event: MouseEvent): void => this.onClick(event);
  private readonly boundKey = (event: KeyboardEvent): void => this.onKey(event);
  private readonly boundHeaderDown = (event: PointerEvent): void => {
    if (!this.collapsed) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("button, input, select, textarea, a, label, [data-no-drag]") !== null
    ) {
      return;
    }
    // FloatingPanel would turn the compact header back into a full-height
    // panel on the first drag. Collapsed panels are expanded with the
    // chevron instead; dragging and resizing work again after expanding.
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  private readonly boundReposition = (): void => this.reposition();
  private readonly boundDesignReset = (): void => this.handleExternalDesignReset();

  constructor(options: Options) {
    this.host = options.host;
    this.notify = options.notify;
    this.language = options.language ?? (() => "en");
    this.constructorLayout = options.constructorLayout;
  }

  get isActive(): boolean {
    return this.active;
  }

  get selectedElement(): HTMLElement | null {
    return this.selected;
  }

  private t(ru: string, en: string): string {
    return this.language() === "ru" ? ru : en;
  }

  private say(message: string): void {
    this.statusText(message);
    try {
      this.notify?.(message);
    } catch {
      // A shell notify callback must never break edit mode.
    }
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.createChrome();
    document.addEventListener("pointermove", this.boundMove, true);
    document.addEventListener("pointermove", this.boundVisualMove, true);
    window.addEventListener("pointerup", this.boundVisualUp, true);
    window.addEventListener("pointerdown", this.boundDown, true);
    window.addEventListener("click", this.boundClick, true);
    window.addEventListener("keydown", this.boundKey, true);
    window.addEventListener("resize", this.boundReposition);
    window.addEventListener("scroll", this.boundReposition, true);
    window.addEventListener("infinityos:design-reset", this.boundDesignReset);
    document.body.classList.add("inspector-active");
    document.body.classList.remove("inspector-inspect-off");
    this.say(this.t("Режим редактирования включён", "Edit mode enabled"));
  }

  stop(): void {
    if (!this.active) return;
    // Closing edit mode is not a discard action: keep the last draft.
    if (this.dirty) this.save(true);
    this.active = false;
    this.constructorMode?.close();
    this.constructorMode = null;
    if (this.selected !== null) liveTargets.delete(this.selected);
    document.removeEventListener("pointermove", this.boundMove, true);
    document.removeEventListener("pointermove", this.boundVisualMove, true);
    window.removeEventListener("pointerup", this.boundVisualUp, true);
    window.removeEventListener("pointerdown", this.boundDown, true);
    window.removeEventListener("click", this.boundClick, true);
    window.removeEventListener("keydown", this.boundKey, true);
    window.removeEventListener("resize", this.boundReposition);
    window.removeEventListener("scroll", this.boundReposition, true);
    window.removeEventListener("infinityos:design-reset", this.boundDesignReset);
    document.body.classList.remove("inspector-active", "inspector-inspect-off");
    this.visualEditor?.onHostStopped();
    this.visualEditor?.destroy();
    this.visualEditor = null;
    this.designButton = null;
    this.customSelectionActive = false;
    this.pendingDrag = null;
    this.panelHeader?.removeEventListener("pointerdown", this.boundHeaderDown, true);
    this.floating?.destroy();
    this.floating = null;
    this.panel?.remove();
    this.panel = null;
    this.panelBody = null;
    this.panelHeader = null;
    this.highlight?.remove();
    this.highlight = null;
    this.selectionBox?.remove();
    this.selectionBox = null;
    this.hint?.remove();
    this.hint = null;
    this.status = null;
    this.undoButton = null;
    this.resetButton = null;
    this.inspectButton = null;
    this.collapseButton = null;
    this.tabButtons.clear();
    this.selected = null;
    this.selector = "";
    this.original = null;
    this.undoStack = [];
    this.draft = {
      style: {},
      addClasses: new Set(),
      removeClasses: new Set(),
      attrs: new Map(),
      text: undefined,
      hidden: false,
    };
    this.dirty = false;
    this.textChanged = false;
    this.visualMode = false;
    this.visualDrag = null;
    this.inspecting = true;
    this.say(this.t("Режим редактирования выключен", "Edit mode disabled"));
  }

  toggle(): void {
    if (this.active) this.stop();
    else this.start();
  }

  /** Alias used by hosts that expose "open inspector". */
  open(): void {
    this.start();
  }

  /** Alias used by hosts that expose "close inspector". */
  close(): void {
    this.stop();
  }

  /** Open the inspector directly in the visual canvas mode. */
  openVisualEditor(): void {
    if (!this.active) this.start();
    this.visualEditor?.activate();
    this.syncWorkspaceButton();
    this.syncSelectionBoxMode();
  }

  /** Close the constructor even when the inspector itself is not active. */
  closeConstructor(): void {
    this.constructorMode?.close();
    this.constructorMode = null;
  }

  /**
   * Open the full-screen shell constructor. It shares the overlay host with
   * the inspector, but owns a separate layout document and its own undo stack.
   * The inspector stays mounted underneath and is revealed again on close.
   */
  openConstructor(): void {
    this.constructorMode ??= new ShellConstructor({
      host: this.host,
      notify: this.notify,
      language: this.language,
      layout: this.constructorLayout,
    });
    this.constructorMode.open();
  }

  private createChrome(): void {
    this.collapsed = readCollapsedState();
    const panel = h("aside", {
      class: `shell-inspector ${this.collapsed ? "is-collapsed" : ""}`,
      attrs: { role: "dialog", "aria-modal": "false", "aria-label": this.t("Инспектор", "Inspector") },
    });
    const collapse = h("button", {
      class: "inspector-icon-button inspector-collapse-toggle",
      attrs: {
        title: this.t("Свернуть", "Collapse"),
        "aria-label": this.t("Свернуть", "Collapse"),
        "aria-expanded": this.collapsed ? "false" : "true",
      },
      html: icon(this.collapsed ? "chevronDown" : "chevronUp", 15).innerHTML,
      on: { click: () => this.toggleCollapsed() },
    }) as HTMLButtonElement;
    this.collapseButton = collapse;
    const undo = h("button", {
      class: "inspector-icon-button",
      attrs: { title: this.t("Отменить", "Undo"), "aria-label": this.t("Отменить", "Undo"), disabled: "true" },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
      on: { click: () => this.undo() },
    }) as HTMLButtonElement;
    this.undoButton = undo;
    const inspect = h("button", {
      class: `inspector-inspect ${this.inspecting ? "is-active" : ""}`,
      text: this.t("Осмотр", "Inspect"),
      attrs: {
        title: this.inspecting
          ? this.t("Осмотр включён — выключите, чтобы пользоваться меню", "Inspection on — turn it off to use menus")
          : this.t("Осмотр выключен — включите, чтобы выбирать элементы", "Inspection off — turn it on to select elements"),
        "aria-pressed": String(this.inspecting),
      },
      on: { click: () => this.toggleInspectMode() },
    }) as HTMLButtonElement;
    this.inspectButton = inspect;
    const design = h("button", {
      class: "inspector-constructor inspector-design-toggle",
      attrs: {
        type: "button",
        title: this.t(
          "Визуальный редактор: холст, фигуры, изображения PNG/SVG",
          "Visual editor: canvas, shapes, PNG/SVG images",
        ),
        "aria-label": this.t("Визуальный редактор", "Visual editor"),
        "aria-pressed": "false",
      },
      on: { click: () => this.toggleVisualEditor() },
    }) as HTMLButtonElement;
    design.append(
      icon("star", 14),
      h("span", { class: "inspector-constructor-label", text: this.t("Редактор", "Editor") }),
    );
    this.designButton = design;
    const constructor = h("button", {
      class: "inspector-constructor",
      attrs: {
        type: "button",
        title: this.t("Открыть конструктор оболочки", "Open the shell constructor"),
        "aria-label": this.t("Конструктор оболочки", "Shell constructor"),
      },
      on: { click: () => this.openConstructor() },
    }) as HTMLButtonElement;
    constructor.append(
      icon("layers", 14),
      h("span", { class: "inspector-constructor-label", text: this.t("Конструктор", "Constructor") }),
    );
    const reset = h("button", {
      class: "inspector-reset",
      text: this.t("Сброс", "Reset"),
      attrs: {
        title: this.t("Сбросить выбранный элемент", "Reset the selected element"),
        "aria-label": this.t("Сбросить выбранный элемент", "Reset the selected element"),
        disabled: "true",
      },
      on: { click: () => this.resetFromHeader() },
    }) as HTMLButtonElement;
    this.resetButton = reset;
    const save = h("button", {
      class: "inspector-save",
      text: this.t("Сохранить", "Save"),
      on: { click: () => this.saveFromHeader() },
    });
    const exit = h("button", {
      class: "inspector-icon-button",
      attrs: { title: this.t("Выйти из режима редактирования", "Exit edit mode"), "aria-label": this.t("Выйти", "Exit") },
      html: icon("close", 15).innerHTML,
      on: { click: () => this.stop() },
    });
    const head = h(
      "header",
      { class: "inspector-head" },
      h(
        "div",
        { class: "inspector-brand" },
        h("span", { class: "inspector-mark" }, icon("pointer", 17)),
        h(
          "div",
          { class: "inspector-title" },
          h("b", { text: this.t("Инспектор", "Inspector") }),
          h("small", { text: this.t("Режим редактирования", "Edit mode") }),
        ),
      ),
      h("span", { class: "inspector-spacer" }),
      collapse,
      undo,
      inspect,
      design,
      constructor,
      reset,
      save,
      exit,
    );
    this.panelHeader = head;

    const selectorBar = h("div", { class: "inspector-selector-bar" });
    selectorBar.dataset.role = "selector";
    const tabs = h("nav", { class: "inspector-tabs", attrs: { role: "tablist" } });
    const tabsList: readonly [InspectorTab, string, string][] = [
      ["design", "Дизайн", "Design"],
      ["style", "Стиль", "Style"],
      ["element", "Элемент", "Element"],
      ["events", "События", "Events"],
      ["text", "Текст", "Text"],
      ["tree", "Дерево", "Tree"],
    ];
    for (const [id, ru, en] of tabsList) {
      const button = h("button", {
        class: `inspector-tab ${id === this.tab ? "active" : ""}`,
        attrs: { role: "tab", "aria-selected": id === this.tab ? "true" : "false" },
        text: this.t(ru, en),
        on: { click: () => this.switchTab(id) },
      }) as HTMLButtonElement;
      this.tabButtons.set(id, button);
      tabs.append(button);
    }

    const body = h("div", { class: "inspector-body" });
    this.panelBody = body;
    const footer = h("footer", { class: "inspector-foot" });
    const status = h("span", {
      class: "inspector-status",
      text: this.t("Наведите на элемент и щёлкните", "Hover an element and click"),
    });
    this.status = status;
    footer.append(
      status,
      h("code", { class: "inspector-hint", text: this.t("Esc — выход", "Esc to exit") }),
    );

    panel.append(head, selectorBar, tabs, body, footer);
    this.host.append(panel);
    this.panel = panel;

    // Registered before FloatingPanel so a pointerdown on the header itself
    // can still be stopped while collapsed.
    head.addEventListener("pointerdown", this.boundHeaderDown, true);
    this.floating = new FloatingPanel({
      element: panel,
      handle: head,
      host: this.host,
      storageKey: INSPECTOR_GEOMETRY_KEY,
      minWidth: 320,
      minHeight: 280,
    });
    this.floating.prepare();
    this.expandedHeight = panel.style.height;
    this.expandedBottom = panel.style.bottom;
    if (this.collapsed) this.applyCollapsedLayout();

    const hint = h(
      "div",
      { class: "inspector-hintbar" },
      h("span", { class: "inspector-hint-dot" }),
      h("span", { text: this.t("Инспектор: выберите элемент · Esc — выход", "Inspector: select an element · Esc to exit") }),
    );
    this.host.append(hint);
    this.hint = hint;

    const highlight = h(
      "div",
      { class: "inspector-highlight" },
      h("span", { class: "inspector-highlight-label" }),
    );
    this.host.append(highlight);
    this.highlight = highlight;

    const selection = h("div", { class: "inspector-selection-box" });
    for (const edge of ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const) {
      selection.append(
        h("span", {
          class: `inspector-visual-handle inspector-visual-${edge}`,
          dataset: { visualHandle: edge },
          attrs: { "aria-hidden": "true" },
        }),
      );
    }
    selection.append(
      h("span", {
        class: "inspector-visual-rotate",
        dataset: { visualHandle: "rotate" },
        text: "↻",
        attrs: { "aria-hidden": "true", title: this.t("Повернуть", "Rotate") },
      }),
    );
    selection.addEventListener("pointerdown", (event) => this.beginVisualDrag(event));
    this.host.append(selection);
    this.selectionBox = selection;

    this.visualEditor = new VisualEditorController(this.createVisualBridge());
    this.visualEditor.mount();

    this.refreshPanel();
  }

  private saveFromHeader(): void {
    if (this.visualEditor?.hasCustomSelection() === true) {
      this.say(this.t("Слои холста сохраняются автоматически", "Canvas layers are saved automatically"));
      return;
    }
    this.save();
  }

  private toggleVisualEditor(): void {
    const editor = this.visualEditor;
    if (editor === null) return;
    if (editor.isWorkspaceActive()) editor.deactivate();
    else editor.activate();
    this.syncWorkspaceButton();
    this.syncSelectionBoxMode();
  }

  private syncWorkspaceButton(): void {
    const button = this.designButton;
    if (button === null) return;
    const active = this.visualEditor?.isWorkspaceActive() === true;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    const label = active
      ? this.t("Редактор включён", "Visual editor is on")
      : this.t("Открыть визуальный редактор", "Open the visual editor");
    button.title = label;
    button.setAttribute("aria-label", label);
    this.syncResetButton();
  }

  private realVisualHandlesEnabled(): boolean {
    return (
      this.visualMode ||
      this.visualEditor?.isWorkspaceActive() === true ||
      this.tab === "design"
    );
  }

  private syncSelectionBoxMode(): void {
    const handlesActive = this.realVisualHandlesEnabled();
    this.selectionBox?.classList.toggle("is-visual", handlesActive);
    if (!handlesActive) this.pendingDrag = null;
  }

  private showDesignTab(): void {
    if (this.tab !== "design") {
      this.tab = "design";
      for (const [id, button] of this.tabButtons) {
        button.classList.toggle("active", id === "design");
        button.setAttribute("aria-selected", id === "design" ? "true" : "false");
      }
    }
    this.syncSelectionBoxMode();
    this.renderTab();
  }

  private toggleCollapsed(): void {
    if (this.collapsed) this.expandPanel();
    else this.collapsePanel();
  }

  private collapsePanel(): void {
    const panel = this.panel;
    if (panel === null || this.collapsed) return;
    this.expandedHeight = panel.style.height;
    this.expandedBottom = panel.style.bottom;
    this.collapsed = true;
    writeCollapsedState(true);
    panel.classList.add("is-collapsed");
    this.applyCollapsedLayout();
    this.renderCollapseButton();
    this.say(this.t("Панель свёрнута", "Panel collapsed"));
  }

  private expandPanel(): void {
    const panel = this.panel;
    if (panel === null || !this.collapsed) return;
    this.collapsed = false;
    writeCollapsedState(false);
    panel.classList.remove("is-collapsed");
    if (this.expandedHeight === "") panel.style.removeProperty("height");
    else panel.style.height = this.expandedHeight;
    if (this.expandedBottom === "") panel.style.removeProperty("bottom");
    else panel.style.bottom = this.expandedBottom;
    this.renderCollapseButton();
    this.floating?.prepare();
    this.reposition();
    this.say(this.t("Панель развёрнута", "Panel expanded"));
  }

  private applyCollapsedLayout(): void {
    const panel = this.panel;
    if (panel === null) return;
    // FloatingPanel keeps inline width/left/top; only the height has to be
    // released so the brand header defines the compact panel size.
    panel.style.height = "auto";
    panel.style.bottom = "auto";
  }

  private renderCollapseButton(): void {
    const button = this.collapseButton;
    if (button === null) return;
    const label = this.collapsed ? this.t("Развернуть", "Expand") : this.t("Свернуть", "Collapse");
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-expanded", this.collapsed ? "false" : "true");
    replace(button, icon(this.collapsed ? "chevronDown" : "chevronUp", 15));
  }

  private constructorIsOpen(): boolean {
    return this.constructorMode?.isOpen === true;
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.active || this.constructorIsOpen()) return;
    const target = event.target;
    const editable =
      target instanceof Element &&
      (target.closest("input, textarea, select, [contenteditable='true']") !== null ||
        (target.closest("[contenteditable]") !== null &&
          target.closest("[contenteditable]")?.getAttribute("contenteditable") !== "false"));
    if (editable) {
      if (event.key === "Escape") {
        (target as HTMLElement).blur();
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (this.visualEditor?.handleKey(event) === true) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.stop();
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === "z" && event.shiftKey !== true) {
      event.preventDefault();
      this.undo();
    }
  }

  private pick(x: number, y: number): HTMLElement | null {
    const found = document.elementFromPoint(x, y);
    if (found === null) return null;
    let element: Element | null = found;
    while (element !== null && !(element instanceof HTMLElement)) element = element.parentElement;
    if (element === null) return null;
    if (element === document.documentElement) return null;
    if (element.closest(PANEL_SELECTOR) !== null) return null;
    if (element.closest(".shell-constructor") !== null) return null;
    if (
      element.closest(
        ".inspector-layer-host, .inspector-editor-workspace, .inspector-editor-overlay, .inspector-selection-box, .inspector-highlight, .inspector-hintbar, [data-inspector-ui]",
      ) !== null
    ) {
      return null;
    }
    if (element.closest(IGNORED) !== null) return null;
    return element;
  }

  private toggleInspectMode(): void {
    this.inspecting = !this.inspecting;
    document.body.classList.toggle("inspector-inspect-off", !this.inspecting);
    if (!this.inspecting) {
      this.visualDrag = null;
      this.pendingDrag = null;
      if (this.highlight !== null) this.highlight.style.display = "none";
      if (this.selectionBox !== null) this.selectionBox.style.display = "none";
    } else if (this.selected !== null && !this.customSelectionActive) {
      this.positionSelectionBox(this.selected);
    }
    const label = this.inspecting
      ? this.t("Осмотр: вкл", "Inspect: on")
      : this.t("Осмотр: выкл", "Inspect: off");
    this.inspectButton?.setAttribute("aria-pressed", String(this.inspecting));
    this.inspectButton?.setAttribute("title", label);
    this.inspectButton?.classList.toggle("is-active", this.inspecting);
    this.say(
      this.inspecting
        ? this.t("Клики снова выбирают элементы", "Clicks select elements again")
        : this.t("Осмотр выключен — интерфейс работает как обычно", "Inspection off — the interface works normally"),
    );
  }

  private onPointerMove(event: PointerEvent): void {
    if (!this.active || this.constructorIsOpen()) return;
    if (
      this.panel?.classList.contains("is-dragging") === true ||
      this.panel?.classList.contains("is-resizing") === true
    ) {
      return;
    }
    if (this.visualEditor?.handleHover(event) === true) return;
    if (!this.inspecting) return;
    const target = this.pick(event.clientX, event.clientY);
    if (target === null) return;
    this.showHighlight(target);
  }

  private onPointerDown(event: PointerEvent): void {
    if (!this.active || this.constructorIsOpen() || event.button !== 0) return;
    const raw = event.target;
    if (raw instanceof Element && raw.closest(PANEL_SELECTOR) !== null) return;
    // The visual editor gets pointerdown before the legacy selection box so a
    // selected shell surface never blocks drawing or point placement on it.
    if (this.visualEditor?.handlePointerDown(event) === true) return;
    if (raw instanceof Element && raw.closest(".inspector-selection-box") !== null) return;
    if (!this.inspecting) return;
    const target = this.pick(event.clientX, event.clientY);
    if (target === null) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.select(target);
    if (this.realVisualHandlesEnabled()) {
      this.pendingDrag = { startX: event.clientX, startY: event.clientY };
    }
  }

  private onClick(event: MouseEvent): void {
    if (!this.active || this.constructorIsOpen() || event.button !== 0) return;
    const raw = event.target;
    if (raw instanceof Element && raw.closest(PANEL_SELECTOR) !== null) return;
    if (this.visualEditor?.shouldIgnoreClick(event) === true) return;
    if (!this.inspecting) return;
    const target = this.pick(event.clientX, event.clientY);
    if (target === null) return;
    // The pointerdown already selected; swallowing click prevents the app
    // button/link beneath the pointer from firing.
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  private toggleVisualMode(): void {
    this.visualMode = !this.visualMode;
    this.syncSelectionBoxMode();
    if (!this.realVisualHandlesEnabled()) {
      this.visualDrag = null;
      this.pendingDrag = null;
    }
    if (this.visualButton !== null) {
      this.visualButton.textContent = this.visualMode
        ? this.t("Мышь: вкл", "Mouse: on")
        : this.t("Мышь: выкл", "Mouse: off");
      this.visualButton.classList.toggle("is-active", this.visualMode);
    }
    this.say(
      this.visualMode
        ? this.t(
            "Тяните выделение, чтобы двигать; 8 маркеров — размер, верхний — поворот",
            "Drag the selection to move; 8 handles to resize, top handle to rotate",
          )
        : this.t("Визуальное редактирование выключено", "Visual editing off"),
    );
  }

  private createVisualBridge(): VisualEditorBridge {
    return {
      host: this.host,
      language: this.language,
      notify: (message) => this.say(message),
      selectedElement: () => this.selected,
      selectElement: (element) => {
        this.select(element);
      },
      clearElementSelection: () => this.clearRealElementSelection(),
      isInspecting: () => this.inspecting,
      pushUndo: () => this.pushUndo(),
      setElementStyle: (property, value) => this.setStyle(property, value),
      getElementStyle: (property) => this.getSelectedStyleValue(property),
      getElementTransform: () => this.readSelectedTransform().state,
      setElementTransform: (state) => this.applySelectedTransform(state),
      saveElement: (silent) => this.save(silent === true),
      resetElement: () => this.resetElement(),
      resetDesign: () => this.resetDesignSettings(),
      toggleElementHidden: (hidden) => this.toggleHidden(hidden),
      isElementHidden: () => this.draft.hidden,
      toggleHiddenForElement: (element) => this.toggleHiddenForElement(element),
      showDesignTab: () => this.showDesignTab(),
      refreshInspector: () => {
        this.refreshPanel();
        this.syncWorkspaceButton();
        this.syncSelectionBoxMode();
        this.visualEditor?.refreshChrome();
      },
      setCustomSelectionActive: (active) => this.handleCustomSelectionActive(active),
      syncWorkspaceState: () => {
        this.syncWorkspaceButton();
        this.syncSelectionBoxMode();
      },
      exportRules: () => readInspectorState(),
      importRules: (raw, mode) => this.importRules(raw, mode),
      nudgeElement: (dx, dy) => this.nudgeSelectedElement(dx, dy),
      selectorForElement: (element) => buildSelector(element),
    };
  }

  private getSelectedStyleValue(property: string): string {
    const element = this.selected;
    if (element === null) return "";
    if (Object.prototype.hasOwnProperty.call(this.draft.style, property)) {
      return this.draft.style[property] ?? "";
    }
    return styleValue(element, property);
  }

  private readSelectedTransform(): { state: TransformState; base: string } {
    const element = this.selected;
    if (element === null) return { state: defaultTransform(), base: "" };
    const draftTransform = this.draft.style.transform;
    if (draftTransform !== undefined) {
      return splitTransformString(draftTransform);
    }
    const inline = element.style.getPropertyValue("transform");
    if (inline !== "" && inline !== "none") {
      return splitTransformString(inline);
    }
    let computed = "none";
    try {
      computed = getComputedStyle(element).transform;
    } catch {
      computed = "none";
    }
    const base =
      computed !== "" && computed !== "none" && computed !== "matrix(1, 0, 0, 1, 0, 0)"
        ? computed
        : "";
    return { state: defaultTransform(), base };
  }

  private applySelectedTransform(state: TransformState): void {
    const element = this.requireSelected();
    if (element === null) return;
    const { base } = this.readSelectedTransform();
    this.setStyle("transform", composeTransform(state, base));
  }

  private applyLiveStyle(property: string, value: string): void {
    const element = this.selected;
    if (element === null) return;
    this.draft.style[property] = value;
    try {
      element.style.setProperty(property, value, "important");
    } catch {
      // Ignore properties the browser rejects while dragging.
    }
    if (this.dirty !== true) {
      this.dirty = true;
      if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
      this.statusText(this.t("Несохранённые изменения", "Unsaved changes"));
    }
  }

  private applyLiveTransform(css: string): void {
    const element = this.selected;
    if (element === null) return;
    if (css.trim() === "") {
      delete this.draft.style.transform;
      element.style.removeProperty("transform");
      if (this.dirty !== true) {
        this.dirty = true;
        if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
        this.statusText(this.t("Несохранённые изменения", "Unsaved changes"));
      }
      return;
    }
    this.applyLiveStyle("transform", css);
  }

  private clearRealElementSelection(skipSave = false): void {
    if (this.selected === null) {
      if (this.selectionBox !== null) this.selectionBox.style.display = "none";
      return;
    }
    if (!skipSave && this.dirty) this.save(true);
    liveTargets.delete(this.selected);
    this.selected = null;
    this.selector = "";
    this.original = null;
    this.draft = {
      style: {},
      addClasses: new Set(),
      removeClasses: new Set(),
      attrs: new Map(),
      text: undefined,
      hidden: false,
    };
    this.dirty = false;
    this.textChanged = false;
    if (this.selectionBox !== null) this.selectionBox.style.display = "none";
    if (this.highlight !== null) this.highlight.style.display = "none";
    this.syncResetButton();
    if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
  }

  private handleCustomSelectionActive(active: boolean): void {
    this.customSelectionActive = active;
    if (this.selectionBox !== null) {
      if (active) this.selectionBox.style.display = "none";
      else if (this.inspecting && this.selected !== null) this.positionSelectionBox(this.selected);
    }
    if (active && this.highlight !== null) this.highlight.style.display = "none";
    this.syncResetButton();
  }

  private toggleHiddenForElement(element: HTMLElement): void {
    if (this.selected !== element) this.select(element);
    if (!element.isConnected) return;
    const next = !this.draft.hidden;
    this.toggleHidden(next);
    this.save(true);
    this.refreshPanel();
  }

  private importRules(raw: unknown, mode: "replace" | "merge"): boolean {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return false;
    const source = raw as Record<string, unknown>;
    const mapRaw =
      source.rules !== null &&
      typeof source.rules === "object" &&
      !Array.isArray(source.rules)
        ? (source.rules as Record<string, unknown>)
        : source;
    const clean: Record<string, InspectorRule> = {};
    for (const [selector, value] of Object.entries(mapRaw)) {
      if (!safeSelector(selector)) continue;
      const rule = sanitiseRule(value);
      if (rule !== null) clean[selector] = rule;
    }
    const previous = readInspectorState();
    if (mode === "replace") {
      for (const selector of Object.keys(previous.rules)) {
        if (Object.prototype.hasOwnProperty.call(clean, selector)) continue;
        try {
          for (const node of document.querySelectorAll(selector)) {
            if (node instanceof HTMLElement) restoreAppliedBaseline(node);
          }
        } catch {
          // The rule may target a subtree that is already gone.
        }
      }
    }
    const rules = mode === "merge" ? { ...previous.rules, ...clean } : clean;
    const state: InspectorState = { version: 1, rules };
    this.clearRealElementSelection(true);
    if (this.panelBody !== null) this.refreshPanel();
    if (!writeInspectorState(state)) return false;
    applyInspectorStyles(state);
    return true;
  }

  private nudgeSelectedElement(dx: number, dy: number): void {
    const element = this.selected;
    if (element === null) return;
    this.pushUndo();
    const { state } = this.readSelectedTransform();
    this.applySelectedTransform({
      ...state,
      translateX: state.translateX + dx,
      translateY: state.translateY + dy,
    });
    this.positionSelectionBox(element);
    if (this.tab === "style" || this.tab === "design") this.renderTab();
  }

  private beginVisualDrag(event: PointerEvent): void {
    if (!this.inspecting || event.button !== 0) return;
    if (!this.realVisualHandlesEnabled()) return;
    const element = this.reattachSelected();
    if (element === null) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const handle = target.closest<HTMLElement>("[data-visual-handle]");
    const box = this.selectionBox;
    if (box === null || (handle === null && !box.contains(target))) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const handleName = handle?.dataset.visualHandle ?? "se";
    this.beginVisualDragAt(
      handle === null ? "move" : handleName === "rotate" ? "rotate" : "resize",
      handleName,
      event.clientX,
      event.clientY,
    );
  }

  private beginVisualDragAt(
    mode: VisualDrag["mode"],
    handle: string,
    startX: number,
    startY: number,
  ): void {
    const element = this.reattachSelected();
    if (element === null) return;
    const rect = element.getBoundingClientRect();
    const { state, base } = this.readSelectedTransform();
    this.pushUndo();
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    this.visualDrag = {
      mode,
      handle,
      startX,
      startY,
      rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      transform: state,
      base,
      ...(mode === "rotate"
        ? { center, startAngle: pointerAngleDeg(center, { x: startX, y: startY }) }
        : {}),
    };
    this.selectionBox?.classList.add("is-dragging");
  }

  private onVisualMove(event: PointerEvent): void {
    if (this.visualDrag === null && this.pendingDrag !== null) {
      if (!this.inspecting) {
        this.pendingDrag = null;
        return;
      }
      if (!this.realVisualHandlesEnabled()) {
        this.pendingDrag = null;
        return;
      }
      const start = this.pendingDrag;
      const distance = Math.hypot(event.clientX - start.startX, event.clientY - start.startY);
      if (distance < 3) return;
      this.pendingDrag = null;
      event.preventDefault();
      this.beginVisualDragAt("move", "se", start.startX, start.startY);
    }
    const drag = this.visualDrag;
    if (drag === null) return;
    const element = this.reattachSelected();
    if (element === null) return;
    event.preventDefault();
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.mode === "move") {
      let moveX = Math.round(dx);
      let moveY = Math.round(dy);
      const snapped = this.visualEditor?.snapElementDelta(moveX, moveY);
      if (snapped !== undefined) {
        moveX = snapped.dx;
        moveY = snapped.dy;
      }
      this.applyLiveTransform(
        composeTransform(
          {
            ...drag.transform,
            translateX: drag.transform.translateX + moveX,
            translateY: drag.transform.translateY + moveY,
          },
          drag.base,
        ),
      );
    } else if (drag.mode === "rotate") {
      if (drag.center === undefined || drag.startAngle === undefined) return;
      const angle = pointerAngleDeg(drag.center, { x: event.clientX, y: event.clientY });
      const delta = angleDeltaDeg(drag.startAngle, angle);
      let rotation = drag.transform.rotation + delta;
      rotation = event.shiftKey
        ? snapAngleDeg(rotation, 15)
        : Math.round(rotation * 10) / 10;
      this.applyLiveTransform(composeTransform({ ...drag.transform, rotation }, drag.base));
    } else {
      const handle = (
        ["n", "s", "e", "w", "ne", "nw", "se", "sw"].includes(drag.handle)
          ? drag.handle
          : "se"
      ) as ResizeHandle;
      const next = resizeRect(drag.rect, handle, dx, dy, { minSize: 12 });
      const movesX = handle.includes("e") || handle.includes("w");
      const movesY = handle.includes("n") || handle.includes("s");
      if (movesX) this.applyLiveStyle("width", `${Math.max(12, Math.round(next.width))}px`);
      if (movesY) this.applyLiveStyle("height", `${Math.max(12, Math.round(next.height))}px`);
      const shiftX = Math.round(next.x - drag.rect.x);
      const shiftY = Math.round(next.y - drag.rect.y);
      if (shiftX !== 0 || shiftY !== 0) {
        this.applyLiveTransform(
          composeTransform(
            {
              ...drag.transform,
              translateX: drag.transform.translateX + shiftX,
              translateY: drag.transform.translateY + shiftY,
            },
            drag.base,
          ),
        );
      }
    }
    this.positionSelectionBox(this.selected ?? element);
  }

  private onVisualUp(): void {
    const wasDragging = this.visualDrag !== null;
    this.pendingDrag = null;
    if (!wasDragging) return;
    this.visualDrag = null;
    this.selectionBox?.classList.remove("is-dragging");
    if (this.tab === "style" || this.tab === "design") this.renderTab();
  }

  private showHighlight(element: HTMLElement): void {
    if (this.highlight === null) return;
    const rect = element.getBoundingClientRect();
    const highlight = this.highlight;
    highlight.style.display = "block";
    highlight.style.left = `${rect.left}px`;
    highlight.style.top = `${rect.top}px`;
    highlight.style.width = `${Math.max(1, rect.width)}px`;
    highlight.style.height = `${Math.max(1, rect.height)}px`;
    const label = highlight.querySelector<HTMLElement>(".inspector-highlight-label");
    if (label !== null) label.textContent = describeElement(element);
  }

  private reposition(): void {
    if (!this.active || !this.inspecting) return;
    if (this.collapsed) this.applyCollapsedLayout();
    if (this.visualEditor?.isWorkspaceActive() === true) return;
    const element = this.reattachSelected();
    if (element !== null) {
      this.positionSelectionBox(element);
    }
  }

  private positionSelectionBox(element: HTMLElement): void {
    if (this.selectionBox === null) return;
    if (this.customSelectionActive) {
      this.selectionBox.style.display = "none";
      return;
    }
    const rect = element.getBoundingClientRect();
    const box = this.selectionBox;
    box.style.display = "block";
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = `${Math.max(1, rect.width)}px`;
    box.style.height = `${Math.max(1, rect.height)}px`;
    box.classList.toggle("is-near-top", rect.top < 46);
  }

  private select(element: HTMLElement): void {
    if (!element.isConnected) return;
    this.visualEditor?.onExternalElementSelected();
    if (element === this.selected) {
      if (!this.customSelectionActive) this.positionSelectionBox(element);
      return;
    }
    // Saving was per selected element, so moving to another element silently
    // dropped the previous element's color/style draft. Commit it first.
    if (this.selected !== null && this.dirty) this.save(true);
    if (this.selected !== null) liveTargets.delete(this.selected);
    this.selected = element;
    liveTargets.add(element);
    this.selector = buildSelector(element);
    this.original = baselineOf(element);
    this.loadDraft();
    this.dirty = false;
    this.textChanged = false;
    this.styleQuery = "";
    this.pendingDrag = null;
    this.positionSelectionBox(element);
    this.visualEditor?.refreshChrome();
    this.refreshPanel();
    this.statusText(this.t("Элемент выбран", "Element selected"));
  }

  private loadDraft(): void {
    this.draft = {
      style: {},
      addClasses: new Set(),
      removeClasses: new Set(),
      attrs: new Map(),
      text: undefined,
      hidden: false,
    };
    const rule = findRule(readInspectorState(), this.selector);
    if (rule !== undefined) {
      for (const [property, value] of Object.entries(rule.style ?? {})) {
        this.draft.style[property] = value;
        this.applyStyleToDom(property, value);
      }
      for (const name of rule.classes?.add ?? []) this.draft.addClasses.add(name);
      for (const name of rule.classes?.remove ?? []) this.draft.removeClasses.add(name);
      for (const [name, value] of Object.entries(rule.attrs ?? {})) this.draft.attrs.set(name, value);
      if (rule.text !== undefined) this.draft.text = rule.text;
      this.draft.hidden = rule.hidden === true;
    }
  }

  private requireSelected(): HTMLElement | null {
    if (this.selected === null) {
      this.say(this.t("Сначала выберите элемент", "Select an element first"));
      return null;
    }
    if (!this.selected.isConnected) {
      const restored = this.reattachSelected();
      if (restored !== null) return restored;
      liveTargets.delete(this.selected);
      this.selected = null;
      this.selector = "";
      this.original = null;
      this.refreshPanel();
      this.say(this.t("Элемент исчез после перерисовки", "The element was detached by a re-render"));
      return null;
    }
    return this.selected;
  }

  /**
   * A shell re-render replaces whole subtrees (the clock and panel refresh
   * often). Keep the selection alive by resolving the same stable selector in
   * the fresh DOM and restoring the unsaved draft on top of it.
   */
  private reattachSelected(): HTMLElement | null {
    if (this.selected !== null && this.selected.isConnected) return this.selected;
    if (this.selector === "") return null;
    let found: Element | null = null;
    try {
      found = document.querySelector(this.selector);
    } catch {
      return null;
    }
    if (!(found instanceof HTMLElement) || !found.isConnected) return null;
    if (this.selected !== null) liveTargets.delete(this.selected);
    this.selected = found;
    liveTargets.add(found);
    this.original = baselineOf(found);
    this.applyDraftToElement(found);
    this.positionSelectionBox(found);
    this.statusText(
      this.t("Элемент восстановлен после перерисовки", "Element restored after a re-render"),
    );
    return found;
  }

  private applyDraftToElement(element: HTMLElement): void {
    for (const [property, value] of Object.entries(this.draft.style)) {
      if (!CSS_PROPERTY.test(property)) continue;
      try {
        element.style.setProperty(property, value, "important");
      } catch {
        // A draft property the browser no longer accepts is skipped.
      }
    }
    for (const name of this.draft.removeClasses) element.classList.remove(name);
    for (const name of this.draft.addClasses) element.classList.add(name);
    for (const [name, value] of this.draft.attrs) {
      if (!SAFE_ATTR.test(name)) continue;
      if (value === null) {
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, value);
        if (name === "value" && element instanceof HTMLInputElement) element.value = value;
        if (name === "value" && element instanceof HTMLTextAreaElement) element.value = value;
      }
    }
    if (this.draft.text !== undefined) {
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        if (element.value !== this.draft.text) element.value = this.draft.text;
      } else if (element.textContent !== this.draft.text) {
        element.textContent = this.draft.text;
      }
    }
  }

  private statusText(message: string): void {
    if (this.status !== null) this.status.textContent = message;
  }

  private markDirty(): void {
    this.dirty = true;
    if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
    if (this.status !== null) this.status.textContent = this.t("Несохранённые изменения", "Unsaved changes");
  }

  private markSaved(): void {
    this.dirty = false;
    if (this.status !== null) this.status.textContent = this.t("Сохранено", "Saved");
  }

  private switchTab(tab: InspectorTab): void {
    this.tab = tab;
    for (const [id, button] of this.tabButtons) {
      button.classList.toggle("active", id === tab);
      button.setAttribute("aria-selected", id === tab ? "true" : "false");
    }
    this.syncSelectionBoxMode();
    this.renderTab();
  }

  private refreshPanel(): void {
    if (this.panel === null) return;
    const bar = this.panel.querySelector<HTMLElement>('[data-role="selector"]');
    if (bar !== null) {
      replace(bar, ...this.selectorBar());
    }
    if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
    this.syncResetButton();
    this.renderTab();
  }

  private selectorBar(): HTMLElement[] {
    const layerLabel = this.visualEditor?.selectionLabel() ?? null;
    if (layerLabel !== null) {
      return [
        h(
          "div",
          { class: "inspector-selector-row" },
          h("code", { class: "inspector-selector", text: layerLabel }),
          h("span", {
            class: "inspector-muted",
            text: this.t("Слой холста", "Canvas layer"),
          }),
        ),
      ];
    }
    if (this.selected === null) {
      return [h("span", { class: "inspector-muted", text: this.t("Элемент не выбран", "No element selected") })];
    }
    const code = h("code", { class: "inspector-selector", text: this.selector });
    const copy = h("button", {
      class: "inspector-mini-button",
      attrs: { title: this.t("Скопировать селектор", "Copy selector") },
      html: icon("paste", 13).innerHTML,
      on: {
        click: () => {
          void copyText(this.selector);
          this.say(this.t("Селектор скопирован", "Selector copied"));
        },
      },
    });
    const parent = this.selectableParent(this.selected);
    const parentButton = h("button", {
      class: "inspector-selector-action",
      text: this.t("Родитель", "Parent"),
      attrs: {
        title:
          parent === null
            ? this.t("У элемента нет доступного родителя", "The element has no selectable parent")
            : this.t("Выбрать родителя", "Select the parent"),
        disabled: parent === null ? "true" : undefined,
      },
      on: { click: () => this.selectParent() },
    }) as HTMLButtonElement;
    const hidden = this.draft.hidden;
    const hideButton = h("button", {
      class: `inspector-selector-action ${hidden ? "is-active" : ""}`,
      text: hidden ? this.t("Показать", "Show") : this.t("Скрыть", "Hide"),
      attrs: {
        title: hidden
          ? this.t("Показать элемент", "Show the element")
          : this.t("Скрыть элемент", "Hide the element"),
        "aria-pressed": hidden ? "true" : "false",
      },
      on: { click: () => this.toggleHidden(!hidden) },
    }) as HTMLButtonElement;
    const row = h(
      "div",
      { class: "inspector-selector-row" },
      code,
      parentButton,
      hideButton,
      copy,
    );
    const crumbs = h("div", { class: "inspector-breadcrumbs" });
    const chain: HTMLElement[] = [];
    let current: HTMLElement | null = this.selected;
    while (current !== null && current !== document.documentElement) {
      chain.unshift(current);
      current = current.parentElement;
    }
    for (const [index, ancestor] of chain.entries()) {
      if (index > 0) crumbs.append(h("span", { class: "inspector-crumb-sep", text: "›" }));
      crumbs.append(
        h("button", {
          class: `inspector-crumb ${ancestor === this.selected ? "active" : ""}`,
          text: describeElement(ancestor),
          on: {
            click: () => {
              this.select(ancestor);
            },
          },
        }),
      );
    }
    return [row, crumbs];
  }

  private selectableParent(element: HTMLElement): HTMLElement | null {
    const parent = element.parentElement;
    if (parent === null) return null;
    if (parent === document.body || parent === document.documentElement) return null;
    if (parent === this.host) return null;
    if (parent.closest(PANEL_SELECTOR) !== null) return null;
    if (parent.closest(IGNORED) !== null) return null;
    return parent;
  }

  private selectParent(): void {
    const element = this.requireSelected();
    if (element === null) return;
    const parent = this.selectableParent(element);
    if (parent === null) {
      this.say(this.t("Родитель недоступен", "No selectable parent"));
      return;
    }
    this.select(parent);
  }

  private renderTab(): void {
    const body = this.panelBody;
    if (body === null) return;
    if (this.selected !== null && !this.selected.isConnected) {
      if (this.reattachSelected() === null) {
        liveTargets.delete(this.selected);
        this.selected = null;
        this.selector = "";
        this.original = null;
        this.statusText(this.t("Элемент отсоединён", "Element detached"));
      }
    }
    this.syncResetButton();
    if (this.tab === "design") {
      if (this.visualEditor !== null) {
        replace(body, this.visualEditor.renderDesignTab());
      } else {
        replace(
          body,
          h("p", {
            class: "inspector-empty-line",
            text: this.t("Визуальный редактор недоступен", "The visual editor is unavailable"),
          }),
        );
      }
      return;
    }
    if (this.tab === "tree") {
      replace(body, this.treeTab());
      return;
    }
    if (this.selected === null) {
      replace(
        body,
        h(
          "div",
          { class: "inspector-empty" },
          icon("pointer", 28),
          h("b", { text: this.t("Наведите на элемент", "Hover over an element") }),
          h("span", {
            text: this.t(
              "Щёлкните, чтобы выбрать. Действие элемента не сработает.",
              "Click to select. The element's action will not run.",
            ),
          }),
          h("span", {
            text: this.t(
              "Панель игнорируется. Esc выходит из режима.",
              "The panel is ignored. Esc exits edit mode.",
            ),
          }),
        ),
      );
      return;
    }
    switch (this.tab) {
      case "style":
        replace(body, this.styleTab(this.selected));
        break;
      case "element":
        replace(body, this.elementTab(this.selected));
        break;
      case "events":
        replace(body, this.eventsTab(this.selected));
        break;
      case "text":
        replace(body, this.textTab(this.selected));
        break;
    }
  }

  private pushUndo(replaced = false): void {
    const element = this.reattachSelected();
    if (element === null) return;
    const attrs = cloneAttrs(element);
    const value =
      element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
        ? element.value
        : "";
    const last = this.undoStack[this.undoStack.length - 1];
    if (
      replaced !== true &&
      last !== undefined &&
      last.selector === this.selector &&
      last.style === element.style.cssText &&
      last.className === element.className &&
      JSON.stringify(last.attrs) === JSON.stringify(attrs) &&
      last.html === element.innerHTML &&
      last.value === value
    ) {
      return;
    }
    this.undoStack.push({
      selector: this.selector,
      style: element.style.cssText,
      className: element.className,
      attrs,
      text: element.textContent ?? "",
      html: element.innerHTML,
      outerHtml: element.outerHTML,
      value,
      replaced,
    });
    if (this.undoStack.length > 60) this.undoStack.shift();
    if (this.undoButton !== null) this.undoButton.disabled = false;
  }

  private undo(): void {
    const snapshot = this.undoStack.pop();
    if (snapshot === undefined) return;
    if (snapshot.replaced === true) {
      const selector = snapshot.replacementSelector ?? "";
      let target: HTMLElement | null = null;
      if (selector !== "" && this.selector === selector && this.selected !== null) {
        target = this.selected;
      } else if (selector !== "") {
        try {
          const found = document.querySelector(selector);
          target = found instanceof HTMLElement ? found : null;
        } catch {
          target = null;
        }
      }
      if (target === null || !target.isConnected) {
        this.say(this.t("Нечего отменять: элемент не найден", "Nothing to undo: element not found"));
        if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
        return;
      }
      const template = document.createElement("template");
      template.innerHTML = snapshot.outerHtml;
      const restored = template.content.firstElementChild;
      if (!(restored instanceof HTMLElement)) {
        this.say(this.t("Не удалось восстановить элемент", "Could not restore the element"));
        return;
      }
      liveTargets.delete(target);
      target.replaceWith(restored);
      this.selected = restored;
      liveTargets.add(restored);
      this.selector = snapshot.selector;
      this.original = baselineOf(restored);
      this.loadDraft();
      this.dirty = true;
      if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
      this.positionSelectionBox(restored);
      this.refreshPanel();
      this.say(this.t("Действие отменено", "Undone"));
      return;
    }
    let element: HTMLElement | null = null;
    if (this.selected !== null && this.selector === snapshot.selector) {
      element = this.reattachSelected();
    }
    if (element === null) {
      try {
        const found = document.querySelector(snapshot.selector);
        element = found instanceof HTMLElement ? found : null;
      } catch {
        element = null;
      }
    }
    if (element === null) {
      this.say(this.t("Нечего отменять: элемент не найден", "Nothing to undo: element not found"));
      if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
      return;
    }
    if (element.innerHTML !== snapshot.html) element.innerHTML = snapshot.html;
    element.style.cssText = snapshot.style;
    element.className = snapshot.className;
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name === "class" || attribute.name === "style") continue;
      element.removeAttribute(attribute.name);
    }
    for (const [name, value] of snapshot.attrs) {
      if (name === "class" || name === "style") continue;
      element.setAttribute(name, value);
    }
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      if (element.value !== snapshot.value) element.value = snapshot.value;
    }
    if (this.selected !== null && this.selected !== element) liveTargets.delete(this.selected);
    this.selected = element;
    liveTargets.add(element);
    this.selector = snapshot.selector;
    this.original = baselineOf(element);
    this.loadDraft();
    this.dirty = true;
    if (this.undoButton !== null) this.undoButton.disabled = this.undoStack.length === 0;
    this.positionSelectionBox(element);
    this.refreshPanel();
    this.say(this.t("Действие отменено", "Undone"));
  }

  private applyStyleToDom(property: string, value: string): boolean {
    if (!CSS_PROPERTY.test(property)) return false;
    const element = this.reattachSelected();
    if (element === null) return false;
    try {
      if (value.trim() === "") element.style.removeProperty(property);
      else element.style.setProperty(property, value, "important");
      return true;
    } catch {
      return false;
    }
  }

  private setStyle(property: string, value: string): void {
    if (!CSS_PROPERTY.test(property)) {
      this.say(this.t("Недопустимое CSS-свойство", "Invalid CSS property"));
      return;
    }
    if (value.trim() === "") {
      delete this.draft.style[property];
      this.applyStyleToDom(property, "");
    } else {
      this.draft.style[property] = value;
      if (!this.applyStyleToDom(property, value)) {
        this.say(this.t("Браузер отклонил значение", "The browser rejected the value"));
        return;
      }
    }
    this.markDirty();
  }

  private cssSnippet(): string {
    const declarations: string[] = [];
    const seen = new Set<string>();
    const add = (property: string, value: string): void => {
      if (!CSS_PROPERTY.test(property) || value.trim() === "" || seen.has(property)) return;
      seen.add(property);
      declarations.push(`${property}: ${value}`);
    };
    if (this.draft.hidden) {
      declarations.push("display: none");
      seen.add("display");
    }
    for (const [property, value] of Object.entries(this.draft.style)) add(property, value);
    const element = this.selected;
    if (element !== null) {
      // The Style tab applies drafts and persisted values inline, so the
      // element's inline style is the rest of the visible panel state.
      for (let index = 0; index < element.style.length; index += 1) {
        const property = element.style.item(index);
        add(property, element.style.getPropertyValue(property));
      }
    }
    if (declarations.length === 0) return "";
    return `${this.selector} { ${declarations.join("; ")}; }`;
  }

  private copyCss(): void {
    const element = this.requireSelected();
    if (element === null) return;
    const snippet = this.cssSnippet();
    if (snippet === "") {
      this.say(this.t("В стилях нет объявлений для копирования", "No style declarations to copy"));
      return;
    }
    void copyText(snippet);
    this.say(this.t("CSS скопирован", "CSS copied"));
  }

  private saveAsPart(): void {
    const element = this.requireSelected();
    if (element === null) return;
    this.save();
    const state = readInspectorState();
    const roots = [".dock", ".panel", ".window", ".launcher-window", ".desktop"] as const;
    const rootSelector =
      roots.find((selector) => element.closest(selector) !== null) ?? ".desktop";
    const collected = collectPartRules(element, rootSelector, state);
    if (Object.keys(collected.rules).length === 0) {
      this.say(
        this.t(
          "Сначала измените элемент и нажмите «Сохранить»",
          "Edit the element and press Save first",
        ),
      );
      return;
    }
    const labels: Record<string, [string, string]> = {
      panel: ["панель", "panel"],
      dock: ["док", "dock"],
      window: ["окно", "window"],
      launcher: ["меню", "launcher"],
      desktop: ["рабочий стол", "desktop"],
      element: ["элемент", "element"],
    };
    const label = labels[collected.kind] ?? ["элемент", "element"];
    const suggested = `${this.t(label[0] ?? "элемент", label[1] ?? "element")} ${new Date().toLocaleDateString()}`;
    const name = window.prompt(
      this.t("Название сохранённой части", "Saved part name"),
      suggested,
    );
    if (name === null || name.trim() === "") return;
    const part = saveDesignPart(name, collected.kind, collected.rules);
    this.say(
      part === undefined
        ? this.t("Не удалось сохранить часть", "Could not save the part")
        : this.t(`Сохранено: ${part.name}`, `Saved: ${part.name}`),
    );
  }

  private treeTab(): HTMLElement {
    const root =
      this.host.closest<HTMLElement>(".desktop") ??
      document.querySelector<HTMLElement>(".desktop") ??
      document.body;
    const wrap = h("div", { class: "inspector-tab-pane inspector-tree-pane" });
    const resetAll = h("button", {
      class: "inspector-text-button danger",
      text: this.t("Сбросить все правки", "Reset all edits"),
      attrs: { title: this.t("Удалить все сохранённые правила текущего дизайна", "Remove every saved rule for this design") },
      on: {
        click: () => {
          const state = readInspectorState();
          if (Object.keys(state.rules).length === 0) return;
          if (!window.confirm(this.t("Удалить все правки инспектора?", "Remove all inspector edits?"))) return;
          for (const selector of Object.keys(state.rules)) {
            try {
              for (const node of document.querySelectorAll(selector)) {
                if (node instanceof HTMLElement) restoreAppliedBaseline(node);
              }
            } catch {
              // The rule may target a subtree that is already gone.
            }
          }
          writeInspectorState({ version: 1, rules: {} });
          applyInspectorStyles({ version: 1, rules: {} });
          this.draft = {
            style: {},
            addClasses: new Set(),
            removeClasses: new Set(),
            attrs: new Map(),
            text: undefined,
            hidden: false,
          };
          const element = this.reattachSelected();
          if (element !== null && !appliedBaselines.has(element) && this.original !== null) {
            element.innerHTML = this.original.html;
            element.style.cssText = this.original.style;
            element.className = this.original.className;
            for (const attribute of Array.from(element.attributes)) {
              if (attribute.name === "class" || attribute.name === "style") continue;
              element.removeAttribute(attribute.name);
            }
            for (const [name, value] of this.original.attrs) {
              if (name === "class" || name === "style") continue;
              element.setAttribute(name, value);
            }
          }
          this.refreshPanel();
          this.say(this.t("Все правки инспектора сброшены", "All inspector edits reset"));
        },
      },
    });
    wrap.append(
      h(
        "div",
        { class: "inspector-toolbar" },
        h("span", { class: "inspector-toolbar-title", text: this.t("Дерево DOM", "DOM tree") }),
        h("span", { class: "inspector-toolbar-actions" }, resetAll),
      ),
      h("p", {
        class: "inspector-note",
        text: this.t(
          "Щёлкните узел, чтобы выбрать элемент. Стрелка раскрывает дочерние элементы.",
          "Click a node to select it. The arrow expands its children.",
        ),
      }),
    );
    const tree = h("div", { class: "inspector-tree" });
    const skipOwnNode = (child: Element): boolean =>
      child.closest(
        ".inspector-layer-host, .inspector-editor-workspace, .inspector-editor-overlay, .inspector-selection-box, .inspector-highlight, .inspector-hintbar, [data-inspector-ui]",
      ) !== null;
    const build = (element: HTMLElement, depth: number): HTMLElement => {
      const row = h("div", {
        class: `inspector-tree-row ${this.selected === element ? "selected" : ""}`,
        style: { paddingLeft: `${4 + depth * 12}px` },
      });
      const hasChildren = [...element.children].some(
        (child) =>
          child instanceof HTMLElement &&
          !child.matches(IGNORED) &&
          child.closest(PANEL_SELECTOR) === null &&
          !skipOwnNode(child),
      );
      const childrenBox = h("div", { class: "inspector-tree-children" });
      let loaded = false;
      const toggle = hasChildren
        ? h("button", {
            class: "inspector-tree-toggle",
            text: "▸",
            attrs: { type: "button", "aria-label": this.t("Раскрыть", "Expand") },
            on: {
              click: (event: MouseEvent) => {
                event.preventDefault();
                event.stopPropagation();
                if (!loaded) {
                  loaded = true;
                  let count = 0;
                  for (const child of element.children) {
                    if (count >= 240) break;
                    if (!(child instanceof HTMLElement)) continue;
                    if (child.matches(IGNORED)) continue;
                    if (child.closest(PANEL_SELECTOR) !== null) continue;
                    if (skipOwnNode(child)) continue;
                    childrenBox.append(build(child, depth + 1));
                    count += 1;
                  }
                  if (element.children.length > count) {
                    childrenBox.append(
                      h("span", {
                        class: "inspector-tree-more",
                        text: this.t(`… ещё ${element.children.length - count}`, `… ${element.children.length - count} more`),
                      }),
                    );
                  }
                }
                const open = childrenBox.hidden;
                childrenBox.hidden = !open;
                toggle.textContent = open ? "▾" : "▸";
              },
            },
          })
        : h("span", { class: "inspector-tree-toggle is-leaf", text: "·" });
      const name = describeElement(element);
      const label = h("code", { class: "inspector-tree-label", text: name });
      row.append(toggle, label);
      row.addEventListener("click", () => this.select(element));
      childrenBox.hidden = true;
      const node = h("div", { class: "inspector-tree-node" }, row, childrenBox);
      if (depth === 0 || element.contains(this.selected)) {
        toggle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }
      return node;
    };
    tree.append(build(root, 0));
    wrap.append(tree);
    return wrap;
  }

  private styleTab(element: HTMLElement): HTMLElement {
    const wrap = h("div", { class: "inspector-tab-pane inspector-style-pane" });
    const search = h("input", {
      class: "inspector-input",
      attrs: {
        type: "search",
        placeholder: this.t("Поиск свойств…", "Filter properties…"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    search.value = this.styleQuery;
    const groups = h("div", { class: "inspector-groups" });
    const draw = (): void => {
      const query = this.styleQuery.trim().toLowerCase();
      const fragment: HTMLElement[] = [];
      for (const group of STYLE_GROUPS) {
        const properties = group.properties.filter((property) => {
          if (query === "") return true;
          const value = styleValue(element, property);
          return property.includes(query) || value.toLowerCase().includes(query);
        });
        if (properties.length === 0) continue;
        const details = h(
          "details",
          { class: "inspector-group", attrs: { open: "true" } },
          h(
            "summary",
            {},
            h("span", { text: this.t(group.ru, group.en) }),
            h("code", { text: String(properties.length) }),
          ),
        ) as HTMLDetailsElement;
        const rows = h("div", { class: "inspector-property-list" });
        for (const property of properties) {
          rows.append(this.propertyRow(element, property));
        }
        details.append(rows);
        fragment.push(details);
      }
      const extra = this.customDeclarationRows(element);
      if (extra.length > 0) {
        const details = h(
          "details",
          { class: "inspector-group", attrs: { open: "true" } },
          h(
            "summary",
            {},
            h("span", { text: this.t("Свои объявления", "Custom declarations") }),
            h("code", { text: String(extra.length) }),
          ),
          h("div", { class: "inspector-property-list" }, ...extra),
        ) as HTMLDetailsElement;
        fragment.push(details);
      }
      if (fragment.length === 0) {
        fragment.push(h("p", { class: "inspector-empty-line", text: this.t("Совпадений нет", "No matches") }));
      }
      replace(groups, ...fragment);
    };
    search.addEventListener("input", () => {
      this.styleQuery = search.value;
      draw();
    });

    const propertyInput = h("input", {
      class: "inspector-input inspector-input-mono",
      attrs: { placeholder: "property", spellcheck: "false" },
    }) as HTMLInputElement;
    const valueInput = h("input", {
      class: "inspector-input inspector-input-mono",
      attrs: { placeholder: "value", spellcheck: "false" },
    }) as HTMLInputElement;
    const add = h("button", {
      class: "inspector-mini-button",
      attrs: { title: this.t("Добавить объявление", "Add declaration") },
      html: icon("plus", 13).innerHTML,
      on: {
        click: () => {
          const property = propertyInput.value.trim();
          const value = valueInput.value.trim();
          if (!CSS_PROPERTY.test(property) || value === "") return;
          this.pushUndo();
          this.setStyle(property, value);
          propertyInput.value = "";
          valueInput.value = "";
          draw();
        },
      },
    });
    const addRow = h(
      "div",
      { class: "inspector-add-row" },
      propertyInput,
      valueInput,
      add,
    );
    const reset = h("button", {
      class: "inspector-text-button",
      text: this.t("Сбросить элемент", "Reset element"),
      on: { click: () => this.resetElement() },
    });
    const copyCss = h("button", {
      class: "inspector-text-button",
      text: this.t("Копировать CSS", "Copy CSS"),
      attrs: { title: this.t("Скопировать правило из стилей панели", "Copy a rule from the panel state") },
      on: { click: () => this.copyCss() },
    });
    const visual = h("button", {
      class: `inspector-text-button ${this.visualMode ? "is-active" : ""}`,
      text: this.visualMode ? this.t("Мышь: вкл", "Mouse: on") : this.t("Мышь: выкл", "Mouse: off"),
      attrs: { title: this.t("Двигать и растягивать элемент мышью", "Move and resize the element with the mouse") },
      on: { click: () => this.toggleVisualMode() },
    }) as HTMLButtonElement;
    this.visualButton = visual;
    const savePart = h("button", {
      class: "inspector-text-button",
      text: this.t("Сохранить часть", "Save part"),
      attrs: {
        title: this.t(
          "Сохранить панель, док, окно или меню как отдельный элемент",
          "Save the panel, dock, window or menu as a reusable part",
        ),
      },
      on: { click: () => this.saveAsPart() },
    });
    const presetName = h("input", {
      class: "inspector-input",
      attrs: {
        type: "text",
        placeholder: this.t("Название пресета…", "Preset name…"),
        maxlength: "60",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const savePreset = h("button", {
      class: "inspector-text-button",
      text: this.t("Сохранить пресет", "Save preset"),
      attrs: {
        title: this.t(
          "Сохранить текущие цвета и стили как пользовательский пресет",
          "Save the current colors and styles as a user preset",
        ),
      },
      on: { click: () => this.savePreset(presetName.value) },
    });
    const presetList = h("div", { class: "inspector-preset-list" });
    const presets = readInspectorPresets();
    if (presets.length === 0) {
      presetList.append(
        h("span", {
          class: "inspector-muted",
          text: this.t("Пользовательских пресетов пока нет", "No user presets yet"),
        }),
      );
    }
    for (const preset of presets) {
      const apply = h("button", {
        class: "inspector-text-button inspector-preset-apply",
        text: preset.name,
        attrs: { title: this.t("Применить пресет", "Apply preset") },
        on: { click: () => this.applyPreset(preset) },
      });
      const remove = h("button", {
        class: "inspector-mini-button inspector-preset-remove",
        text: "×",
        attrs: { title: this.t("Удалить пресет", "Delete preset"), "aria-label": this.t("Удалить пресет", "Delete preset") },
        on: { click: () => this.deletePreset(preset) },
      });
      presetList.append(h("div", { class: "inspector-preset-row" }, apply, remove));
    }
    wrap.append(
      h(
        "div",
        { class: "inspector-toolbar" },
        h("span", { class: "inspector-toolbar-title", text: this.t("Вычисленные стили", "Computed style") }),
        h("span", { class: "inspector-toolbar-actions" }, visual, savePart, copyCss, reset),
      ),
      h(
        "div",
        { class: "inspector-preset-section" },
        h("div", {
          class: "inspector-preset-heading",
          text: this.t("Мои пресеты", "My presets"),
        }),
        h("div", { class: "inspector-preset-save" }, presetName, savePreset),
        presetList,
      ),
      search,
      addRow,
      groups,
      h(
        "p",
        { class: "inspector-note" },
        this.t(
          "Изменения применяются сразу. «Сохранить» записывает их в localStorage.",
          "Changes apply live. Save writes them to localStorage.",
        ),
      ),
    );
    draw();
    return wrap;
  }

  private propertyRow(element: HTMLElement, property: string): HTMLElement {
    const overridden =
      Object.prototype.hasOwnProperty.call(this.draft.style, property) ||
      element.style.getPropertyValue(property) !== "";
    const input = h("input", {
      class: "inspector-value",
      attrs: { spellcheck: "false", "aria-label": property },
    }) as HTMLInputElement;
    input.value = this.draft.style[property] ?? styleValue(element, property);
    input.addEventListener("focus", () => this.pushUndo());
    input.addEventListener("input", () => {
      this.setStyle(property, input.value);
    });
    const remove = h("button", {
      class: "inspector-property-remove",
      attrs: { title: this.t("Убрать объявление", "Remove declaration") },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
      on: {
        click: () => {
          this.pushUndo();
          delete this.draft.style[property];
          this.applyStyleToDom(property, "");
          this.markDirty();
          this.renderTab();
        },
      },
    });
    if (!overridden) remove.classList.add("is-muted");
    const colorValue = isColorProperty(property)
      ? colorToHex(this.draft.style[property] ?? styleValue(element, property))
      : null;
    const color =
      colorValue === null
        ? null
        : h("input", {
            class: "inspector-color-input",
            attrs: {
              type: "color",
              value: colorValue,
              title: this.t("Выбрать цвет", "Pick a color"),
              "aria-label": this.t("Цвет", "Color"),
            },
            on: {
              input: (event: Event) => {
                this.setStyle(property, (event.target as HTMLInputElement).value);
              },
            },
          });
    return h(
      "label",
      { class: `inspector-property ${overridden ? "is-set" : ""}` },
      h("code", { class: "inspector-property-name", text: property }),
      input,
      color,
      remove,
    );
  }

  private customDeclarationRows(element: HTMLElement): HTMLElement[] {
    const rows: HTMLElement[] = [];
    const seen = new Set<string>();
    for (const property of Object.keys(this.draft.style)) {
      if (seen.has(property)) continue;
      seen.add(property);
      if (STYLE_GROUPS.some((group) => group.properties.includes(property))) continue;
      rows.push(this.propertyRow(element, property));
    }
    for (let index = 0; index < element.style.length; index += 1) {
      const property = element.style.item(index);
      if (property === "" || seen.has(property)) continue;
      seen.add(property);
      if (STYLE_GROUPS.some((group) => group.properties.includes(property))) continue;
      rows.push(this.propertyRow(element, property));
    }
    return rows;
  }

  private elementTab(element: HTMLElement): HTMLElement {
    const wrap = h("div", { class: "inspector-tab-pane" });
    const hidden = this.draft.hidden;
    wrap.append(
      h(
        "div",
        { class: "inspector-toolbar" },
        h("span", { class: "inspector-toolbar-title", text: this.t("Элемент", "Element") }),
        h(
          "button",
          {
            class: `inspector-text-button ${hidden ? "danger" : ""}`,
            text: hidden ? this.t("Показать", "Show") : this.t("Скрыть", "Hide"),
            on: { click: () => this.toggleHidden(!hidden) },
          },
        ),
      ),
      h(
        "div",
        { class: "inspector-meta-grid" },
        this.metaItem(this.t("Тег", "Tag"), tagName(element)),
        this.metaItem("ID", element.id === "" ? "—" : element.id),
        this.metaItem(
          this.t("Размер", "Size"),
          `${Math.round(element.getBoundingClientRect().width)} × ${Math.round(element.getBoundingClientRect().height)}`,
        ),
        this.metaItem(
          this.t("Позиция", "Position"),
          `${Math.round(element.getBoundingClientRect().left)}, ${Math.round(element.getBoundingClientRect().top)}`,
        ),
      ),
    );

    const classes = h("div", { class: "inspector-chip-list" });
    const classList = validClasses(element);
    if (classList.length === 0) {
      classes.append(h("span", { class: "inspector-muted", text: this.t("Без классов", "No classes") }));
    }
    for (const name of classList) {
      classes.append(
        h(
          "span",
          { class: "inspector-chip" },
          h("code", { text: name }),
          h("button", {
            class: "inspector-chip-remove",
            attrs: { title: this.t("Убрать класс", "Remove class"), "aria-label": this.t("Убрать класс", "Remove class") },
            html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
            on: { click: () => this.removeClass(name) },
          }),
        ),
      );
    }
    const classInput = h("input", {
      class: "inspector-input inspector-input-mono",
      attrs: { placeholder: this.t("новый-класс", "new-class"), spellcheck: "false" },
    }) as HTMLInputElement;
    classInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.addClass(classInput.value);
      }
    });
    const classAdd = h("button", {
      class: "inspector-mini-button",
      attrs: { title: this.t("Добавить класс", "Add class") },
      html: icon("plus", 13).innerHTML,
      on: { click: () => this.addClass(classInput.value) },
    });
    wrap.append(
      h(
        "section",
        { class: "inspector-section" },
        h("h3", { text: this.t("Классы", "Classes") }),
        classes,
        h("div", { class: "inspector-add-row" }, classInput, classAdd),
      ),
    );

    const attrs = h("div", { class: "inspector-attr-list" });
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name === "class" || attribute.name === "style") continue;
      const safe = SAFE_ATTR.test(attribute.name);
      const input = h("input", {
        class: "inspector-value",
        attrs: {
          value: attribute.value,
          spellcheck: "false",
          readonly: !safe ? "true" : undefined,
          title: !safe ? this.t("Редактируются только data-*, aria-* и title", "Only data-*, aria-* and title are editable") : undefined,
        },
      }) as HTMLInputElement;
      input.addEventListener("change", () => {
        if (!safe) return;
        this.setAttribute(attribute.name, input.value);
        this.renderTab();
      });
      const remove = h("button", {
        class: "inspector-property-remove",
        attrs: { title: this.t("Удалить атрибут", "Delete attribute"), disabled: !safe ? "true" : undefined },
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6"/></svg>',
        on: {
          click: () => {
            if (!safe) return;
            this.deleteAttribute(attribute.name);
            this.renderTab();
          },
        },
      }) as HTMLButtonElement;
      attrs.append(
        h(
          "div",
          { class: `inspector-attr-row ${safe ? "" : "is-locked"}` },
          h("code", { class: "inspector-attr-name", text: attribute.name }),
          input,
          remove,
        ),
      );
    }
    if (attrs.childElementCount === 0) {
      attrs.append(h("p", { class: "inspector-empty-line", text: this.t("Нет атрибутов", "No attributes") }));
    }
    const attrName = h("input", {
      class: "inspector-input inspector-input-mono",
      attrs: { placeholder: "data-* / aria-* / title", spellcheck: "false" },
    }) as HTMLInputElement;
    const attrValue = h("input", {
      class: "inspector-input inspector-input-mono",
      attrs: { placeholder: "value", spellcheck: "false" },
    }) as HTMLInputElement;
    const attrAdd = h("button", {
      class: "inspector-mini-button",
      attrs: { title: this.t("Добавить атрибут", "Add attribute") },
      html: icon("plus", 13).innerHTML,
      on: {
        click: () => {
          const name = attrName.value.trim().toLowerCase();
          if (!SAFE_ATTR.test(name)) {
            this.say(this.t("Можно менять data-*, aria-* и title", "Only data-*, aria-* and title are editable"));
            return;
          }
          this.setAttribute(name, attrValue.value);
          attrName.value = "";
          attrValue.value = "";
          this.renderTab();
        },
      },
    });
    wrap.append(
      h(
        "section",
        { class: "inspector-section" },
        h("h3", { text: this.t("Атрибуты", "Attributes") }),
        attrs,
        h("div", { class: "inspector-add-row" }, attrName, attrValue, attrAdd),
        h("p", {
          class: "inspector-note",
          text: this.t(
            "Для безопасности сохраняются только data-*, aria-* и title/alt/placeholder/value.",
            "Only data-*, aria-* and title/alt/placeholder/value are persisted for safety.",
          ),
        }),
      ),
    );

    const outer = h("textarea", {
      class: "inspector-code",
      attrs: {
        rows: "8",
        spellcheck: "false",
        "aria-label": this.t("HTML выбранного элемента", "Selected element HTML"),
      },
    }) as HTMLTextAreaElement;
    outer.value = element.outerHTML.slice(0, HTML_LIMIT);
    const htmlCount = h("span", {
      class: "inspector-html-count",
      text: `${outer.value.length} / ${HTML_LIMIT}`,
    });
    outer.addEventListener("input", () => {
      htmlCount.textContent = `${outer.value.length} / ${HTML_LIMIT}`;
    });
    const applyHtml = h("button", {
      class: "inspector-text-button inspector-html-apply",
      text: this.t("Применить", "Apply"),
      attrs: { title: this.t("Заменить элемент этим HTML", "Replace the element with this HTML") },
      on: { click: () => this.applyHtml(outer.value) },
    });
    const resetHtml = h("button", {
      class: "inspector-text-button inspector-html-reset",
      text: this.t("Сброс HTML", "Reset HTML"),
      attrs: {
        title: this.t("Вернуть в редактор текущий HTML элемента", "Reload the element's current HTML into the editor"),
      },
      on: { click: () => this.resetHtml(outer, htmlCount) },
    });
    const copySelector = h("button", {
      class: "inspector-text-button",
      text: this.t("Копировать селектор", "Copy selector"),
      on: {
        click: () => {
          void copyText(this.selector);
          this.say(this.t("Селектор скопирован", "Selector copied"));
        },
      },
    });
    const copyHtml = h("button", {
      class: "inspector-text-button",
      text: this.t("Копировать HTML", "Copy HTML"),
      on: {
        click: () => {
          void copyText(outer.value);
          this.say(this.t("HTML скопирован", "HTML copied"));
        },
      },
    });
    wrap.append(
      h(
        "section",
        { class: "inspector-section" },
        h("div", { class: "inspector-section-head" }, h("h3", { text: "outerHTML" }), copySelector, copyHtml),
        outer,
        h(
          "div",
          { class: "inspector-html-actions" },
          applyHtml,
          resetHtml,
          h("span", { class: "inspector-spacer" }),
          htmlCount,
        ),
        h("p", {
          class: "inspector-note",
          text: this.t(
            "Нужен ровно один корневой элемент. Замена узла удаляет его обработчики событий. Лимит — 40 000 символов.",
            "Exactly one root element is required. Replacing the node drops its event listeners. Limit — 40,000 characters.",
          ),
        }),
      ),
    );
    return wrap;
  }

  private applyHtml(raw: string): void {
    const element = this.requireSelected();
    if (element === null) return;
    if (raw.trim() === "") {
      this.say(this.t("HTML пуст", "The HTML is empty"));
      return;
    }
    if (raw.length > HTML_LIMIT) {
      this.say(
        this.t(
          `HTML длиннее ${HTML_LIMIT} символов`,
          `The HTML is longer than ${HTML_LIMIT} characters`,
        ),
      );
      return;
    }
    const template = document.createElement("template");
    template.innerHTML = raw;
    const content = template.content;
    let replacement: Element | null = null;
    let extraRoot = false;
    for (const node of Array.from(content.childNodes)) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (replacement !== null) {
          extraRoot = true;
          break;
        }
        replacement = node as Element;
        continue;
      }
      if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "") {
        extraRoot = true;
        break;
      }
      if (node.nodeType !== Node.TEXT_NODE && node.nodeType !== Node.COMMENT_NODE) {
        extraRoot = true;
        break;
      }
    }
    if (replacement === null) {
      this.say(this.t("Нужен ровно один корневой элемент", "Exactly one root element is required"));
      return;
    }
    if (extraRoot) {
      this.say(this.t("Нужен ровно один корневой элемент", "Exactly one root element is required"));
      return;
    }
    if (!(replacement instanceof HTMLElement)) {
      this.say(this.t("Корневой элемент должен быть HTML-элементом", "The root element must be an HTML element"));
      return;
    }
    const parent = element.parentElement;
    if (parent === null) {
      this.say(this.t("У элемента нет родителя", "The element has no parent"));
      return;
    }
    this.pushUndo(true);
    liveTargets.delete(element);
    try {
      parent.replaceChild(replacement, element);
    } catch {
      liveTargets.add(element);
      this.say(this.t("Не удалось заменить элемент", "Could not replace the element"));
      return;
    }
    this.selected = replacement;
    liveTargets.add(replacement);
    this.selector = buildSelector(replacement);
    const snapshot = this.undoStack[this.undoStack.length - 1];
    if (snapshot !== undefined) snapshot.replacementSelector = this.selector;
    this.original = baselineOf(replacement);
    this.loadDraft();
    this.dirty = true;
    this.textChanged = false;
    if (this.undoButton !== null) this.undoButton.disabled = false;
    this.positionSelectionBox(replacement);
    this.refreshPanel();
    this.say(
      this.t(
        "HTML применён. Слушатели событий заменённого узла потеряны.",
        "HTML applied. Event listeners on the replaced node are lost.",
      ),
    );
  }

  private resetHtml(editor: HTMLTextAreaElement, count: HTMLElement): void {
    const element = this.requireSelected();
    if (element === null) return;
    editor.value = element.outerHTML.slice(0, HTML_LIMIT);
    count.textContent = `${editor.value.length} / ${HTML_LIMIT}`;
    this.say(this.t("Редактор HTML сброшен", "HTML editor reset"));
  }

  private metaItem(label: string, value: string): HTMLElement {
    return h(
      "div",
      { class: "inspector-meta" },
      h("span", { text: label }),
      h("code", { text: value }),
    );
  }

  private addClass(raw: string): void {
    const element = this.requireSelected();
    const name = raw.trim();
    if (element === null || name === "") return;
    if (!CLASS_NAME.test(name)) {
      this.say(this.t("Недопустимое имя класса", "Invalid class name"));
      return;
    }
    this.pushUndo();
    this.draft.removeClasses.delete(name);
    this.draft.addClasses.add(name);
    element.classList.add(name);
    this.markDirty();
    this.renderTab();
  }

  private removeClass(name: string): void {
    const element = this.requireSelected();
    if (element === null) return;
    this.pushUndo();
    this.draft.addClasses.delete(name);
    if (this.original?.className.split(/\s+/).includes(name) === true) {
      this.draft.removeClasses.add(name);
    }
    element.classList.remove(name);
    this.markDirty();
    this.renderTab();
  }

  private setAttribute(name: string, value: string): void {
    const element = this.requireSelected();
    if (element === null || !SAFE_ATTR.test(name)) return;
    this.pushUndo();
    element.setAttribute(name, value);
    if (name === "value" && element instanceof HTMLInputElement) element.value = value;
    if (name === "value" && element instanceof HTMLTextAreaElement) element.value = value;
    this.draft.attrs.set(name, value);
    this.markDirty();
  }

  private deleteAttribute(name: string): void {
    const element = this.requireSelected();
    if (element === null || !SAFE_ATTR.test(name)) return;
    this.pushUndo();
    element.removeAttribute(name);
    this.draft.attrs.set(name, null);
    this.markDirty();
  }

  private toggleHidden(next: boolean): void {
    const element = this.requireSelected();
    if (element === null) return;
    this.pushUndo();
    this.draft.hidden = next;
    const state = readInspectorState();
    const existing = state.rules[this.selector] ?? {};
    const merged: InspectorRule = {
      ...existing,
      ...(Object.keys(this.draft.style).length === 0 ? {} : { style: { ...this.draft.style } }),
      ...(this.draft.hidden ? { hidden: true } : {}),
    };
    if (!this.draft.hidden) delete merged.hidden;
    const preview: InspectorState = { version: 1, rules: { ...state.rules, [this.selector]: merged } };
    if (Object.keys(merged).length === 0) delete preview.rules[this.selector];
    applyInspectorStyles(preview);
    this.dirty = true;
    if (this.undoButton !== null) this.undoButton.disabled = false;
    this.say(next ? this.t("Элемент скрыт — нажмите «Сохранить»", "Element hidden — press Save") : this.t("Элемент показан — нажмите «Сохранить»", "Element shown — press Save"));
    this.refreshPanel();
  }

  private eventsTab(element: HTMLElement): HTMLElement {
    const wrap = h("div", { class: "inspector-tab-pane" });
    const records = listenersForElement(element, true);
    const inline = Array.from(element.attributes).filter((attribute) =>
      INLINE_HANDLER.test(attribute.name),
    );
    wrap.append(
      h(
        "div",
        { class: "inspector-toolbar" },
        h("span", { class: "inspector-toolbar-title", text: this.t("Обработчики событий", "Event handlers") }),
        h("code", { class: "inspector-count", text: String(records.length) }),
      ),
    );
    wrap.append(
      h("p", {
        class: "inspector-note",
        text: this.t(
          "Реестр слушателей включается до запуска оболочки. Показаны обработчики элемента, предков, document и window.",
          "The listener registry is installed before the shell boots. Listeners on the element, ancestors, document and window are shown.",
        ),
      }),
    );
    if (records.length === 0) {
      wrap.append(
        h("p", { class: "inspector-empty-line", text: this.t("Зарегистрированных слушателей нет", "No registered listeners") }),
      );
    }
    const list = h("div", { class: "inspector-event-list" });
    for (const record of records.slice(0, 180)) {
      list.append(this.eventRow(element, record));
    }
    if (records.length > 180) {
      list.append(
        h("p", {
          class: "inspector-note",
          text: this.t(`Показаны первые 180 из ${records.length}`, `Showing the first 180 of ${records.length}`),
        }),
      );
    }
    wrap.append(list);

    const inlineList = h("div", { class: "inspector-event-list" });
    if (inline.length === 0) {
      inlineList.append(
        h("p", { class: "inspector-empty-line", text: this.t("Встроенных on*-атрибутов нет", "No inline on* handlers") }),
      );
    }
    for (const attribute of inline) {
      inlineList.append(
        h(
          "div",
          { class: "inspector-event" },
          h("span", { class: "inspector-event-type", text: attribute.name }),
          h("span", { class: "inspector-event-target", text: "inline" }),
          h("pre", { class: "inspector-event-source", text: attribute.value.slice(0, 1200) }),
        ),
      );
    }
    wrap.append(
      h("section", { class: "inspector-section" }, h("h3", { text: this.t("Встроенные on*", "Inline on*") }), inlineList),
    );
    return wrap;
  }

  private eventRow(element: HTMLElement, record: ListenerRecord): HTMLElement {
    const relation = listenerTargetLabel(element, record.target);
    const label =
      relation === "element"
        ? this.t("этот элемент", "this element")
        : relation === "ancestor"
          ? this.t("предок", "ancestor")
          : relation;
    const flags = [
      record.capture ? "capture" : "",
      record.once ? "once" : "",
      record.passive === true ? "passive" : "",
    ].filter((flag) => flag !== "");
    const reveal = h("button", {
      class: "inspector-text-button",
      text: this.t("код", "source"),
      on: {
        click: () => {
          const source = row.querySelector<HTMLElement>(".inspector-event-source");
          if (source !== null) source.hidden = !source.hidden;
        },
      },
    });
    const row = h(
      "div",
      { class: "inspector-event" },
      h(
        "div",
        { class: "inspector-event-head" },
        h("span", { class: "inspector-event-type", text: record.type }),
        h("code", { class: "inspector-event-name", text: record.name }),
        h("span", { class: "inspector-event-target", text: label }),
        ...flags.map((flag) => h("span", { class: "inspector-event-flag", text: flag })),
        h("span", { class: "inspector-spacer" }),
        reveal,
      ),
      h("pre", { class: "inspector-event-source", attrs: { hidden: "true" }, text: record.source }),
    );
    return row;
  }

  private textTab(element: HTMLElement): HTMLElement {
    const wrap = h("div", { class: "inspector-tab-pane" });
    const editor = h("div", {
      class: "inspector-text-editor",
      attrs: { contenteditable: "true", spellcheck: "false", role: "textbox", "aria-multiline": "true" },
    }) as HTMLElement;
    const formControl = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
    editor.textContent = formControl
      ? (element as HTMLInputElement | HTMLTextAreaElement).value
      : element.textContent ?? "";
    editor.addEventListener("focus", () => this.pushUndo());
    editor.addEventListener("input", () => {
      const target = this.reattachSelected();
      if (target === null) return;
      const text = editor.textContent ?? "";
      if (formControl) {
        (target as HTMLInputElement | HTMLTextAreaElement).value = text;
      } else {
        target.textContent = text;
      }
      this.draft.text = text;
      this.textChanged = true;
      this.markDirty();
    });
    const saveText = h("button", {
      class: "inspector-text-button",
      text: this.t("Сохранить текст", "Save text"),
      on: { click: () => this.save() },
    });
    wrap.append(
      h(
        "div",
        { class: "inspector-toolbar" },
        h("span", { class: "inspector-toolbar-title", text: this.t("Текст", "Text") }),
        saveText,
      ),
      h("p", {
        class: "inspector-note",
        text: this.t(
          "Правки применяются сразу. Для контейнеров текст заменяет дочерние узлы; отмена восстановит HTML.",
          "Edits apply live. For containers, text replaces child nodes; Undo restores the HTML.",
        ),
      }),
      editor,
    );

    const fields: readonly [string, string][] = [
      ["title", this.t("title", "title")],
      ["alt", this.t("alt", "alt")],
      ["placeholder", this.t("placeholder", "placeholder")],
      ["value", this.t("value", "value")],
    ];
    const fieldList = h("div", { class: "inspector-field-list" });
    for (const [name, label] of fields) {
      const input = h("input", {
        class: "inspector-value",
        attrs: { value: element.getAttribute(name) ?? "", spellcheck: "false", placeholder: "—" },
      }) as HTMLInputElement;
      input.addEventListener("change", () => {
        this.setAttribute(name, input.value);
        this.markDirty();
      });
      fieldList.append(
        h("label", { class: "inspector-field" }, h("code", { text: label }), input),
      );
    }
    wrap.append(
      h("section", { class: "inspector-section" }, h("h3", { text: this.t("Атрибуты текста", "Text attributes") }), fieldList),
      h(
        "p",
        { class: "inspector-note" },
        this.t(
          "Двойной щелчок по тексту на странице не активируется в режиме редактирования — используйте эту панель.",
          "Double-clicking page text is intercepted in edit mode — use this panel.",
        ),
      ),
    );
    return wrap;
  }

  private savePreset(name: string): void {
    const rule = presetRule({
      ...(Object.keys(this.draft.style).length === 0 ? {} : { style: { ...this.draft.style } }),
      ...(this.draft.addClasses.size === 0 && this.draft.removeClasses.size === 0
        ? {}
        : {
            classes: {
              ...(this.draft.addClasses.size === 0 ? {} : { add: [...this.draft.addClasses] }),
              ...(this.draft.removeClasses.size === 0 ? {} : { remove: [...this.draft.removeClasses] }),
            },
          }),
      ...(this.draft.attrs.size === 0 ? {} : { attrs: Object.fromEntries(this.draft.attrs) }),
    });
    if (rule === null) {
      this.say(this.t("Сначала измените стиль элемента", "Change the element's style first"));
      return;
    }
    const preset = saveInspectorPreset(name, rule);
    if (preset === undefined) {
      this.say(this.t("Не удалось сохранить пресет", "Could not save the preset"));
      return;
    }
    this.refreshPanel();
    this.say(this.t(`Пресет сохранён: ${preset.name}`, `Preset saved: ${preset.name}`));
  }

  private applyPreset(preset: InspectorPreset): void {
    const element = this.requireSelected();
    if (element === null) return;
    this.pushUndo();
    for (const [property, value] of Object.entries(preset.rule.style ?? {})) {
      this.draft.style[property] = value;
    }
    for (const name of preset.rule.classes?.remove ?? []) {
      this.draft.addClasses.delete(name);
      this.draft.removeClasses.add(name);
    }
    for (const name of preset.rule.classes?.add ?? []) {
      this.draft.removeClasses.delete(name);
      this.draft.addClasses.add(name);
    }
    for (const [name, value] of Object.entries(preset.rule.attrs ?? {})) {
      this.draft.attrs.set(name, value);
    }
    this.applyDraftToElement(element);
    this.markDirty();
    this.save(true);
    this.refreshPanel();
    this.say(this.t(`Пресет применён: ${preset.name}`, `Preset applied: ${preset.name}`));
  }

  private deletePreset(preset: InspectorPreset): void {
    deleteInspectorPreset(preset.id);
    this.refreshPanel();
    this.say(this.t(`Пресет удалён: ${preset.name}`, `Preset deleted: ${preset.name}`));
  }

  private save(silent = false): void {
    const element = this.requireSelected();
    if (element === null) return;
    const state = readInspectorState();
    let selector = this.selector;
    const previous = state.rules[selector] ?? {};
    if (this.draft.addClasses.size > 0 || this.draft.removeClasses.size > 0) {
      const path = buildSelector(element, { pathOnly: true });
      if (path !== selector) {
        delete state.rules[selector];
        selector = path;
        this.selector = path;
      }
    }
    if (!uniqueSelector(selector)) {
      const path = buildSelector(element, { pathOnly: true });
      if (path !== selector) {
        delete state.rules[selector];
        selector = path;
        this.selector = path;
      }
    }
    const existing = { ...previous, ...(state.rules[selector] ?? {}) };
    const rule: InspectorRule = {};
    if (Object.keys(this.draft.style).length > 0) rule.style = { ...this.draft.style };
    if (this.draft.addClasses.size > 0 || this.draft.removeClasses.size > 0) {
      rule.classes = {
        ...(this.draft.addClasses.size === 0 ? {} : { add: [...this.draft.addClasses] }),
        ...(this.draft.removeClasses.size === 0 ? {} : { remove: [...this.draft.removeClasses] }),
      };
    }
    if (this.draft.attrs.size > 0) rule.attrs = Object.fromEntries(this.draft.attrs);
    if (this.textChanged && this.draft.text !== undefined) {
      rule.text = this.draft.text;
    } else if (existing.text !== undefined) {
      rule.text = existing.text;
    }
    if (this.draft.hidden) rule.hidden = true;

    if (Object.keys(rule).length === 0) delete state.rules[selector];
    else state.rules[selector] = rule;

    if (!writeInspectorState(state)) {
      this.say(this.t("Не удалось записать localStorage", "Could not write localStorage"));
      return;
    }
    applyInspectorStyles(state);
    // Persisted declarations live in the injected stylesheet now. Keeping the
    // same values inline would make a later Reset restore the edited value as
    // if it were the element's original baseline.
    for (const property of Object.keys(rule.style ?? {})) {
      element.style.removeProperty(property);
    }
    this.textChanged = false;
    this.markSaved();
    if (!silent) {
      this.refreshPanel();
      this.say(this.t("Сохранено в localStorage", "Saved to localStorage"));
    }
  }

  private hasDesignChanges(): boolean {
    if ((this.visualEditor?.document().layers.length ?? 0) > 0) return true;
    if (this.visualEditor?.isWorkspaceActive() === true) return true;
    if (this.customSelectionActive) return true;
    return Object.keys(readInspectorState().rules).length > 0;
  }

  private isDesignResetMode(): boolean {
    if (this.visualEditor?.isWorkspaceActive() === true) return true;
    if (this.customSelectionActive) return true;
    if (this.selected !== null && this.selected.isConnected) return false;
    return this.hasDesignChanges();
  }

  private canResetFromHeader(): boolean {
    if (this.selected !== null && this.selected.isConnected) return true;
    return this.hasDesignChanges() || this.isDesignResetMode();
  }

  private syncResetButton(): void {
    const button = this.resetButton;
    if (button === null) return;
    const design = this.isDesignResetMode();
    const label = design
      ? this.t("Сбросить настройки дизайна по умолчанию", "Reset design settings to defaults")
      : this.t("Сбросить выбранный элемент", "Reset the selected element");
    button.disabled = !this.canResetFromHeader();
    button.title = label;
    button.setAttribute("aria-label", label);
  }

  private resetFromHeader(): void {
    if (this.isDesignResetMode()) {
      this.resetDesignSettings();
      return;
    }
    this.resetElement();
  }

  private resetDesignSettings(): void {
    const hasLayers = (this.visualEditor?.document().layers.length ?? 0) > 0;
    const hasRules = Object.keys(readInspectorState().rules).length > 0;
    if (hasLayers || hasRules) {
      const confirmed = window.confirm(
        this.t(
          "Сбросить все настройки дизайна к значениям по умолчанию? Пользовательские слои, точки и правки элементов будут удалены.",
          "Reset all design settings to defaults? Custom layers, points and element edits will be removed.",
        ),
      );
      if (!confirmed) return;
    }
    const selected = this.selected;
    if (selected !== null && selected.isConnected) this.resetElement();
    const state = readInspectorState();
    for (const [selector, rule] of Object.entries(state.rules)) {
      try {
        for (const node of document.querySelectorAll(selector)) {
          if (!(node instanceof HTMLElement)) continue;
          restoreAppliedBaseline(node);
          appliedBaselines.delete(node);
          for (const property of Object.keys(rule.style ?? {})) node.style.removeProperty(property);
        }
      } catch {
        // The rule may target a subtree that is already gone.
      }
    }
    writeInspectorState({ version: 1, rules: {} });
    applyInspectorStyles({ version: 1, rules: {} });
    if (this.selected !== null) {
      liveTargets.delete(this.selected);
      this.selected = null;
    }
    this.selector = "";
    this.original = null;
    this.draft = {
      style: {},
      addClasses: new Set(),
      removeClasses: new Set(),
      attrs: new Map(),
      text: undefined,
      hidden: false,
    };
    this.dirty = false;
    this.textChanged = false;
    this.undoStack = [];
    this.customSelectionActive = false;
    if (this.selectionBox !== null) this.selectionBox.style.display = "none";
    if (this.highlight !== null) this.highlight.style.display = "none";
    if (this.undoButton !== null) this.undoButton.disabled = true;
    this.visualEditor?.resetDesignState();
    this.syncResetButton();
    this.refreshPanel();
    this.syncWorkspaceButton();
    this.syncSelectionBoxMode();
    this.say(this.t("Настройки дизайна сброшены по умолчанию", "Design settings reset to defaults"));
  }

  private handleExternalDesignReset(): void {
    if (!this.active) return;
    if (this.selected !== null) liveTargets.delete(this.selected);
    this.selected = null;
    this.selector = "";
    this.original = null;
    this.draft = {
      style: {},
      addClasses: new Set(),
      removeClasses: new Set(),
      attrs: new Map(),
      text: undefined,
      hidden: false,
    };
    this.dirty = false;
    this.textChanged = false;
    this.undoStack = [];
    this.customSelectionActive = false;
    if (this.selectionBox !== null) this.selectionBox.style.display = "none";
    if (this.highlight !== null) this.highlight.style.display = "none";
    this.syncResetButton();
    this.refreshPanel();
    this.syncWorkspaceButton();
    this.syncSelectionBoxMode();
  }

  private resetElement(): void {
    const element = this.requireSelected();
    if (element === null) return;
    this.pushUndo();
    const state = readInspectorState();
    const rule = state.rules[this.selector];
    delete state.rules[this.selector];
    writeInspectorState(state);
    for (const property of new Set([
      ...Object.keys(rule?.style ?? {}),
      ...Object.keys(this.draft.style),
    ])) {
      element.style.removeProperty(property);
    }
    const restoredBaseline = restoreAppliedBaseline(element);
    if (!restoredBaseline && this.original !== null) {
      if (element.innerHTML !== this.original.html) element.innerHTML = this.original.html;
      element.style.cssText = this.original.style;
      element.className = this.original.className;
      for (const attribute of Array.from(element.attributes)) {
        if (attribute.name === "class" || attribute.name === "style") continue;
        element.removeAttribute(attribute.name);
      }
      for (const [name, value] of this.original.attrs) {
        if (name === "class" || name === "style") continue;
        element.setAttribute(name, value);
      }
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        element.value = this.original.value;
      }
    }
    if (!restoredBaseline) {
      // Reverse persisted class overrides that were applied at boot and are
      // therefore present in the captured baseline.
      for (const name of rule?.classes?.add ?? []) element.classList.remove(name);
      for (const name of rule?.classes?.remove ?? []) element.classList.add(name);
    }
    this.draft = {
      style: {},
      addClasses: new Set(),
      removeClasses: new Set(),
      attrs: new Map(),
      text: undefined,
      hidden: false,
    };
    this.textChanged = false;
    applyInspectorStyles(state);
    this.original = baselineOf(element);
    this.positionSelectionBox(element);
    this.refreshPanel();
    this.markDirty();
    this.say(this.t("Элемент сброшен", "Element reset"));
  }
}
