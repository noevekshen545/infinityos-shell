/**
 * Minimal radial menu.
 *
 * Opened with a middle click on the empty desktop.  Running and pinned apps
 * sit on the outer ring, the centre carries the clock/status controls, and the
 * small dial rotates through workspaces or opens the circular launcher.
 */
import { h, icon } from "./dom";
import type { AppCatalog, AppRecord } from "./apps";
import type { I18n } from "./i18n";
import type { ManagedWindow } from "./wm";

const RING_SIZE = 360;
const RING_RADIUS = 150;
const MAX_APPS = 12;

export type MinimalRingOptions = {
  host: HTMLElement;
  i18n: I18n;
  catalog: AppCatalog;
  appIcon: (app: AppRecord, size: number) => HTMLElement;
  windows: () => readonly ManagedWindow[];
  pinned: () => readonly string[];
  focusedKey: () => string;
  activeWorkspace: () => number;
  workspaceCount: () => number;
  networkName: () => string;
  notificationCount: () => number;
  onFocusWindow: (window: ManagedWindow) => void;
  onLaunchApp: (app: AppRecord) => void;
  onTogglePin: (app: AppRecord) => void;
  onWorkspace: (workspace: number) => void;
  onLauncher: () => void;
  onSettings: () => void;
  onNetwork: () => void;
  onNotifications: () => void;
  onPower: () => void;
};

type RingItem = {
  key: string;
  app?: AppRecord;
  window?: ManagedWindow;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const wrap = (value: number, count: number): number =>
  ((value - 1 + count * 100) % count) + 1;

export class MinimalRing {
  private readonly options: MinimalRingOptions;
  private root: HTMLElement | null = null;
  private timer: number | undefined;
  private closeTimer: number | undefined;
  private closing = false;
  private outside: ((event: PointerEvent) => void) | null = null;
  private escape: ((event: KeyboardEvent) => void) | null = null;
  private dialAngle = 0;

  constructor(options: MinimalRingOptions) {
    this.options = options;
  }

  get isOpen(): boolean {
    return this.root !== null && !this.closing;
  }

  open(x: number, y: number): void {
    this.destroyNow();
    const root = h("div", {
      class: "minimal-ring",
      attrs: {
        role: "menu",
        "aria-label": this.options.i18n.t("panel.workspaces"),
        "data-shell-design": "minimal-ring",
      },
    });
    this.root = root;
    const margin = RING_SIZE / 2 + 10;
    const left = clamp(x, margin, Math.max(margin, globalThis.innerWidth - margin));
    const top = clamp(y, margin, Math.max(margin, globalThis.innerHeight - margin));
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
    this.options.host.append(root);
    this.outside = (event: PointerEvent): void => {
      if (event.button === 1) return;
      if (this.root === null) return;
      const target = event.target;
      if (target instanceof Node && this.root.contains(target)) return;
      this.close();
    };
    this.escape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") this.close();
    };
    document.addEventListener("pointerdown", this.outside, true);
    document.addEventListener("keydown", this.escape, true);
    this.timer = window.setInterval(() => this.updateTime(), 1000);
    this.render();
    requestAnimationFrame(() => root.classList.add("open"));
  }

  toggle(x: number, y: number): void {
    if (this.isOpen) this.close();
    else this.open(x, y);
  }

  refresh(): void {
    if (this.root === null || this.closing) return;
    this.render();
  }

  close(): void {
    if (this.root === null || this.closing) return;
    this.closing = true;
    const root = this.root;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    if (this.outside !== null) document.removeEventListener("pointerdown", this.outside, true);
    if (this.escape !== null) document.removeEventListener("keydown", this.escape, true);
    this.outside = null;
    this.escape = null;
    root.classList.remove("open");
    root.classList.add("closing");
    root.style.pointerEvents = "none";
    this.closeTimer = window.setTimeout(() => {
      this.closeTimer = undefined;
      if (this.root !== root) return;
      root.remove();
      this.root = null;
      this.closing = false;
    }, 270);
  }

  private destroyNow(): void {
    if (this.closeTimer !== undefined) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = undefined;
    }
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.outside !== null) document.removeEventListener("pointerdown", this.outside, true);
    if (this.escape !== null) document.removeEventListener("keydown", this.escape, true);
    this.outside = null;
    this.escape = null;
    this.root?.remove();
    this.root = null;
    this.closing = false;
  }

  private items(): RingItem[] {
    const options = this.options;
    const byApp = new Map<string, RingItem>();
    const items: RingItem[] = [];
    const windows = [...options.windows()]
      .filter((window) => window.kind !== "popup" && window.dialog !== true)
      .sort((first, second) => first.z - second.z);
    // Best window per app: a visible one beats a minimized one, otherwise the
    // highest z wins (the list is sorted ascending).
    const bestWindow = new Map<string, ManagedWindow>();
    for (const window of windows) {
      const app = options.catalog.findForManagedWindow(window);
      if (app === undefined) continue;
      const current = bestWindow.get(app.key);
      if (current === undefined || (current.minimized && !window.minimized)) {
        bestWindow.set(app.key, window);
      }
    }
    for (const key of options.pinned()) {
      const app = options.catalog.get(key);
      if (app === undefined || byApp.has(app.key)) continue;
      const item: RingItem = { key: `app:${app.key}`, app, window: bestWindow.get(app.key) };
      byApp.set(app.key, item);
      items.push(item);
    }
    for (const window of windows) {
      const app = options.catalog.findForManagedWindow(window);
      if (app !== undefined) {
        if (byApp.has(app.key)) continue;
        const item: RingItem = { key: `app:${app.key}`, app, window: bestWindow.get(app.key) ?? window };
        byApp.set(app.key, item);
        items.push(item);
      } else {
        items.push({ key: `window:${window.key}`, window });
      }
    }
    return items;
  }

  private render(): void {
    const root = this.root;
    if (root === null) return;
    const options = this.options;
    const items = this.items();
    const nodes: HTMLElement[] = [];
    nodes.push(h("span", { class: "minimal-ring-band" }));
    nodes.push(h("span", { class: "minimal-ring-disc" }));

    const time = h("div", { class: "minimal-ring-time" });
    const date = h("div", { class: "minimal-ring-date" });
    const status = h("div", { class: "minimal-ring-status" });
    const network = options.networkName();
    const statusButton = (
      iconName: string,
      label: string,
      action: () => void,
      badge = 0,
    ): HTMLButtonElement => {
      const button = h("button", {
        class: "minimal-ring-status-button",
        attrs: { type: "button", title: label, "aria-label": label },
        on: {
          click: (event) => {
            event.stopPropagation();
            this.close();
            action();
          },
        },
      }, icon(iconName, 16)) as HTMLButtonElement;
      if (badge > 0) {
        button.append(h("span", { class: "minimal-ring-badge", text: badge > 99 ? "99+" : String(badge) }));
      }
      return button;
    };
    status.append(
      statusButton(network === "" ? "wifiOff" : "wifi", "Wi-Fi", options.onNetwork),
      statusButton("search", options.i18n.t("launcher.search"), options.onLauncher),
      statusButton("settings", options.i18n.t("control.settings"), options.onSettings),
      statusButton("bell", options.i18n.t("panel.notifications"), options.onNotifications,
        options.notificationCount()),
      statusButton("power", options.i18n.t("control.power"), options.onPower),
    );

    const workspace = options.activeWorkspace();
    const workspaceCount = Math.max(1, options.workspaceCount());
    const dial = h("div", {
      class: "minimal-ring-dial",
      attrs: {
        role: "slider",
        tabindex: "0",
        "aria-label": options.i18n.t("panel.workspaces"),
        "aria-valuemin": "1",
        "aria-valuemax": String(workspaceCount),
        "aria-valuenow": String(workspace),
        title: options.i18n.t("ws.workspace", { n: workspace }),
      },
    }, h("span", { class: "minimal-ring-dial-notch" })) as HTMLElement;
    dial.append(h("b", { class: "minimal-ring-dial-label", text: String(workspace) }));
    dial.style.setProperty("--dial-angle", `${this.dialAngle}deg`);
    this.bindDial(dial, workspace, workspaceCount);

    const center = h("div", { class: "minimal-ring-center" },
      time, date, dial, status);
    nodes.push(center);

    const count = Math.min(items.length, MAX_APPS);
    items.slice(0, count).forEach((item, index) => {
      const angle = -90 + (360 / Math.max(1, count)) * index;
      const app = item.app;
      const window = item.window;
      const title = app?.name ?? window?.title ?? "?";
      const labelAbove = angle < -45 && angle > -135;
      const pinned = app !== undefined && options.pinned().some((key) => options.catalog.get(key)?.key === app.key);
      const pinHint = options.i18n.t(pinned ? "ring.unpin" : "ring.pin");
      const button = h("button", {
        class: `minimal-ring-app${labelAbove ? " label-above" : ""}${window !== undefined ? " running" : ""}${window?.minimized === true ? " minimized" : ""}${window?.key !== undefined && window.key === this.focusedKey() ? " focused" : ""}`.trim(),
        attrs: {
          type: "button",
          title: `${title}${window?.minimized === true ? " · " + options.i18n.t("wm.minimized") : ""}${app !== undefined ? " · " + pinHint : ""}`,
          "aria-label": title,
          "data-label": title.length > 32 ? `${title.slice(0, 30)}…` : title,
        },
        style: {
          transform: `translate(-50%, -50%) rotate(${angle}deg) translate(${RING_RADIUS}px) rotate(${-angle}deg)`,
        },
        on: {
          click: (event) => {
            event.stopPropagation();
            this.close();
            if (window !== undefined) options.onFocusWindow(window);
            else if (app !== undefined) options.onLaunchApp(app);
          },
          contextmenu: (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (app !== undefined) {
              options.onTogglePin(app);
              this.refresh();
            }
          },
        },
      }, app !== undefined
        ? options.appIcon(app, 30)
        : h("span", { class: "minimal-ring-letter", text: title.slice(0, 1).toUpperCase() }));
      if (window !== undefined) {
        button.append(h("span", { class: "minimal-ring-running" }));
      }
      if (pinned) button.append(h("span", { class: "minimal-ring-pin" }));
      button.style.setProperty("--ring-index", String(index));
      nodes.push(button);
    });
    if (items.length > count) {
      const more = h("button", {
        class: "minimal-ring-app minimal-ring-more",
        attrs: { type: "button", title: options.i18n.t("launcher.search") },
        style: {
          transform: `translate(-50%, -50%) rotate(0deg) translate(${RING_RADIUS}px) rotate(0deg)`,
        },
        on: {
          click: (event) => {
            event.stopPropagation();
            this.close();
            options.onLauncher();
          },
        },
      }, icon("grid", 20)) as HTMLButtonElement;
      more.style.setProperty("--ring-index", String(count));
      nodes.push(more);
    }
    if (items.length === 0) {
      nodes.push(h("div", { class: "minimal-ring-empty", text: options.i18n.t("launcher.noResults") }));
    }
    root.replaceChildren(...nodes);
    this.updateTime();
  }

  private focusedKey(): string {
    return this.options.focusedKey();
  }

  private bindDial(dial: HTMLElement, startWorkspace: number, count: number): void {
    let startAngle = 0;
    let lastAngle = 0;
    let accumulated = 0;
    let moved = false;
    let current = startWorkspace;
    const threshold = (Math.PI * 2) / Math.max(1, count) / 2;
    const angleAt = (event: PointerEvent): number => {
      const rect = dial.getBoundingClientRect();
      return Math.atan2(
        event.clientY - (rect.top + rect.height / 2),
        event.clientX - (rect.left + rect.width / 2),
      );
    };
    dial.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      dial.setPointerCapture(event.pointerId);
      startAngle = angleAt(event);
      lastAngle = startAngle;
      accumulated = 0;
      moved = false;
      const move = (movedEvent: PointerEvent): void => {
        const angle = angleAt(movedEvent);
        let delta = angle - lastAngle;
        if (delta > Math.PI) delta -= Math.PI * 2;
        if (delta < -Math.PI) delta += Math.PI * 2;
        lastAngle = angle;
        accumulated += delta;
        this.dialAngle += (delta * 180) / Math.PI;
        dial.style.setProperty("--dial-angle", `${this.dialAngle}deg`);
        if (Math.abs(accumulated) >= threshold) {
          const step = accumulated > 0 ? 1 : -1;
          current = wrap(current + step, count);
          accumulated = 0;
          moved = true;
          this.options.onWorkspace(current);
          const label = dial.querySelector<HTMLElement>(".minimal-ring-dial-label");
          if (label !== null) label.textContent = String(current);
          dial.setAttribute("aria-valuenow", String(current));
          dial.title = this.options.i18n.t("ws.workspace", { n: current });
        }
      };
      const up = (upEvent: PointerEvent): void => {
        dial.removeEventListener("pointermove", move);
        dial.removeEventListener("pointerup", up);
        dial.removeEventListener("pointercancel", up);
        try {
          dial.releasePointerCapture(upEvent.pointerId);
        } catch {
          // The pointer may already be released.
        }
        if (!moved) {
          this.close();
          this.options.onLauncher();
        }
      };
      dial.addEventListener("pointermove", move);
      dial.addEventListener("pointerup", up);
      dial.addEventListener("pointercancel", up);
    });
    dial.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        this.close();
        this.options.onLauncher();
      } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        current = wrap(current + 1, count);
        this.options.onWorkspace(current);
        this.refresh();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        current = wrap(current - 1, count);
        this.options.onWorkspace(current);
        this.refresh();
      }
    });
  }

  private updateTime(): void {
    const root = this.root;
    if (root === null) return;
    const now = new Date();
    const time = root.querySelector<HTMLElement>(".minimal-ring-time");
    const date = root.querySelector<HTMLElement>(".minimal-ring-date");
    if (time !== null) {
      time.textContent = now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    }
    if (date !== null) {
      date.textContent = now.toLocaleDateString(undefined, {
        weekday: "short", day: "2-digit", month: "short",
      });
    }
  }
}
