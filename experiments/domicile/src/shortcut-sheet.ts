/**
 * Keyboard shortcut cheat sheet.
 *
 * Opened with Meta+K. Lists every configurable shell shortcut with the
 * user's current bindings, plus the workspace and layout chords handled by
 * the window manager/compositor. Search filters by action or chord.
 */
import { DEFAULT_SHORTCUTS, type ShortcutMap } from "./core";
import { h, icon } from "./dom";
import "./shortcut-sheet.css";

type ShortcutGroup = {
  id: string;
  title: string;
  actions: readonly string[];
  extras?: readonly { keys: string; label: string }[];
};

const GROUPS: readonly ShortcutGroup[] = [
  {
    id: "navigation",
    title: "shortcut.group.navigation",
    actions: ["launcher", "launcherAlt", "overview", "overviewPrev", "shortcuts", "settings"],
  },
  {
    id: "windows",
    title: "shortcut.group.windows",
    actions: [
      "close",
      "maximize",
      "floating",
      "minimize",
      "fullscreen",
      "fullscreenAlias",
      "escape",
      "tiling",
      "focusPrev",
      "focusNext",
      "focusUp",
      "focusDown",
      "tilingScrollPrev",
      "tilingScrollNext",
      "tilingResizePrev",
      "tilingResizeNext",
    ],
    extras: [{ keys: "Meta+Wheel", label: "shortcut.tilingWheel" }],
  },
  {
    id: "workspaces",
    title: "shortcut.group.workspaces",
    actions: [
      "workspacePrev",
      "workspaceNext",
      "workspace1",
      "workspace2",
      "workspace3",
      "workspace4",
      "workspace5",
      "workspace6",
      "workspace7",
      "workspace8",
      "workspace9",
      "moveWorkspace1",
      "moveWorkspace2",
      "moveWorkspace3",
      "moveWorkspace4",
      "moveWorkspace5",
      "moveWorkspace6",
      "moveWorkspace7",
      "moveWorkspace8",
      "moveWorkspace9",
    ],
  },
  {
    id: "system",
    title: "shortcut.group.system",
    actions: ["lock", "notifications", "theme", "wallpaper"],
  },
  {
    id: "tools",
    title: "shortcut.group.tools",
    actions: [
      "terminal",
      "notes",
      "quickNotes",
      "miniAgent",
      "screenshot",
      "screenshotRegion",
      "record",
      "keyboard",
      "readSelection",
      "dictate",
    ],
  },
  {
    id: "keyboard",
    title: "shortcut.group.keyboard",
    actions: ["layout"],
  },
];

const KEY_LABELS: Record<string, string> = {
  meta: "Win",
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  shift_l: "Shift",
  shift_r: "Shift",
  space: "Space",
  return: "Enter",
  enter: "Enter",
  escape: "Esc",
  print: "Print",
};

const keyChips = (chord: string): HTMLElement[] =>
  chord
    .split("+")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => {
      const mapped = KEY_LABELS[part.toLowerCase()];
      const label = mapped ?? (part.length === 1 ? part.toUpperCase() : part);
      return h("kbd", { text: label });
    });

export type ShortcutSheetOptions = {
  host: HTMLElement;
  t: (key: string) => string;
  shortcuts: () => ShortcutMap;
};

export class ShortcutSheet {
  private readonly options: ShortcutSheetOptions;
  private root: HTMLElement | null = null;
  private search: HTMLInputElement | null = null;
  private body: HTMLElement | null = null;
  private outside: ((event: PointerEvent) => void) | null = null;
  private escape: ((event: KeyboardEvent) => void) | null = null;

  constructor(options: ShortcutSheetOptions) {
    this.options = options;
  }

  get isOpen(): boolean {
    return this.root !== null;
  }

  toggle(): void {
    if (this.root !== null) this.close();
    else this.open();
  }

  open(): void {
    if (this.root !== null) return;
    const root = h("div", { class: "shortcut-sheet", attrs: { role: "dialog", "aria-modal": "true" } });
    this.root = root;
    const input = h("input", {
      class: "shortcut-sheet-search-input",
      attrs: {
        type: "search",
        placeholder: this.options.t("shortcut.search"),
        autocomplete: "off",
        spellcheck: "false",
        "aria-label": this.options.t("shortcut.search"),
      },
    }) as HTMLInputElement;
    this.search = input;
    const body = h("div", { class: "shortcut-sheet-body" });
    this.body = body;
    const panel = h(
      "div",
      { class: "shortcut-sheet-panel" },
      h(
        "header",
        { class: "shortcut-sheet-head" },
        h("span", { class: "shortcut-sheet-head-icon" }, icon("keyboard", 18)),
        h(
          "div",
          { class: "shortcut-sheet-heading" },
          h("h2", { text: this.options.t("shortcut.title") }),
          h("p", { text: this.options.t("shortcut.hint") }),
        ),
        h(
          "button",
          {
            class: "shortcut-sheet-close",
            attrs: { type: "button", "aria-label": this.options.t("common.close") },
            on: { click: () => this.close() },
          },
          icon("close", 16),
        ),
      ),
      h(
        "label",
        { class: "shortcut-sheet-search" },
        icon("search", 14),
        input,
      ),
      body,
    );
    root.append(panel);
    root.addEventListener("pointerdown", (event) => {
      if (event.target === root) this.close();
    });
    this.outside = (event: PointerEvent): void => {
      if (this.root === null) return;
      const target = event.target;
      if (target instanceof Node && this.root.contains(target)) return;
      this.close();
    };
    this.escape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.close();
      }
    };
    document.addEventListener("pointerdown", this.outside, true);
    document.addEventListener("keydown", this.escape, true);
    input.addEventListener("input", () => this.renderBody());
    this.options.host.append(root);
    this.renderBody();
    requestAnimationFrame(() => {
      root.classList.add("open");
      input.focus();
    });
  }

  close(): void {
    if (this.root === null) return;
    if (this.outside !== null) document.removeEventListener("pointerdown", this.outside, true);
    if (this.escape !== null) document.removeEventListener("keydown", this.escape, true);
    this.outside = null;
    this.escape = null;
    this.root.remove();
    this.root = null;
    this.search = null;
    this.body = null;
  }

  private renderBody(): void {
    const body = this.body;
    if (body === null) return;
    const query = (this.search?.value ?? "").trim().toLowerCase();
    const compactQuery = query.replace(/[\s+]/g, "");
    const matches = (text: string): boolean => {
      const haystack = `${text} ${text.replace(/\bmeta\b/gi, "win")}`;
      return (
        query === "" ||
        haystack.toLowerCase().includes(query) ||
        haystack.toLowerCase().replace(/[\s+]/g, "").includes(compactQuery)
      );
    };
    const shortcuts = this.options.shortcuts();
    const sections: HTMLElement[] = [];
    for (const group of GROUPS) {
      const rows: HTMLElement[] = [];
      for (const action of group.actions) {
        const chord = shortcuts[action] ?? DEFAULT_SHORTCUTS[action] ?? "";
        if (chord.trim() === "") continue;
        const label = this.options.t(`custom.shortcut.${action}`);
        if (!matches(`${label} ${chord}`)) continue;
        rows.push(
          h(
            "div",
            { class: "shortcut-sheet-row" },
            h("span", { text: label }),
            h("span", { class: "shortcut-sheet-keys" }, ...keyChips(chord)),
          ),
        );
      }
      for (const extra of group.extras ?? []) {
        const label = this.options.t(extra.label);
        if (!matches(`${label} ${extra.keys}`)) continue;
        rows.push(
          h(
            "div",
            { class: "shortcut-sheet-row" },
            h("span", { text: label }),
            h("span", { class: "shortcut-sheet-keys" }, ...keyChips(extra.keys)),
          ),
        );
      }
      if (rows.length === 0) continue;
      sections.push(
        h(
          "section",
          { class: "shortcut-sheet-group" },
          h("h3", { text: this.options.t(group.title) }),
          ...rows,
        ),
      );
    }
    if (sections.length === 0) {
      body.replaceChildren(h("p", { class: "shortcut-sheet-empty", text: this.options.t("shortcut.empty") }));
      return;
    }
    body.replaceChildren(...sections);
  }
}
