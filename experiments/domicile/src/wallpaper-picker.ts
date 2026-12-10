/**
 * Wallpaper library for the shell and customization center.
 *
 * The built-in wallpapers are CSS gradients; images and folders are real
 * paths. There is no native file-picker API in the Domicile SDK, so this
 * module provides a small shell-owned browser built on `find` and the shell's
 * process bridge. The quick picker is the keyboard-first overlay.
 */
import type { SettingsStore, WallpaperName } from "./core";
import { h, icon, replace } from "./dom";
import "./wallpaper-picker.css";

type Lang = "ru" | "en";

const TEXT = {
  ru: {
    title: "Обои",
    chooseImage: "Изображение",
    chooseFolder: "Папка",
    chooseHtml: "HTML-файл",
    chooseWebsite: "Сайт",
    random: "Случайно",
    close: "Закрыть",
    builtin: "Встроенные",
    stock: "Коллекция",
    personal: "Мои обои",
    recent: "Недавние",
    empty: "Нет изображений",
    pickTitle: "Выберите изображение",
    folderTitle: "Выберите папку обоев",
    htmlTitle: "Выберите HTML-файл",
    up: "Наверх",
    go: "Перейти",
    useFolder: "Выбрать эту папку",
    loading: "Открываю папку…",
    failed: "Не удалось прочитать папку",
    emptyFolder: "Пустая папка",
    fileName: "Имя файла",
    hint: "Win+Shift+W — открыть · стрелки — выбор · Esc — закрыть",
  },
  en: {
    title: "Wallpaper",
    chooseImage: "Image",
    chooseFolder: "Folder",
    chooseHtml: "HTML file",
    chooseWebsite: "Website",
    random: "Random",
    close: "Close",
    builtin: "Built-in",
    stock: "Collection",
    personal: "My wallpapers",
    recent: "Recent",
    empty: "No images",
    pickTitle: "Choose an image",
    folderTitle: "Choose a wallpaper folder",
    htmlTitle: "Choose an HTML file",
    up: "Up",
    go: "Go",
    useFolder: "Use this folder",
    loading: "Opening folder…",
    failed: "Could not read the folder",
    emptyFolder: "Empty folder",
    fileName: "File name",
    hint: "Win+Shift+W opens · arrows select · Esc closes",
  },
} as const;

const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "avif",
  "gif",
  "bmp",
]);

const BUILTINS: readonly { id: WallpaperName; name: string; css: string }[] = [
  {
    id: "start",
    name: "Infinity Start",
    css: "radial-gradient(circle at 22% 30%, #1d3a68 0, transparent 48%), radial-gradient(circle at 78% 72%, #2a1450 0, transparent 46%), linear-gradient(150deg, #040811, #0a1020 55%, #05070d)",
  },
  {
    id: "aurora",
    name: "Aurora",
    css: "radial-gradient(circle at 18% 25%, #4d63d8 0, transparent 42%), radial-gradient(circle at 80% 20%, #8b4bd8 0, transparent 38%), linear-gradient(145deg, #07152b, #180d2b 55%, #04121f)",
  },
  {
    id: "midnight",
    name: "Midnight",
    css: "radial-gradient(circle at 28% 20%, #343a7a 0, transparent 44%), radial-gradient(circle at 80% 78%, #25113d 0, transparent 40%), linear-gradient(160deg, #050713, #101329)",
  },
  {
    id: "graphite",
    name: "Graphite",
    css: "radial-gradient(circle at 20% 18%, #626b79 0, transparent 42%), radial-gradient(circle at 82% 72%, #3d4652 0, transparent 38%), linear-gradient(150deg, #14171c, #282e37)",
  },
  {
    id: "ocean",
    name: "Ocean",
    css: "radial-gradient(circle at 22% 20%, #148f9b 0, transparent 45%), radial-gradient(circle at 80% 70%, #1d5b9e 0, transparent 44%), linear-gradient(155deg, #04141b, #0a2438)",
  },
];

const STOCK: readonly { path: string; name: string }[] = [
  { path: "/usr/share/backgrounds/infinityos/collection/cyber-cube.jpg", name: "Cyber Cube" },
  { path: "/usr/share/backgrounds/infinityos/collection/digital-earth.jpg", name: "Digital Earth" },
  { path: "/usr/share/backgrounds/infinityos/collection/red-horizon.jpg", name: "Red Horizon" },
  { path: "/usr/share/backgrounds/infinityos/collection/hybrid-gothica.jpg", name: "Hybrid Gothica" },
  { path: "/usr/share/backgrounds/infinityos/collection/neon-pilot.jpg", name: "Neon Pilot" },
  { path: "/usr/share/backgrounds/infinityos/collection/cyber-sculpture.jpg", name: "Cyber Sculpture" },
];

const STOCK_PREFIX = "/usr/share/backgrounds/infinityos/";

export type WallpaperLibraryItem = {
  path: string;
  name: string;
  kind: "stock" | "personal";
};

const STOCK_NAMES = new Map(STOCK.map((item) => [item.path, item.name]));

export const prettyWallpaperName = (path: string): string => {
  const base = path.split(/[\\/]/).pop() ?? path;
  const stem = base.replace(/\.[^.]+$/, "").replace(/^\d+[-_ ]*/, "");
  const words = stem.replace(/[-_]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return base;
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};

const shq = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

/**
 * Every wallpaper the desktop can show from disk: the shipped collection and
 * the folders the user added.  Scanning here rather than trusting a fixed
 * list is what makes the quick picker show the whole library, including
 * `space/` and images the user put in their own folder.
 */
export async function loadWallpaperLibrary(options: {
  run: (argv: string[]) => Promise<string>;
  folder?: string;
}): Promise<WallpaperLibraryItem[]> {
  const folder = (options.folder ?? "").trim();
  const marker = "__INFINITY_WALLPAPERS__";
  const extra = folder === "" ? "" : ` ${shq(folder)}`;
  const script = [
    'home=$(printf %s "$HOME")',
    `for d in "/usr/share/backgrounds/infinityos" "$home/Pictures/Wallpapers" "$home/Wallpapers" "$home/Pictures"${extra}; do`,
    '  case "$d" in "~/"*) d="$home/${d#\\~/}" ;; esac',
    '  [ -d "$d" ] || continue',
    '  find "$d" -maxdepth 3 -type f \\( -iname "*.jpg" -o -iname "*.jpeg" -o -iname "*.png" -o -iname "*.webp" -o -iname "*.avif" -o -iname "*.bmp" \\) -print 2>/dev/null',
    'done',
    `printf '${marker}\\n'`,
  ].join("\n");
  let raw = "";
  try {
    raw = await options.run(["sh", "-c", script]);
  } catch {
    raw = "";
  }
  const end = raw.indexOf(marker);
  const paths = end < 0
    ? []
    : raw
        .slice(0, end)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== "" && line !== `${STOCK_PREFIX}start.jpg`);
  const items: WallpaperLibraryItem[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    if (seen.has(path)) continue;
    seen.add(path);
    items.push({
      path,
      name: STOCK_NAMES.get(path) ?? prettyWallpaperName(path),
      kind: path.startsWith(STOCK_PREFIX) ? "stock" : "personal",
    });
  }
  // The fixed list is a fallback for a shell whose find failed.  It also keeps
  // the six collection images visible while the real scan is in flight.
  for (const item of STOCK) {
    if (seen.has(item.path)) continue;
    seen.add(item.path);
    items.push({ path: item.path, name: item.name, kind: "stock" });
  }
  items.sort((first, second) => {
    if (first.kind !== second.kind) return first.kind === "stock" ? -1 : 1;
    if (first.kind === "stock") {
      const firstSpace = first.path.includes("/space/") ? 1 : 0;
      const secondSpace = second.path.includes("/space/") ? 1 : 0;
      if (firstSpace !== secondSpace) return firstSpace - secondSpace;
    }
    return first.name.localeCompare(second.name, "ru");
  });
  return items;
}

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
};

const isImage = (name: string): boolean => IMAGE_EXTENSIONS.has(extensionOf(name));

const urlForPath = (path: string): string => {
  const value = path.trim();
  if (/^(https?:|data:)/i.test(value)) return value;
  let local = value;
  if (value.startsWith("file://")) {
    try {
      local = decodeURIComponent(value.slice("file://".length));
    } catch {
      local = value.slice("file://".length);
    }
  }
  const override = (
    globalThis as {
      __INFINITY_WALLPAPER_URL__?: (path: string) => string | undefined;
    }
  ).__INFINITY_WALLPAPER_URL__;
  if (typeof override === "function") {
    const mapped = override(local);
    if (typeof mapped === "string" && mapped !== "") return mapped;
  }
  if (local.startsWith("/")) {
    // CSS/images cannot send X-Infinity-Token and a file:// shell does not
    // send the HttpOnly session cookie.  /api/wallpaper/file is a read-only
    // route restricted to the wallpaper roots; use an absolute URL so it
    // works from both http://127.0.0.1:8787 and a local/custom origin.
    return `http://127.0.0.1:8787/api/wallpaper/file?path=${encodeURIComponent(local)}`;
  }
  return `file:///${local
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")}`;
};

const swatchStyle = (value: string, kind: "builtin" | "image"): string =>
  kind === "builtin" ? `background: ${value};` : `background-image: url("${urlForPath(value)}");`;

export class WallpaperFilePicker {
  private readonly host: HTMLElement;
  private readonly run: (argv: string[]) => Promise<string>;
  private readonly text: (typeof TEXT)[Lang];
  private overlay: HTMLElement | null = null;
  private mode: "image" | "folder" | "html" = "image";
  private path = "~/Pictures";
  private home = "";
  private onPick: ((path: string) => void) | null = null;
  private generation = 0;

  constructor(options: {
    host: HTMLElement;
    lang: Lang;
    run: (argv: string[]) => Promise<string>;
  }) {
    this.host = options.host;
    this.run = options.run;
    this.text = TEXT[options.lang];
  }

  open(
    mode: "image" | "folder" | "html",
    onPick: (path: string) => void,
    start?: string,
  ): void {
    this.mode = mode;
    this.onPick = onPick;
    this.close();
    this.path = start ?? (mode === "folder" ? "~/Pictures" : "~/Pictures");
    this.render();
    void this.load();
  }

  close(): void {
    this.generation += 1;
    this.overlay?.remove();
    this.overlay = null;
  }

  private async homeDir(): Promise<string> {
    if (this.home !== "") return this.home;
    try {
      const value = (await this.run(["sh", "-c", 'printf %s "$HOME"'])).trim();
      if (value !== "") this.home = value;
    } catch {
      // The path field still works with an absolute path.
    }
    return this.home;
  }

  private expand(path: string): string {
    const value = path.trim();
    if (value.startsWith("~/") && this.home !== "") {
      return `${this.home}${value.slice(1)}`;
    }
    return value;
  }

  private render(): void {
    const pathInput = h("input", {
      class: "wallpaper-picker-path",
      attrs: { type: "text", value: this.path, spellcheck: "false" },
    }) as HTMLInputElement;
    const list = h("div", { class: "wallpaper-picker-list" });
    const status = h("p", { class: "wallpaper-picker-status", text: this.text.loading });
    const up = h("button", {
      class: "secondary-button",
      text: this.text.up,
      attrs: { type: "button" },
      on: { click: () => this.navigate("..") },
    });
    const useFolder = h("button", {
      class: "primary-button",
      text: this.text.useFolder,
      attrs: { type: "button" },
      on: {
        click: () => {
          const picked = this.path;
          this.onPick?.(picked);
          this.close();
        },
      },
    });
    const go = h("button", {
      class: "secondary-button",
      text: this.text.go,
      attrs: { type: "button" },
      on: {
        click: () => {
          this.path = pathInput.value.trim() || this.path;
          void this.load();
        },
      },
    });
    pathInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.path = pathInput.value.trim() || this.path;
      void this.load();
    });
    const title = h("h2", {
      text: this.mode === "folder" ? this.text.folderTitle : this.mode === "html" ? this.text.htmlTitle : this.text.pickTitle,
    });
    const close = h("button", {
      class: "icon-button",
      attrs: { type: "button", "aria-label": this.text.close },
      on: { click: () => this.close() },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    });
    const dialog = h(
      "section",
      { class: "wallpaper-picker-dialog", attrs: { role: "dialog", "aria-modal": "true" } },
      h("header", { class: "wallpaper-picker-head" }, h("div", {}, h("small", { text: "InfinityOS" }), title), close),
      h(
        "div",
        { class: "wallpaper-picker-bar" },
        pathInput,
        go,
        up,
      ),
      list,
      h("footer", { class: "wallpaper-picker-foot" }, status, this.mode === "folder" ? useFolder : null),
    );
    this.overlay = h(
      "div",
      { class: "wallpaper-picker-overlay" },
      dialog,
    );
    this.overlay.addEventListener("pointerdown", (event) => {
      if (event.target === this.overlay) this.close();
    });
    this.host.append(this.overlay);
    requestAnimationFrame(() => pathInput.focus());
  }

  private navigate(relative: string): void {
    const base = this.expand(this.path).replace(/\/+$/, "");
    this.path = relative === ".." ? base.replace(/\/[^/]*$/, "") || "/" : relative;
    void this.load();
  }

  private async load(): Promise<void> {
    const overlay = this.overlay;
    if (overlay === null) return;
    const generation = ++this.generation;
    const status = overlay.querySelector<HTMLElement>(".wallpaper-picker-status");
    const list = overlay.querySelector<HTMLElement>(".wallpaper-picker-list");
    if (status === null || list === null) return;
    status.textContent = this.text.loading;
    list.replaceChildren();
    const home = await this.homeDir();
    if (generation !== this.generation || this.overlay !== overlay) return;
    if (this.path === "~/Pictures" && home !== "") this.path = `${home}/Pictures`;
    const path = this.expand(this.path) || home || "/";
    this.path = path;
    const input = overlay.querySelector<HTMLInputElement>(".wallpaper-picker-path");
    if (input !== null) input.value = path;
    const marker = "__WALLPAPER_OK__";
    const script = `d=${shq(path)}; find "$d" -mindepth 1 -maxdepth 1 ! -name ".*" -printf "%f\\000%y\\000" 2>/dev/null && printf "${marker}\\000"`;
    let raw = "";
    try {
      raw = await this.run(["sh", "-c", script]);
    } catch {
      raw = "";
    }
    if (generation !== this.generation || this.overlay !== overlay) return;
    const end = raw.indexOf(marker);
    if (end < 0) {
      if (home !== "" && path !== home) {
        this.path = home;
        void this.load();
        return;
      }
      status.textContent = this.text.failed;
      return;
    }
    const parts = raw.slice(0, end).split("\0");
    const entries: { name: string; directory: boolean }[] = [];
    for (let index = 0; index + 1 < parts.length; index += 2) {
      const name = parts[index] ?? "";
      const kind = parts[index + 1] ?? "";
      if (name !== "") entries.push({ name, directory: kind === "d" });
    }
    entries.sort((first, second) => {
      if (first.directory !== second.directory) return first.directory ? -1 : 1;
      return first.name.localeCompare(second.name, "ru");
    });
    const visible = entries.filter((entry) =>
      entry.directory
        ? true
        : this.mode === "image"
          ? isImage(entry.name)
          : this.mode === "html"
            ? /\.(html?|xhtml)$/i.test(entry.name)
            : false,
    );
    if (visible.length === 0) {
      list.append(h("p", { class: "wallpaper-picker-empty", text: this.text.empty }));
    }
    for (const entry of visible) {
      const fullPath = `${path.replace(/\/+$/, "")}/${entry.name}`;
      const preview = h("span", {
        class: "wallpaper-picker-row-icon",
        ...(entry.directory
          ? {}
          : {
              style: `background-image: url("${urlForPath(fullPath).replace(/"/g, "%22")}")`,
            }),
      });
      if (entry.directory) preview.append(icon("folder", 16));
      const button = h(
        "button",
        {
          class: `wallpaper-picker-row ${entry.directory ? "is-folder" : "is-image"}`,
          attrs: { type: "button", title: fullPath },
          on: {
            click: () => {
              if (entry.directory) {
                this.path = fullPath;
                void this.load();
              } else {
                this.onPick?.(fullPath);
                this.close();
              }
            },
          },
        },
        preview,
        h("span", { text: entry.name }),
      );
      list.append(button);
    }
    status.textContent = `${visible.length} / ${path}`;
  }
}

export type FilePickerResult =
  | { status: "picked"; path: string }
  | { status: "cancelled" }
  | { status: "unavailable" };

export type FilePickerRequest = {
  title: string;
  mode: "open" | "save";
  /** Suggested absolute path, `~/` path or a bare file name. */
  value?: string;
  confirmText?: string;
  cancelText?: string;
};

const splitSuggestedPath = (value: string): { directory: string; name: string } => {
  const trimmed = value.trim();
  if (trimmed.startsWith("~/")) {
    return { directory: "~/", name: trimmed.slice(2) };
  }
  const slash = trimmed.lastIndexOf("/");
  if (slash >= 0) {
    const directory = trimmed.slice(0, slash);
    return { directory: directory === "" ? "/" : directory, name: trimmed.slice(slash + 1) };
  }
  return { directory: "~/", name: trimmed };
};

/**
 * Shell-owned path picker used by apps that must not hand focus to an
 * external zenity/yad window.  The dialog is mounted in the caller's host
 * (normally `.dialog-layer`, which lives above windows and other overlays),
 * shows real directories/files and returns a path promise.
 */
export class FilePickerDialog {
  private readonly host: HTMLElement;
  private readonly run: (argv: string[]) => Promise<string>;
  private readonly text: (typeof TEXT)[Lang];
  private overlay: HTMLElement | null = null;
  private path = "~/";
  private home = "";
  private generation = 0;
  private title = "";
  private save = false;
  private name = "";
  private confirmLabel = "Open";
  private cancelLabel = "Cancel";
  private resolvePick: ((result: FilePickerResult) => void) | null = null;

  constructor(options: {
    host: HTMLElement;
    lang: Lang;
    run: (argv: string[]) => Promise<string>;
  }) {
    this.host = options.host;
    this.run = options.run;
    this.text = TEXT[options.lang];
  }

  open(request: FilePickerRequest): Promise<FilePickerResult> {
    this.close();
    if (!this.host.isConnected) {
      return Promise.resolve({ status: "unavailable" });
    }
    const suggested = splitSuggestedPath(request.value ?? "");
    this.title = request.title;
    this.save = request.mode === "save";
    this.confirmLabel = request.confirmText ?? (this.save ? "Save" : "Open");
    this.cancelLabel = request.cancelText ?? this.text.close;
    this.path = suggested.directory;
    this.name = suggested.name;
    return new Promise<FilePickerResult>((resolve) => {
      this.resolvePick = resolve;
      this.render();
      void this.load();
    });
  }

  close(): void {
    this.settle({ status: "cancelled" });
  }

  private settle(result: FilePickerResult): void {
    const resolve = this.resolvePick;
    this.resolvePick = null;
    this.generation += 1;
    this.overlay?.remove();
    this.overlay = null;
    resolve?.(result);
  }

  private finish(path: string): void {
    this.settle({ status: "picked", path });
  }

  private async homeDir(): Promise<string> {
    if (this.home !== "") return this.home;
    try {
      const value = (await this.run(["sh", "-c", 'printf %s "$HOME"'])).trim();
      if (value !== "") this.home = value;
    } catch {
      // The path field still works with an absolute path.
    }
    return this.home;
  }

  private expand(value: string): string {
    const trimmed = value.trim();
    if (trimmed === "~") return this.home === "" ? trimmed : this.home;
    if (trimmed.startsWith("~/") && this.home !== "") {
      return `${this.home}${trimmed.slice(1)}`;
    }
    return trimmed;
  }

  private currentName(): string {
    return this.overlay?.querySelector<HTMLInputElement>(".file-picker-name")?.value.trim()
      ?? this.name;
  }

  private submit(): void {
    const name = this.currentName();
    if (name === "") {
      this.overlay?.querySelector<HTMLInputElement>(".file-picker-name")?.focus();
      return;
    }
    this.finish(name.startsWith("/") ? name : `${this.expand(this.path).replace(/\/+$/, "")}/${name}`);
  }

  private render(): void {
    const pathInput = h("input", {
      class: "wallpaper-picker-path",
      attrs: { type: "text", value: this.path, spellcheck: "false" },
    }) as HTMLInputElement;
    const list = h("div", { class: "wallpaper-picker-list" });
    const status = h("p", { class: "wallpaper-picker-status", text: this.text.loading });
    const up = h("button", {
      class: "secondary-button",
      text: this.text.up,
      attrs: { type: "button" },
      on: { click: () => this.navigate("..") },
    });
    const go = h("button", {
      class: "secondary-button",
      text: this.text.go,
      attrs: { type: "button" },
      on: {
        click: () => {
          this.path = pathInput.value.trim() || this.path;
          void this.load();
        },
      },
    });
    pathInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.path = pathInput.value.trim() || this.path;
      void this.load();
    });
    const nameInput = this.save
      ? (h("input", {
          class: "wallpaper-picker-path file-picker-name",
          attrs: {
            type: "text",
            value: this.name,
            placeholder: this.text.fileName,
            spellcheck: "false",
            "aria-label": this.text.fileName,
          },
        }) as HTMLInputElement)
      : null;
    nameInput?.addEventListener("input", () => {
      this.name = nameInput.value;
    });
    nameInput?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.submit();
    });
    const cancel = h("button", {
      class: "secondary-button",
      text: this.cancelLabel,
      attrs: { type: "button" },
      on: { click: () => this.close() },
    });
    const confirm = this.save
      ? h("button", {
          class: "primary-button",
          text: this.confirmLabel,
          attrs: { type: "button" },
          on: { click: () => this.submit() },
        })
      : null;
    const title = h("h2", { text: this.title });
    const close = h("button", {
      class: "icon-button",
      attrs: { type: "button", "aria-label": this.cancelLabel },
      on: { click: () => this.close() },
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    });
    const dialog = h(
      "section",
      { class: "wallpaper-picker-dialog file-picker-dialog", attrs: { role: "dialog", "aria-modal": "true" } },
      h("header", { class: "wallpaper-picker-head" }, h("div", {}, h("small", { text: "InfinityOS" }), title), close),
      h("div", { class: "wallpaper-picker-bar" }, pathInput, go, up),
      list,
      h(
        "footer",
        { class: "wallpaper-picker-foot" },
        status,
        h("div", { class: "file-picker-actions" }, nameInput, cancel, confirm),
      ),
    );
    this.overlay = h("div", { class: "wallpaper-picker-overlay file-picker-overlay" }, dialog);
    this.overlay.addEventListener("pointerdown", (event) => {
      if (event.target === this.overlay) this.close();
    });
    this.overlay.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });
    this.host.append(this.overlay);
    requestAnimationFrame(() => (nameInput ?? pathInput).focus());
  }

  private navigate(relative: string): void {
    const base = this.expand(this.path).replace(/\/+$/, "");
    this.path = relative === ".." ? base.replace(/\/[^/]*$/, "") || "/" : relative;
    void this.load();
  }

  private async load(): Promise<void> {
    const overlay = this.overlay;
    if (overlay === null) return;
    const generation = ++this.generation;
    const status = overlay.querySelector<HTMLElement>(".wallpaper-picker-status");
    const list = overlay.querySelector<HTMLElement>(".wallpaper-picker-list");
    if (status === null || list === null) return;
    status.textContent = this.text.loading;
    list.replaceChildren();
    const home = await this.homeDir();
    if (generation !== this.generation || this.overlay !== overlay) return;
    if ((this.path === "~/" || this.path === "~") && home !== "") this.path = home;
    const path = this.expand(this.path) || home || "/";
    this.path = path;
    const input = overlay.querySelector<HTMLInputElement>(".wallpaper-picker-path");
    if (input !== null) input.value = path;
    const marker = "__FILE_PICKER_OK__";
    const script = `d=${shq(path)}; find "$d" -mindepth 1 -maxdepth 1 ! -name ".*" -printf "%f\\000%y\\000" 2>/dev/null && printf "${marker}\\000"`;
    let raw = "";
    try {
      raw = await this.run(["sh", "-c", script]);
    } catch {
      raw = "";
    }
    if (generation !== this.generation || this.overlay !== overlay) return;
    const end = raw.indexOf(marker);
    if (end < 0) {
      if (home !== "" && path !== home) {
        this.path = home;
        void this.load();
        return;
      }
      status.textContent = this.text.failed;
      return;
    }
    const parts = raw.slice(0, end).split("\0");
    const entries: { name: string; directory: boolean }[] = [];
    for (let index = 0; index + 1 < parts.length; index += 2) {
      const name = parts[index] ?? "";
      const kind = parts[index + 1] ?? "";
      if (name !== "") entries.push({ name, directory: kind === "d" });
    }
    entries.sort((first, second) => {
      if (first.directory !== second.directory) return first.directory ? -1 : 1;
      return first.name.localeCompare(second.name, "ru");
    });
    for (const entry of entries) {
      const fullPath = `${path.replace(/\/+$/, "")}/${entry.name}`;
      const preview = h("span", { class: "wallpaper-picker-row-icon" });
      preview.append(icon(entry.directory ? "folder" : "file", 16));
      const button = h(
        "button",
        {
          class: `wallpaper-picker-row ${entry.directory ? "is-folder" : "is-file"}`,
          attrs: { type: "button", title: fullPath },
          on: {
            click: () => {
              if (entry.directory) {
                this.path = fullPath;
                void this.load();
              } else if (this.save) {
                this.name = entry.name;
                const nameInput = overlay.querySelector<HTMLInputElement>(".file-picker-name");
                if (nameInput !== null) nameInput.value = entry.name;
              } else {
                this.finish(fullPath);
              }
            },
          },
        },
        preview,
        h("span", { text: entry.name }),
      );
      list.append(button);
    }
    if (entries.length === 0) {
      list.append(h("p", { class: "wallpaper-picker-empty", text: this.text.emptyFolder }));
    }
    status.textContent = `${entries.length} / ${path}`;
  }
}

export class WallpaperQuickPicker {
  private readonly host: HTMLElement;
  private readonly settings: SettingsStore;
  private readonly text: (typeof TEXT)[Lang];
  private readonly run: (argv: string[]) => Promise<string>;
  private readonly onBrowseImage: () => void;
  private readonly onBrowseFolder: () => void;
  private readonly onBrowseHtml: () => void;
  private readonly onBrowseWebsite: () => void;
  private readonly onRandom: () => void;
  private root: HTMLElement | null = null;
  private bodyEl: HTMLElement | null = null;
  private library: WallpaperLibraryItem[] = STOCK.map((item) => ({
    path: item.path,
    name: item.name,
    kind: "stock",
  }));
  private loading = false;

  constructor(options: {
    host: HTMLElement;
    lang: Lang;
    settings: SettingsStore;
    run: (argv: string[]) => Promise<string>;
    onBrowseImage: () => void;
    onBrowseFolder: () => void;
    onBrowseHtml: () => void;
    onBrowseWebsite: () => void;
    onRandom: () => void;
  }) {
    this.host = options.host;
    this.settings = options.settings;
    this.text = TEXT[options.lang];
    this.run = options.run;
    this.onBrowseImage = options.onBrowseImage;
    this.onBrowseFolder = options.onBrowseFolder;
    this.onBrowseHtml = options.onBrowseHtml;
    this.onBrowseWebsite = options.onBrowseWebsite;
    this.onRandom = options.onRandom;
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
    // Drop last session's personal images; the folder may have changed.
    this.library = this.library.filter((item) => item.kind === "stock");
    this.root = this.build();
    this.host.append(this.root);
    this.syncSelection();
    requestAnimationFrame(() => {
      this.root?.querySelector<HTMLButtonElement>(".wallpaper-quick-swatch")?.focus();
    });
    void this.loadLibrary();
  }

  private async loadLibrary(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    try {
      const items = await loadWallpaperLibrary({
        run: this.run,
        folder: this.settings.get().wallpaperFolder,
      });
      if (this.root === null) return;
      this.library = items;
      this.renderLibrary();
    } finally {
      this.loading = false;
    }
  }

  close(): void {
    this.root?.remove();
    this.root = null;
    this.bodyEl = null;
  }

  private apply(patch: Record<string, unknown>): void {
    this.settings.set(patch as never);
    this.syncSelection();
  }

  private syncSelection(): void {
    const root = this.root;
    if (root === null) return;
    const settings = this.settings.get();
    for (const button of root.querySelectorAll<HTMLElement>(".wallpaper-quick-swatch")) {
      const kind = button.dataset.kind;
      const value = button.dataset.value ?? "";
      const selected =
        kind === "builtin"
          ? settings.wallpaperMode === "builtin" && settings.wallpaper === value
          : settings.wallpaperMode === "image" && settings.wallpaperImage === value;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    const preview = root.querySelector<HTMLElement>(".wallpaper-quick-preview");
    const label = root.querySelector<HTMLElement>(".wallpaper-quick-preview-label");
    if (label !== null) {
      if (settings.wallpaperMode === "builtin") {
        const builtin = BUILTINS.find((item) => item.id === settings.wallpaper);
        label.textContent = builtin?.name ?? "";
        if (preview !== null) {
          if (builtin?.id === "start") {
            preview.style.background = "";
            preview.style.backgroundImage = "var(--start-wallpaper-image)";
            preview.style.backgroundSize = "cover";
            preview.style.backgroundPosition = "center";
          } else {
            preview.style.backgroundImage = "";
            preview.style.background = builtin?.css ?? "";
          }
        }
      } else if (settings.wallpaperMode === "html") {
        label.textContent = "HTML";
        if (preview !== null) {
          preview.style.backgroundImage = "";
          preview.style.background = "linear-gradient(135deg, #1b2430, #0b1118)";
        }
      } else if (settings.wallpaperMode === "url") {
        label.textContent = settings.wallpaperUrl;
        if (preview !== null) {
          preview.style.backgroundImage = "";
          preview.style.background = "linear-gradient(135deg, #14222e, #081018)";
        }
      } else {
        const path = settings.wallpaperImage;
        label.textContent = path.split(/[\\/]/).pop() ?? path;
        if (preview !== null) {
          preview.style.background = "";
          preview.style.backgroundImage = path === ""
            ? ""
            : `url("${urlForPath(path).replace(/"/g, "%22")}")`;
          preview.style.backgroundSize = "cover";
          preview.style.backgroundPosition = "center";
        }
      }
    }
  }

  private remember(path: string): string[] {
    const current = this.settings.get().wallpaperRecent.filter((item) => item !== path);
    return [path, ...current].slice(0, 8);
  }

  private renderLibrary(): void {
    const body = this.bodyEl;
    if (body === null) return;
    const settings = this.settings.get();
    const stock = this.library.filter((item) => item.kind === "stock");
    const personal = this.library.filter((item) => item.kind === "personal").slice(0, 96);
    const known = new Set(this.library.map((item) => item.path));
    const recent = settings.wallpaperRecent.filter((path) => !known.has(path));
    const swatch = (
      kind: "builtin" | "image",
      value: string,
      name: string,
      css: string,
      patch: Record<string, unknown>,
      selected: boolean,
    ): HTMLElement => {
      const isStart = kind === "builtin" && value === "start";
      const style: Record<string, string> = isStart
        ? {}
        : kind === "builtin"
          ? { background: css }
          : {
              backgroundImage: `url("${urlForPath(value).replace(/"/g, "%22")}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            };
      return h(
        "button",
        {
          class: `wallpaper-quick-swatch${kind === "image" ? " is-image" : ""}${isStart ? " is-start" : ""}${selected ? " selected" : ""}`,
          dataset: { kind, value },
          attrs: {
            type: "button",
            title: name,
            "aria-label": name,
            "aria-pressed": String(selected),
          },
          style,
          on: {
            click: () => this.apply(patch),
          },
        },
        h("span", { class: "wallpaper-quick-name", text: name }),
      );
    };
    const section = (title: string, items: HTMLElement[]): HTMLElement | null =>
      items.length === 0
        ? null
        : h(
            "section",
            { class: "wallpaper-quick-section" },
            h("h3", { text: title }),
            h("div", { class: "wallpaper-quick-grid" }, ...items),
          );
    const builtinSection = section(
      this.text.builtin,
      BUILTINS.map((item) =>
        swatch(
          "builtin",
          item.id,
          item.name,
          item.css,
          { wallpaperMode: "builtin", wallpaper: item.id, wallpaperCustom: true },
          settings.wallpaperMode === "builtin" && settings.wallpaper === item.id,
        ),
      ),
    );
    const stockSection = section(
      this.text.stock,
      stock.map((item) =>
        swatch(
          "image",
          item.path,
          item.name,
          "",
          {
            wallpaperMode: "image",
            wallpaperImage: item.path,
            wallpaperRecent: this.remember(item.path),
            wallpaperCustom: true,
          },
          settings.wallpaperMode === "image" && settings.wallpaperImage === item.path,
        ),
      ),
    );
    const personalSection = section(
      this.text.personal,
      personal.map((item) =>
        swatch(
          "image",
          item.path,
          item.name,
          "",
          {
            wallpaperMode: "image",
            wallpaperImage: item.path,
            wallpaperRecent: this.remember(item.path),
            wallpaperCustom: true,
          },
          settings.wallpaperMode === "image" && settings.wallpaperImage === item.path,
        ),
      ),
    );
    const recentSection = section(
      this.text.recent,
      recent.map((path) =>
        swatch(
          "image",
          path,
          path.split(/[\\/]/).pop() ?? path,
          "",
          {
            wallpaperMode: "image",
            wallpaperImage: path,
            wallpaperRecent: this.remember(path),
            wallpaperCustom: true,
          },
          settings.wallpaperMode === "image" && settings.wallpaperImage === path,
        ),
      ),
    );
    body.replaceChildren(
      ...[builtinSection, stockSection, personalSection, recentSection].filter(
        (block): block is HTMLElement => block !== null,
      ),
    );
    this.syncSelection();
  }

  private build(): HTMLElement {
    const preview = h(
      "div",
      { class: "wallpaper-quick-preview" },
      h("span", { class: "wallpaper-quick-preview-label" }),
    );
    const body = h("div", { class: "wallpaper-quick-body" });
    this.bodyEl = body;
    this.renderLibrary();
    const actions = h(
      "div",
      { class: "wallpaper-quick-actions" },
      h("button", {
        class: "wide-button",
        text: this.text.chooseImage,
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            this.onBrowseImage();
          },
        },
      }),
      h("button", {
        class: "wide-button",
        text: this.text.chooseFolder,
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            this.onBrowseFolder();
          },
        },
      }),
      h("button", {
        class: "wide-button",
        text: this.text.chooseHtml,
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            this.onBrowseHtml();
          },
        },
      }),
      h("button", {
        class: "wide-button",
        text: this.text.chooseWebsite,
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            this.onBrowseWebsite();
          },
        },
      }),
      h("button", {
        class: "wide-button",
        text: this.text.random,
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            this.onRandom();
          },
        },
      }),
      h("button", {
        class: "icon-button wallpaper-quick-done",
        attrs: { type: "button", "aria-label": this.text.close, title: this.text.close },
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        on: { click: () => this.close() },
      }),
    );
    const panel = h(
      "section",
      {
        class: "wallpaper-quick",
        attrs: { role: "dialog", "aria-modal": "true", "aria-label": this.text.title },
      },
      h(
        "header",
        { class: "wallpaper-quick-head" },
        h(
          "span",
          { class: "wallpaper-quick-brand" },
          icon("image", 17),
          h("b", { text: this.text.title }),
        ),
        h("span", { class: "wallpaper-quick-hint", text: this.text.hint }),
      ),
      preview,
      body,
      actions,
    );
    const overlay = h(
      "div",
      {
        class: "wallpaper-quick-overlay",
        attrs: { role: "presentation" },
        on: {
          pointerdown: (event) => {
            if (event.target === overlay) this.close();
          },
        },
      },
      panel,
    );
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.close();
        return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        return;
      }
      const focusable = [...overlay.querySelectorAll<HTMLButtonElement>("button")].filter(
        (button) => !button.disabled && !button.hidden,
      );
      if (focusable.length === 0) return;
      event.preventDefault();
      const current = focusable.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      const next = (current + step + focusable.length) % focusable.length;
      focusable[next]?.focus();
    });
    return overlay;
  }
}

export { BUILTINS, isImage, urlForPath };
