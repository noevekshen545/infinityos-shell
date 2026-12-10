/**
 * Live runtime for shell-constructor layouts.
 *
 * This renderer only consumes a sanitised `ScDoc` and maps its declarative
 * nodes to ordinary DOM. It never evaluates widget scripts and every action is
 * routed through a closed bridge implemented by the shell. The native panel
 * and dock stay mounted as a fallback; a CSS class hides them while this
 * runtime is active.
 */
import "./constructor-live.css";

import { h, icon } from "./dom";
import {
  walkNodes,
  type ScDoc,
  type ScNode,
  type ScStyle,
} from "./shell-constructor-model";

export type ConstructorLiveSnapshot = {
  volume: number;
  muted: boolean;
  brightness: number;
  battery?: number;
  charging: boolean;
  wifi: boolean;
  network: string;
  bluetooth: boolean;
  mediaTitle: string;
  mediaPlaying: boolean;
  mediaPosition: number;
  mediaDuration: number;
  notifications: number;
  activeTitle: string;
  dnd: boolean;
  nightLight: boolean;
  workspace: number;
  /** Live weather text, or empty while the weather API is unavailable. */
  weather?: string;
  /** Icon name supplied with live weather (sun/cloud/rain/snow/storm). */
  weatherIcon?: string;
};

export type ConstructorLiveDisplay = {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  primary?: boolean;
};

export type ConstructorLiveApp = {
  name: string;
  icon: string;
  hint: string;
};

export type ConstructorLiveBridge = {
  /** Runs a closed-set shell action. Returns false when unsupported. */
  action: (action: string, node: ScNode) => boolean;
  snapshot: () => ConstructorLiveSnapshot;
  language: () => "ru" | "en";
  notify: (message: string) => void;
  /** True when the live shell currently uses a layout for this output. */
  isEnabled: (output?: string) => boolean;
  apply: (json: string, enabled: boolean, output?: string) => boolean;
  setValue?: (node: ScNode, value: number) => boolean;
  onLauncherOpened?: () => void;
  onLauncherClosed?: () => void;
  /** Connected outputs. Omitted on hosts without display information. */
  displays?: () => readonly ConstructorLiveDisplay[];
  /** Output the user is currently looking at (primary/active). */
  activeDisplay?: () => string;
  /** Real application catalog for the launcher preview. */
  apps?: () => readonly ConstructorLiveApp[];
  /** Durable named-layout file; localStorage remains the cache. */
  loadLayouts?: () => Promise<string>;
  saveLayouts?: (json: string) => Promise<boolean>;
};

type ViewportRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type MountOptions = {
  host: HTMLElement;
  popoverHost: HTMLElement;
  launcherHost: HTMLElement;
  bridge: ConstructorLiveBridge;
  /** Global rectangle of the output this runtime is bound to. */
  viewport?: ViewportRect;
};

const STRING_STYLE: readonly (keyof ScStyle)[] = [
  "background",
  "backgroundImage",
  "backgroundSize",
  "backgroundPosition",
  "backgroundRepeat",
  "backgroundBlendMode",
  "color",
  "borderColor",
  "borderStyle",
  "display",
  "position",
  "flexDirection",
  "flexWrap",
  "justifyContent",
  "alignItems",
  "alignContent",
  "justifyItems",
  "alignSelf",
  "flexBasis",
  "gridTemplateColumns",
  "gridTemplateRows",
  "gridAutoFlow",
  "aspectRatio",
  "fontFamily",
  "textAlign",
  "textTransform",
  "whiteSpace",
  "textOverflow",
  "overflowWrap",
  "overflow",
  "overflowX",
  "overflowY",
  "shadow",
  "textShadow",
  "filter",
  "transform",
  "transition",
  "cursor",
  "mixBlendMode",
];

const NUMBER_STYLE: readonly (keyof ScStyle)[] = [
  "borderWidth",
  "radius",
  "radiusTopLeft",
  "radiusTopRight",
  "radiusBottomRight",
  "radiusBottomLeft",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "gap",
  "rowGap",
  "columnGap",
  "top",
  "right",
  "bottom",
  "left",
  "zIndex",
  "flexGrow",
  "flexShrink",
  "order",
  "width",
  "height",
  "minWidth",
  "minHeight",
  "maxWidth",
  "maxHeight",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "opacity",
  "blur",
];

const UNITLESS = new Set<keyof ScStyle>([
  "borderWidth",
  "zIndex",
  "flexGrow",
  "flexShrink",
  "order",
  "fontWeight",
  "lineHeight",
  "opacity",
]);

const cssName = (key: string): string =>
  key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** Decode CSS escapes so `\75rl(...)` cannot hide a remote fetch. */
const decodeCssEscapes = (value: string): string =>
  value.replace(
    /\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\r\n\f])?|([\s\S]))/g,
    (_match, hex: string | undefined, char: string | undefined) => {
      if (hex !== undefined) {
        const code = Number.parseInt(hex, 16);
        if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
          return String.fromCodePoint(code);
        }
        return "\uFFFD";
      }
      if (char === "\r" || char === "\n" || char === "\f") return "";
      return char ?? "";
    },
  );

/** Reject remote CSS fetches/executable legacy functions in live themes. */
const unsafeCssValue = (rawValue: string): boolean => {
  const value = decodeCssEscapes(rawValue);
  if (/\b(?:expression|javascript)\s*\(/i.test(value)) return true;
  // image-set/image() can carry remote sources that url() scanning misses.
  if (/\b(?:image-set|-webkit-image-set|image)\s*\(/i.test(value)) return true;
  const urls = value.match(/url\s*\([^)]*\)/gi) ?? [];
  // Every URL in the value must be an embedded image. A data URL followed by
  // a remote beacon must not pass the filter.
  return urls.some((url) => !/^\s*url\s*\(\s*["']?data:image\//i.test(url));
};

/** Split custom CSS on top-level semicolons, keeping data URLs intact. */
const splitCssDeclarations = (text: string): string[] => {
  const parts: string[] = [];
  let current = "";
  let quote = "";
  let depth = 0;
  let escaped = false;
  for (const char of text) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      current += char;
      escaped = true;
      continue;
    }
    if (quote !== "") {
      current += char;
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "(") depth += 1;
    else if (char === ")" && depth > 0) depth -= 1;
    if (char === ";" && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim() !== "") parts.push(current);
  return parts;
};

const applyExtraStyle = (element: HTMLElement, extra: string | undefined): void => {
  if (extra === undefined || extra.trim() === "") return;
  for (const declaration of splitCssDeclarations(extra)) {
    const separator = declaration.indexOf(":");
    if (separator <= 0) continue;
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).trim();
    if (!/^(--[a-z0-9_-]+|[a-z-]+)$/.test(property) || value === "" || /[{}]/.test(value)) continue;
    if (unsafeCssValue(value)) continue;
    element.style.setProperty(property, value);
  }
};

const applyStyle = (element: HTMLElement, node: ScNode): void => {
  const style = node.style;
  for (const key of STRING_STYLE) {
    const value = style[key];
    if (typeof value === "string" && value.trim() !== "" && !unsafeCssValue(value)) {
      const property = key === "shadow" ? "box-shadow" : key === "textShadow" ? "text-shadow" : cssName(String(key));
      element.style.setProperty(property, value);
    }
  }
  for (const key of NUMBER_STYLE) {
    const value = style[key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (key === "blur") continue;
    const property =
      key === "shadow"
        ? "box-shadow"
        : key === "radius"
          ? "border-radius"
          : key === "radiusTopLeft"
            ? "border-top-left-radius"
            : key === "radiusTopRight"
              ? "border-top-right-radius"
              : key === "radiusBottomRight"
                ? "border-bottom-right-radius"
                : key === "radiusBottomLeft"
                  ? "border-bottom-left-radius"
                  : cssName(String(key));
    const cssValue = UNITLESS.has(key) ? String(value) : `${value}px`;
    element.style.setProperty(property, cssValue);
  }
  if (typeof style.blur === "number" && style.blur > 0) {
    element.style.setProperty("backdrop-filter", `blur(${Math.round(style.blur)}px)`);
    element.style.setProperty("-webkit-backdrop-filter", `blur(${Math.round(style.blur)}px)`);
  }
  if (typeof style.radius === "number") {
    element.style.borderRadius = `${style.radius}px`;
  }
  if (typeof style.borderWidth === "number" && style.borderWidth > 0 && style.borderStyle === undefined) {
    element.style.borderStyle = "solid";
  }
  applyExtraStyle(element, style.extra);
};

const typeClass = (node: ScNode): string =>
  node.type === "launcher" ? "cl-launcher-menu" : `cl-${node.type}`;

export class ConstructorLiveLayout {
  private readonly host: HTMLElement;
  private readonly popoverHost: HTMLElement;
  private readonly launcherHost: HTMLElement;
  private readonly bridge: ConstructorLiveBridge;
  private readonly viewport: ViewportRect | null;
  private doc: ScDoc | null = null;
  private readonly nodes = new Map<string, ScNode>();
  private tick = 0;
  private openPopoverId: string | null = null;
  private popoverTrigger: HTMLElement | null = null;
  private popoverEl: HTMLElement | null = null;
  private openLauncherId: string | null = null;
  private launcherTrigger: HTMLElement | null = null;
  private launcherEl: HTMLElement | null = null;
  private popoverAnchor: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null =
    null;
  private readonly onOutside = (event: PointerEvent): void => this.closeOnOutside(event);
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") this.closeOverlays(true);
  };
  private readonly onResize = (): void => this.positionPopover();

  constructor(options: MountOptions) {
    this.host = options.host;
    this.popoverHost = options.popoverHost;
    this.launcherHost = options.launcherHost;
    this.bridge = options.bridge;
    this.viewport = options.viewport ?? null;
  }

  /** The output-local size used to clamp zones, independent of the design canvas. */
  private viewportRect(): ViewportRect {
    return (
      this.viewport ?? {
        x: 0,
        y: 0,
        width: Math.max(1, window.innerWidth),
        height: Math.max(1, window.innerHeight),
      }
    );
  }

  mount(doc: ScDoc): void {
    this.unmount();
    this.doc = doc;
    this.nodes.clear();
    walkNodes(doc.root, (node) => this.nodes.set(node.id, node));
    this.host.replaceChildren();
    this.popoverHost.replaceChildren();
    this.launcherHost.replaceChildren();
    this.host.classList.add("is-active");
    // The document root controls the desktop surface in the preview. Apply a
    // safe visual subset live; geometry stays owned by the layer rules.
    const rootStyle: ScStyle = {};
    for (const key of [
      "background",
      "backgroundImage",
      "backgroundSize",
      "backgroundPosition",
      "backgroundRepeat",
      "color",
      "fontFamily",
      "filter",
    ] as const) {
      if (doc.root.style[key] !== undefined) {
        (rootStyle as Record<string, unknown>)[key] = doc.root.style[key];
      }
    }
    applyStyle(this.host, { ...doc.root, style: rootStyle });
    for (const child of doc.root.children) {
      if (child.hidden || child.type === "popover" || child.type === "launcher") continue;
      const element = this.renderNode(child, doc.root);
      if (element === null) continue;
      element.classList.add("cl-zone");
      this.positionZone(element, child);
      this.host.append(element);
    }
    this.tick = window.setInterval(() => this.updateDynamic(), 1000);
    document.addEventListener("pointerdown", this.onOutside, true);
    document.addEventListener("keydown", this.onKey, true);
    window.addEventListener("resize", this.onResize);
    this.updateDynamic();
  }

  unmount(): void {
    if (this.tick !== 0) {
      window.clearInterval(this.tick);
      this.tick = 0;
    }
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("resize", this.onResize);
    this.closeOverlays();
    this.host.classList.remove("is-active");
    this.host.removeAttribute("style");
    this.host.replaceChildren();
    this.popoverHost.replaceChildren();
    this.launcherHost.replaceChildren();
    this.nodes.clear();
    this.doc = null;
  }

  isLauncherOpen(): boolean {
    return this.openLauncherId !== null;
  }

  isPopoverOpen(): boolean {
    return this.openPopoverId !== null;
  }

  openPopoverByKind(kind: string): boolean {
    const wanted = kind === "network" ? "wifi" : kind;
    for (const node of this.nodes.values()) {
      if (node.type !== "button" || node.hidden) continue;
      if (node.kind !== wanted && String(node.props.action ?? "") !== `toggle${wanted}`) continue;
      const condition = String(node.props.condition ?? "");
      if (condition !== "" && !this.conditionVisible(condition)) continue;
      if (!node.children.some((child) => child.type === "popover")) continue;
      const layers = [this.host, this.popoverHost, this.launcherHost];
      const element = layers
        .flatMap((layer) => [...layer.querySelectorAll<HTMLElement>("[data-cl-id]")])
        .find(
          (candidate) =>
            candidate.dataset.clId === node.id &&
            candidate.hidden !== true &&
            candidate.closest("[hidden]") === null,
        );
      if (element === undefined) continue;
      this.togglePopover(node, element);
      return true;
    }
    return false;
  }

  openLauncher(trigger?: HTMLElement): boolean {
    if (this.doc === null) return false;
    if (this.openLauncherId !== null) {
      this.closeLauncher();
      return true;
    }
    const triggerNode = trigger === undefined ? null : this.nodeForElement(trigger);
    const source =
      triggerNode?.children.find((child) => {
        if (child.type !== "launcher" || child.hidden) return false;
        const condition = String(child.props.condition ?? "");
        return condition === "" || this.conditionVisible(condition);
      }) ?? this.firstLauncher();
    if (source === undefined) return false;
    this.closePopovers();
    this.openLauncherId = source.id;
    this.launcherTrigger = trigger ?? null;
    const overlay = h("div", {
      class: "cl-launcher-overlay",
      attrs: { role: "dialog", "aria-modal": "true", "aria-label": source.name },
    });
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) this.closeLauncher();
    });
    const sheet = this.renderNode(source, this.doc.root);
    if (sheet === null) {
      this.openLauncherId = null;
      return false;
    }
    sheet.classList.add("cl-launcher-sheet");
    sheet.addEventListener("pointerdown", (event) => event.stopPropagation());
    overlay.append(sheet);
    overlay.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusables = Array.from(
        overlay.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
        ),
      );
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
    this.launcherHost.replaceChildren(overlay);
    this.launcherEl = overlay;
    this.launcherHost.classList.add("is-open");
    this.syncOverlayState();
    this.bridge.onLauncherOpened?.();
    const focusFirst = (): void => {
      const search = overlay.querySelector<HTMLInputElement>(".cl-launcher-search");
      if (search !== null) {
        search.focus();
        return;
      }
      const first = overlay.querySelector<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
      );
      first?.focus();
    };
    focusFirst();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(focusFirst);
    return true;
  }

  closeLauncher(restoreFocus = true): boolean {
    const wasOpen = this.openLauncherId !== null || this.launcherEl !== null;
    if (!wasOpen) return false;
    this.openLauncherId = null;
    this.launcherTrigger = null;
    this.launcherEl?.remove();
    this.launcherEl = null;
    this.launcherHost.classList.remove("is-open");
    this.launcherHost.replaceChildren();
    this.syncOverlayState();
    // Opening a popover from a launcher keeps the shell as the focus owner;
    // returning focus to the old window would make the popover unusable.
    if (restoreFocus) this.bridge.onLauncherClosed?.();
    return true;
  }

  closePopovers(restoreFocus = false): boolean {
    const wasOpen = this.openPopoverId !== null || this.popoverEl !== null;
    if (!wasOpen) return false;
    const trigger = this.popoverTrigger;
    this.openPopoverId = null;
    this.popoverTrigger = null;
    this.popoverAnchor = null;
    this.popoverEl?.remove();
    this.popoverEl = null;
    this.popoverHost.replaceChildren();
    this.syncOverlayState();
    if (restoreFocus && trigger?.isConnected === true) trigger.focus();
    return true;
  }

  closeOverlays(restoreFocus = false): boolean {
    const popover = this.closePopovers(restoreFocus);
    const launcher = this.closeLauncher(restoreFocus);
    return popover || launcher;
  }

  private syncOverlayState(): void {
    for (const layer of [this.host, this.popoverHost, this.launcherHost]) {
      for (const element of layer.querySelectorAll<HTMLElement>("[data-cl-overlay]")) {
        const node = this.nodeForElement(element);
        const open =
          node?.children.some(
            (child) =>
              child.id === this.openPopoverId || child.id === this.openLauncherId,
          ) === true;
        element.setAttribute("aria-expanded", String(open));
      }
    }
  }

  private closeOnOutside(event: PointerEvent): void {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (this.popoverEl !== null) {
      if (this.popoverEl.contains(target) || this.popoverTrigger?.contains(target) === true) return;
      this.closePopovers();
    }
    if (this.launcherEl !== null) {
      if (this.launcherEl.contains(target) || this.launcherTrigger?.contains(target) === true) return;
      this.closeLauncher();
    }
  }

  private firstLauncher(): ScNode | undefined {
    if (this.doc === null) return undefined;
    let found: ScNode | undefined;
    walkNodes(this.doc.root, (node) => {
      if (found !== undefined || node.type !== "launcher" || node.hidden) return;
      const condition = String(node.props.condition ?? "");
      if (condition !== "" && !this.conditionVisible(condition)) return;
      found = node;
    });
    return found;
  }

  private nodeForElement(element: HTMLElement): ScNode | null {
    const id = element.dataset.clId;
    if (id === undefined) return null;
    return this.nodes.get(id) ?? null;
  }

  private renderNode(node: ScNode, parent: ScNode): HTMLElement | null {
    if (node.hidden) return null;
    const element = h("div", {
      class: `cl-node ${typeClass(node)}`,
      dataset: { clId: node.id },
    });
    element.dataset.clType = node.type;
    element.dataset.clAction = String(node.props.action ?? "none");
    if (node.kind !== undefined) element.dataset.clKind = node.kind;
    if (node.children.some((child) => child.type === "popover" || child.type === "launcher")) {
      element.dataset.clOverlay = node.children.find((child) => child.type === "popover" || child.type === "launcher")?.type ?? "";
    }
    const condition = String(node.props.condition ?? "");
    if (condition !== "") {
      element.dataset.clCondition = condition;
      element.hidden = !this.conditionVisible(condition);
    }
    applyStyle(element, node);
    if (parent.type === "free") {
      element.style.position = "absolute";
      element.style.left = `${node.x ?? 0}px`;
      element.style.top = `${node.y ?? 0}px`;
    }
    const align = String(node.props.align ?? "");
    if (align !== "" && ["start", "center", "end", "between", "around"].includes(align)) {
      element.style.justifyContent =
        align === "start"
          ? "flex-start"
          : align === "center"
            ? "center"
            : align === "end"
              ? "flex-end"
              : align === "between"
                ? "space-between"
                : "space-around";
    }
    if (node.type === "grid" && node.style.gridTemplateColumns === undefined) {
      const columns = Number(node.props.columns);
      if (Number.isFinite(columns) && columns > 0) {
        element.style.gridTemplateColumns = `repeat(${Math.round(columns)}, minmax(0, 1fr))`;
      }
    }
    if (node.locked) element.dataset.clLocked = "true";

    if (node.type === "button") {
      this.renderButton(element, node);
    } else if (node.type === "label") {
      this.renderLabel(element, node);
    } else if (node.type === "slider") {
      this.renderSlider(element, node);
    } else if (node.type === "separator") {
      element.setAttribute("aria-hidden", "true");
    } else if (node.type === "spacer") {
      element.setAttribute("aria-hidden", "true");
    }

    const canHaveChildren = node.type !== "button" && node.type !== "slider";
    if (canHaveChildren) {
      for (const child of node.children) {
        if (child.type === "popover" || child.type === "launcher" || child.hidden) continue;
        const rendered = this.renderNode(child, node);
        if (rendered !== null) element.append(rendered);
      }
    }
    if (
      node.type === "button" &&
      node.children.some((child) => child.type === "popover" || child.type === "launcher")
    ) {
      element.classList.add("cl-has-overlay");
    }
    void parent;
    return element;
  }

  private renderButton(element: HTMLElement, node: ScNode): void {
    const content = h("span", { class: "cl-button-content" });
    const iconName = node.icon ?? this.bindIcon(node);
    if (iconName !== "") content.append(icon(iconName, this.iconSize(node)));
    const text = this.labelText(node);
    const showLabel =
      node.props.showLabel === true ||
      (text !== "" && iconName === "") ||
      node.kind === "battery";
    if (showLabel) content.append(h("span", { class: "cl-button-label", text }));
    element.append(content);
    if (node.kind === "battery") {
      element.append(h("span", { class: "cl-button-label", text: this.batteryText(node) }));
    }
    const count = node.kind === "notifications" ? this.bridge.snapshot().notifications : Number(node.props.count ?? 0);
    if (node.kind === "notifications" && count > 0) {
      element.append(h("span", { class: "cl-badge", text: String(count) }));
    }
    const searchText = [node.text, node.name, node.props.app]
      .filter((part): part is string => typeof part === "string" && part.trim() !== "")
      .join(" ");
    if (searchText !== "") element.dataset.clSearch = searchText;
    const label = (node.text ?? "").trim() || node.name;
    if (label !== "") element.setAttribute("aria-label", label);
    const on = this.isOn(node);
    element.dataset.clOn = String(on);
    element.classList.toggle("is-on", on);
    const action = String(node.props.action ?? "none");
    if (
      node.children.some((child) => child.type === "popover" || child.type === "launcher") ||
      action === "openPopover" ||
      action === "togglePopover" ||
      action === "openLauncher"
    ) {
      element.setAttribute("aria-haspopup", "dialog");
      element.setAttribute(
        "aria-expanded",
        String(this.openPopoverId !== null || this.openLauncherId !== null),
      );
    }
    if (action.startsWith("toggle") || node.kind === "wifi" || node.kind === "bluetooth" || node.kind === "dnd") {
      element.setAttribute("aria-pressed", String(on));
    }
    element.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.activate(node, element);
    });
    element.setAttribute("role", "button");
    element.tabIndex = 0;
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      this.activate(node, element);
    });
  }

  private renderLabel(element: HTMLElement, node: ScNode): void {
    const bind = String(node.props.bind ?? "");
    if (bind !== "") {
      element.dataset.clBind = bind;
      element.classList.add("cl-bound");
    }
    const searchLike =
      node.kind === "search" ||
      /^(поиск приложений|search applications)/i.test((node.text ?? "").trim());
    if (searchLike) {
      element.classList.add("cl-search-field");
      const input = h("input", {
        class: "cl-launcher-search",
        attrs: {
          type: "search",
          placeholder: node.text ?? this.t("Поиск приложений", "Search applications"),
          "aria-label": node.text ?? this.t("Поиск приложений", "Search applications"),
        },
      }) as HTMLInputElement;
      input.addEventListener("input", () => this.filterLauncher(input.value));
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        this.launcherEl
          ?.querySelector<HTMLElement>(
            ".cl-launcher-menu .cl-button[data-cl-kind='launcher-app']:not([hidden]):not([data-cl-search-hidden='true']), .cl-launcher-menu .cl-button[data-cl-kind='app']:not([hidden]):not([data-cl-search-hidden='true'])",
          )
          ?.click();
      });
      element.append(input);
      return;
    }
    const iconName = node.icon ?? this.bindIcon(node);
    if (iconName !== "" && node.props.showIcon !== false) element.append(icon(iconName, this.iconSize(node)));
    element.append(h("span", { class: "cl-label-text", text: this.labelText(node) }));
  }

  private filterLauncher(query: string): void {
    const needle = query.trim().toLowerCase();
    const sheet = this.launcherEl?.querySelector(".cl-launcher-menu");
    if (sheet === null || sheet === undefined) return;
    let visible = 0;
    for (const tile of sheet.querySelectorAll<HTMLElement>(
      ".cl-button[data-cl-kind='launcher-app'], .cl-button[data-cl-kind='app']",
    )) {
      const haystack = (
        tile.dataset.clSearch ??
        tile.getAttribute("aria-label") ??
        tile.textContent ??
        ""
      ).toLowerCase();
      if (needle !== "" && !haystack.includes(needle)) {
        tile.dataset.clSearchHidden = "true";
      } else {
        delete tile.dataset.clSearchHidden;
        if (tile.hidden !== true) visible += 1;
      }
    }
    let empty = sheet.querySelector<HTMLElement>(".cl-launcher-empty");
    if (needle !== "" && visible === 0) {
      if (empty === null) {
        empty = h("div", {
          class: "cl-launcher-empty",
          text: this.t("Ничего не найдено", "Nothing found"),
        });
        sheet.append(empty);
      }
    } else {
      empty?.remove();
    }
  }

  private renderSlider(element: HTMLElement, node: ScNode): void {
    const value = this.sliderValue(node);
    const track = h("div", { class: "cl-slider-track" }, h("span", { class: "cl-slider-fill" }));
    const output = h("span", { class: "cl-slider-value", text: `${Math.round(value)}%` });
    element.append(
      h("span", { class: "cl-label-text", text: node.text ?? node.name }),
      output,
      track,
    );
    const fill = track.firstElementChild as HTMLElement | null;
    if (fill !== null) fill.style.width = `${value}%`;
    const update = (event: PointerEvent | MouseEvent): void => {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = Math.max(0, Math.min(100, Math.round(((event.clientX - rect.left) / rect.width) * 100)));
      output.textContent = `${next}%`;
      track.setAttribute("aria-valuenow", String(next));
      if (fill !== null) fill.style.width = `${next}%`;
      this.bridge.setValue?.(node, next);
    };
    track.tabIndex = 0;
    track.setAttribute("role", "slider");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(Math.round(value)));
    track.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      try {
        track.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic events do not own a pointer.
      }
      update(event);
      const move = (moveEvent: PointerEvent): void => update(moveEvent);
      const up = (): void => {
        track.removeEventListener("pointermove", move);
        track.removeEventListener("pointerup", up);
        track.removeEventListener("pointercancel", up);
      };
      track.addEventListener("pointermove", move);
      track.addEventListener("pointerup", up);
      track.addEventListener("pointercancel", up);
    });
    track.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") {
        return;
      }
      event.preventDefault();
      const current = Number(track.getAttribute("aria-valuenow") ?? value);
      const next = event.key === "Home" ? 0 : event.key === "End" ? 100 : Math.max(0, Math.min(100, current + (event.key === "ArrowRight" ? 2 : -2)));
      output.textContent = `${next}%`;
      track.setAttribute("aria-valuenow", String(next));
      if (fill !== null) fill.style.width = `${next}%`;
      this.bridge.setValue?.(node, next);
    });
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
        return this.bridge.snapshot().weatherIcon ?? "cloud";
      default:
        return node.icon !== undefined && node.icon !== "" ? node.icon : "";
    }
  }

  private iconSize(node: ScNode): number {
    const height = node.style.height ?? 32;
    return Math.max(10, Math.min(22, Math.round(height * 0.45)));
  }

  private labelText(node: ScNode): string {
    const snapshot = this.bridge.snapshot();
    switch (String(node.props.bind ?? "")) {
      case "clock":
        return new Intl.DateTimeFormat(this.bridge.language() === "ru" ? "ru-RU" : "en-US", {
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date());
      case "date":
        return new Intl.DateTimeFormat(this.bridge.language() === "ru" ? "ru-RU" : "en-US", {
          weekday: "short",
          day: "numeric",
          month: "long",
        }).format(new Date());
      case "battery":
        return snapshot.battery === undefined ? "—" : `${Math.round(snapshot.battery)}%`;
      case "volume":
        return snapshot.muted ? this.t("выкл", "off") : `${Math.round(snapshot.volume)}%`;
      case "wifi-ssid":
        return snapshot.network !== "" ? snapshot.network : snapshot.wifi ? this.t("Wi-Fi", "Wi-Fi") : this.t("офлайн", "offline");
      case "notifications":
        return String(snapshot.notifications);
      case "media-title":
        return snapshot.mediaTitle !== "" ? snapshot.mediaTitle : this.t("Нет медиа", "No media");
      case "title":
        return snapshot.activeTitle !== "" ? snapshot.activeTitle : node.text ?? "";
      case "workspace":
        return String(snapshot.workspace);
      case "weather":
        // Never pretend a preview value is live. Until the weather API returns
        // a real reading the widget shows a neutral placeholder.
        return snapshot.weather !== undefined && snapshot.weather !== ""
          ? snapshot.weather
          : "—";
      default:
        return node.text ?? "";
    }
  }

  private batteryText(node: ScNode): string {
    const battery = this.bridge.snapshot().battery;
    return battery === undefined ? String(node.props.percent ?? "") : `${Math.round(battery)}%`;
  }

  private sliderValue(node: ScNode): number {
    const bind = String(node.props.bind ?? "");
    const snapshot = this.bridge.snapshot();
    if (bind === "volume") return snapshot.volume;
    if (bind === "brightness") return snapshot.brightness;
    if (bind === "media-position") {
      if (snapshot.mediaDuration <= 0) return 0;
      return Math.max(
        0,
        Math.min(100, (snapshot.mediaPosition / snapshot.mediaDuration) * 100),
      );
    }
    const value = Number(node.props.value ?? 45);
    return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 45));
  }

  private isOn(node: ScNode): boolean {
    const snapshot = this.bridge.snapshot();
    switch (node.kind) {
      case "wifi":
        return snapshot.wifi;
      case "bluetooth":
        return snapshot.bluetooth;
      case "media": {
        const action = String(node.props.action ?? "");
        return action !== "mediaPrev" && action !== "mediaNext" && snapshot.mediaPlaying;
      }
      default:
        break;
    }
    switch (String(node.props.action ?? "")) {
      case "toggleWifi":
        return snapshot.wifi;
      case "toggleBluetooth":
        return snapshot.bluetooth;
      case "toggleTheme":
        return document.documentElement.dataset.theme === "dark";
      case "toggleDnd":
        return snapshot.dnd;
      case "toggleNightLight":
        return snapshot.nightLight;
      default:
        return node.props.on === true;
    }
  }

  workArea(area: { x: number; y: number; width: number; height: number }): {
    x: number;
    y: number;
    width: number;
    height: number;
  } {
    let top = 8;
    let bottom = 8;
    let left = 8;
    let right = 8;
    for (const node of this.doc?.root.children ?? []) {
      if (node.hidden || (node.type !== "panel" && node.type !== "dock")) continue;
      const condition = String(node.props.condition ?? "");
      if (condition !== "" && !this.conditionVisible(condition)) continue;
      const requested = String(
        node.props.position ?? (node.type === "panel" ? "top" : "bottom"),
      );
      let position = ["top", "bottom", "left", "right"].includes(requested)
        ? requested
        : node.type === "panel"
          ? "top"
          : "bottom";
      if (node.props.detached === true) continue;
      if (node.x !== undefined || node.y !== undefined) {
        // Templates store absolute coordinates. Edge detection must use the
        // actual output rectangle, not the design canvas: a bottom panel
        // drawn at y=760 in a 1440x900 document is still a bottom panel on a
        // 1366x768 laptop after `positionZone` clamps it.
        const width = node.style.width ?? 0;
        const height = node.style.height ?? 0;
        const x = node.x ?? 0;
        const y = node.y ?? 0;
        const left = Math.min(Math.max(0, x), Math.max(0, area.width - width - 8));
        const top = Math.min(Math.max(0, y), Math.max(0, area.height - height - 8));
        if (top + height >= area.height - 80) position = "bottom";
        else if (top <= 80) position = "top";
        else if (left + width >= area.width - 80) position = "right";
        else if (left <= 80) position = "left";
        else continue;
      }
      if (position === "top" || position === "bottom") {
        const height = node.style.height ?? (node.type === "dock" ? 66 : 48);
        const inset = (position === "bottom" && node.type === "dock" ? 14 : 10) + height + 8;
        if (position === "top") top = Math.max(top, inset);
        else bottom = Math.max(bottom, inset);
      } else {
        const width = node.style.width ?? (node.type === "dock" ? 66 : 46);
        const inset = 10 + width + 8;
        if (position === "left") left = Math.max(left, inset);
        else right = Math.max(right, inset);
      }
    }
    // A malformed or oversized panel must not push the work area off-screen.
    // Reserve at most 35% per edge and let the WM enforce its own min size.
    const maxVertical = Math.max(8, area.height * 0.35);
    const maxHorizontal = Math.max(8, area.width * 0.35);
    top = Math.min(top, maxVertical);
    bottom = Math.min(bottom, maxVertical);
    left = Math.min(left, maxHorizontal);
    right = Math.min(right, maxHorizontal);
    return {
      x: area.x + left,
      y: area.y + top,
      width: Math.max(1, area.width - left - right),
      height: Math.max(1, area.height - top - bottom),
    };
  }

  private positionZone(element: HTMLElement, node: ScNode): void {
    // Templates store absolute positions for their design canvas. Each live
    // runtime is mounted on one output, so clamp against that output instead
    // of the whole virtual desktop (which left gaps between monitors).
    const viewport = this.viewportRect();
    if (node.style.maxWidth === undefined) element.style.maxWidth = `calc(${viewport.width}px - 20px)`;
    if (node.style.maxHeight === undefined) element.style.maxHeight = `calc(${viewport.height}px - 20px)`;
    if ((node.type === "panel" || node.type === "dock") && (node.x !== undefined || node.y !== undefined)) {
      const requested = String(
        node.props.position ?? (node.type === "panel" ? "top" : "bottom"),
      );
      const position = ["top", "bottom", "left", "right"].includes(requested)
        ? requested
        : node.type === "panel"
          ? "top"
          : "bottom";
      element.classList.add(`cl-${node.type}`, `cl-${node.type}-${position}`);
      element.style.position = "absolute";
      const width = Math.min(node.style.width ?? 0, viewport.width - 20);
      const height = Math.min(node.style.height ?? 0, viewport.height - 20);
      const left = Math.min(
        Math.max(0, node.x ?? 10),
        Math.max(0, viewport.width - width - 8),
      );
      const top = Math.min(
        Math.max(0, node.y ?? 10),
        Math.max(0, viewport.height - height - 8),
      );
      element.style.left = `${left}px`;
      element.style.top = `${top}px`;
      return;
    }
    if (node.type === "panel") {
      const requested = String(node.props.position ?? "top");
      const position = ["top", "bottom", "left", "right"].includes(requested) ? requested : "top";
      element.classList.add("cl-panel", `cl-panel-${position}`);
      element.style.position = "absolute";
      if (position === "left" || position === "right") {
        element.style.setProperty(position, "10px");
        if (node.style.height !== undefined) {
          element.style.top = "50%";
          element.style.transform = "translateY(-50%)";
        } else {
          element.style.top = "10px";
          element.style.bottom = "10px";
        }
      } else {
        element.style.setProperty(position, "10px");
        if (node.style.width !== undefined) {
          element.style.left = "50%";
          element.style.right = "auto";
          element.style.transform = "translateX(-50%)";
        } else {
          element.style.left = "10px";
          element.style.right = "10px";
        }
      }
      return;
    }
    if (node.type === "dock") {
      const requested = String(node.props.position ?? "bottom");
      const position = ["top", "bottom", "left", "right"].includes(requested) ? requested : "bottom";
      element.classList.add("cl-dock", `cl-dock-${position}`);
      element.style.position = "absolute";
      if (position === "left" || position === "right") {
        element.style.setProperty(position, "14px");
        if (node.style.height !== undefined) {
          element.style.top = "50%";
          element.style.transform = "translateY(-50%)";
        } else {
          element.style.top = "14px";
          element.style.bottom = "14px";
        }
      } else {
        element.style.left = "50%";
        element.style.transform = "translateX(-50%)";
        element.style.setProperty(position, "14px");
      }
      return;
    }
    element.style.position = "absolute";
    const width = Math.min(node.style.width ?? 0, viewport.width - 20);
    const height = Math.min(node.style.height ?? 0, viewport.height - 20);
    element.style.left = `${Math.min(
      Math.max(0, node.x ?? 40),
      Math.max(0, viewport.width - width - 8),
    )}px`;
    element.style.top = `${Math.min(
      Math.max(0, node.y ?? 60),
      Math.max(0, viewport.height - height - 8),
    )}px`;
  }

  private activate(node: ScNode, trigger: HTMLElement): void {
    const action = String(node.props.action ?? "none");
    if (action === "openPopover" || action === "togglePopover") {
      this.togglePopover(node, trigger);
      return;
    }
    if (action === "openLauncher") {
      if (!this.openLauncher(trigger)) {
        this.bridge.action("openLauncher", node);
      }
      return;
    }
    if (action === "closeOverlays") {
      this.closeOverlays(true);
      return;
    }
    if (action === "runScript") {
      this.bridge.notify(this.t("Скрипты выполняются только в конструкторе", "Scripts run only in the constructor preview"));
      return;
    }
    if (action === "none") {
      if (node.children.some((child) => child.type === "popover")) this.togglePopover(node, trigger);
      return;
    }
    let handled = false;
    if (action === "openApp") this.closeLauncher(false);
    try {
      handled = this.bridge.action(action, node);
    } catch (error) {
      console.error("infinity-domicile: live constructor action failed", error);
      this.bridge.notify(this.t("Действие макета не выполнено", "The layout action failed"));
      return;
    }
    if (!handled) {
      this.bridge.notify(this.t(`Действие «${action}» пока не поддерживается`, `Action “${action}” is not supported yet`));
      return;
    }
    // Toggles should reflect the new state immediately instead of waiting for
    // the next one-second snapshot tick.
    this.updateDynamic();
  }

  private togglePopover(node: ScNode, trigger: HTMLElement): void {
    const popover = node.children.find((child) => {
      if (child.type !== "popover" || child.hidden) return false;
      const condition = String(child.props.condition ?? "");
      return condition === "" || this.conditionVisible(condition);
    });
    if (popover === undefined) {
      this.bridge.notify(this.t("У этого элемента нет поповера", "This element has no popover"));
      return;
    }
    if (this.openPopoverId === popover.id) {
      this.closePopovers();
      return;
    }
    const rect = trigger.getBoundingClientRect();
    this.popoverAnchor = {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };
    this.closeLauncher(false);
    this.openPopoverId = popover.id;
    this.popoverTrigger = trigger;
    const element = this.renderNode(popover, node);
    if (element === null) {
      this.closePopovers();
      return;
    }
    element.classList.add("cl-popover");
    element.addEventListener("pointerdown", (event) => event.stopPropagation());
    element.addEventListener("click", (event) => event.stopPropagation());
    this.popoverHost.replaceChildren(element);
    this.popoverEl = element;
    this.syncOverlayState();
    this.positionPopover();
    element.tabIndex = -1;
    const first = element.querySelector<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
    );
    (first ?? element).focus({ preventScroll: true });
  }

  private positionPopover(): void {
    const element = this.popoverEl;
    if (element === null) return;
    const viewport = this.viewportRect();
    const live =
      this.popoverTrigger?.isConnected === true
        ? this.popoverTrigger.getBoundingClientRect()
        : undefined;
    const rect =
      live !== undefined && live !== null && (live.width > 0 || live.height > 0)
        ? live
        : this.popoverAnchor;
    if (rect === undefined || rect === null) return;
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const node = this.openPopoverId === null || this.doc === null ? null : this.findNode(this.doc.root, this.openPopoverId);
    const placement = String(node?.props.placement ?? "bottom");
    const rawOffset = Number(node?.props.offset ?? 8);
    const offset = Number.isFinite(rawOffset) ? rawOffset : 8;
    let left = rect.left + rect.width / 2 - width / 2;
    let top = rect.bottom + offset;
    if (placement === "top") top = rect.top - height - offset;
    else if (placement === "left") {
      left = rect.left - width - offset;
      top = rect.top + rect.height / 2 - height / 2;
    } else if (placement === "right") {
      left = rect.right + offset;
      top = rect.top + rect.height / 2 - height / 2;
    } else if (placement === "center") {
      left = viewport.x + (viewport.width - width) / 2;
      top = viewport.y + (viewport.height - height) / 2;
    } else if (top + height > viewport.y + viewport.height - 8) {
      top = rect.top - height - offset;
    }
    left = Math.max(
      viewport.x + 8,
      Math.min(viewport.x + viewport.width - width - 8, left),
    );
    top = Math.max(
      viewport.y + 8,
      Math.min(viewport.y + viewport.height - height - 8, top),
    );
    element.style.left = `${Math.round(left)}px`;
    element.style.top = `${Math.round(top)}px`;
  }

  private findNode(_root: ScNode, id: string): ScNode | null {
    return this.nodes.get(id) ?? null;
  }

  private conditionVisible(condition: string): boolean {
    const snapshot = this.bridge.snapshot();
    switch (condition) {
      case "wifi":
        return snapshot.wifi;
      case "bluetooth":
        return snapshot.bluetooth;
      case "media":
        return snapshot.mediaPlaying;
      case "notifications":
        return snapshot.notifications > 0;
      case "battery-low":
        return snapshot.battery !== undefined && snapshot.battery < 20;
      case "charging":
        return snapshot.charging;
      default:
        return true;
    }
  }

  private updateDynamic(): void {
    if (this.doc === null) return;
    for (const root of [this.host, this.popoverHost, this.launcherHost]) {
      for (const element of root.querySelectorAll<HTMLElement>("[data-cl-bind]")) {
        const bind = element.dataset.clBind ?? "";
        const node = this.nodeForElement(element);
        const label = element.querySelector<HTMLElement>(".cl-label-text");
        if (node !== null && label !== null && bind !== "") label.textContent = this.labelText(node);
      }
      for (const element of root.querySelectorAll<HTMLElement>("[data-cl-condition]")) {
        element.hidden = !this.conditionVisible(element.dataset.clCondition ?? "");
      }
      for (const element of root.querySelectorAll<HTMLElement>("[data-cl-type='button']")) {
        const node = this.nodeForElement(element);
        if (node === null) continue;
        const on = this.isOn(node);
        element.dataset.clOn = String(on);
        element.classList.toggle("is-on", on);
        if (element.hasAttribute("aria-pressed")) {
          element.setAttribute("aria-pressed", String(on));
        }
        if (node.kind === "battery") {
          const labels = element.querySelectorAll<HTMLElement>(".cl-button-label");
          const label = labels[labels.length - 1];
          if (label !== undefined) label.textContent = this.batteryText(node);
        }
        if (node.kind === "notifications") {
          const count = this.bridge.snapshot().notifications;
          let badge = element.querySelector<HTMLElement>(".cl-badge");
          if (count > 0) {
            if (badge === null) {
              badge = h("span", { class: "cl-badge" });
              element.append(badge);
            }
            badge.textContent = String(count);
          } else {
            badge?.remove();
          }
        }
      }
      for (const element of root.querySelectorAll<HTMLElement>("[data-cl-type='slider']")) {
        const node = this.nodeForElement(element);
        if (node === null) continue;
        const value = this.sliderValue(node);
        const fill = element.querySelector<HTMLElement>(".cl-slider-fill");
        if (fill !== null) fill.style.width = `${value}%`;
        const output = element.querySelector<HTMLElement>(".cl-slider-value");
        if (output !== null) output.textContent = `${Math.round(value)}%`;
        const track = element.querySelector<HTMLElement>(".cl-slider-track");
        track?.setAttribute("aria-valuenow", String(Math.round(value)));
      }
    }
  }

  private t(ru: string, en: string): string {
    return this.bridge.language() === "ru" ? ru : en;
  }
}
