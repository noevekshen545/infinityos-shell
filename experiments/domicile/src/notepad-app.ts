import { h, icon, replace } from "./dom";
import { ShellApi } from "./shell-api";
import { renderMarkdown } from "./notepad-markdown";
import "./notepad-app.css";

type Lang = "ru" | "en";

type ConfirmOptions = {
  title: string;
  message: string;
  detail?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
};

type Options = {
  api: ShellApi;
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify?: (message: string) => void;
  confirm?: (options: ConfirmOptions) => Promise<boolean>;
  close?: () => void;
  initialPath?: string;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const asText = (value: unknown): string => (typeof value === "string" ? value : "");

const basename = (path: string): string => {
  const name = path.split("/").pop() ?? path;
  return name === "" ? path : name;
};

export class NotepadApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private path = "";
  private content = "";
  private savedContent = "";
  private previewVisible = false;
  private menuOpen = false;
  private busy = false;
  private started = false;
  private status = "";
  private statusTone: "info" | "good" | "bad" = "info";
  private initialPath: string;
  private editorEl: HTMLTextAreaElement | null = null;
  private previewEl: HTMLElement | null = null;
  private bodyEl: HTMLElement | null = null;
  private fileNameEl: HTMLElement | null = null;
  private dirtyEl: HTMLElement | null = null;
  private statsEl: HTMLElement | null = null;
  private saveStateEl: HTMLElement | null = null;
  private messageEl: HTMLElement | null = null;
  private menuHost: HTMLElement | null = null;
  private menuOutside: ((event: PointerEvent) => void) | null = null;

  constructor(options: Options) {
    this.options = options;
    this.initialPath = options.initialPath ?? "";
    this.root = h("div", { class: "notepad-app" });
    this.root.addEventListener("keydown", (event) => this.onKey(event));
  }

  /** Close an open menu and detach its global pointer listener on window close. */
  destroy(): void {
    this.closeMenu();
    this.removeMenuOutside();
    this.root.replaceChildren();
  }

  element(): HTMLElement {
    return this.root;
  }

  async open(): Promise<void> {
    if (!this.started) {
      this.started = true;
      if (this.initialPath !== "") {
        await this.loadPath(this.initialPath);
      } else {
        this.render();
        this.focusEditor();
      }
      return;
    }
    this.render();
    this.focusEditor();
  }

  async openPath(path: string): Promise<void> {
    if (path === "") return;
    if (!(await this.mayDiscard())) return;
    await this.loadPath(path);
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private displayName(): string {
    return this.path === "" ? this.l("Без имени", "Untitled") : basename(this.path);
  }

  private dirty(): boolean {
    return this.content !== this.savedContent;
  }

  private render(): void {
    this.fileNameEl = h("b", { class: "np-name", text: this.displayName() });
    this.dirtyEl = h("span", {
      class: "np-dirty",
      text: "●",
      attrs: { title: this.l("Не сохранено", "Unsaved") },
    });
    this.statsEl = h("span", { class: "np-stats" });
    this.saveStateEl = h("span", { class: "np-save" });
    this.messageEl = h("span", { class: "np-message" });
    this.menuHost = h("div", { class: "np-menu-host" });

    const menuButton = h("button", {
      class: "np-mark np-menu-button",
      attrs: {
        type: "button",
        title: this.l("Меню блокнота", "Notepad menu"),
        "aria-label": this.l("Меню блокнота", "Notepad menu"),
        "aria-haspopup": "menu",
        "aria-expanded": String(this.menuOpen),
      },
      on: {
        click: (event) => {
          event.stopPropagation();
          this.toggleMenu();
        },
      },
    }, icon("file", 18)) as HTMLButtonElement;

    const header = h(
      "header",
      { class: "np-head" },
      h(
        "div",
        { class: "np-brand" },
        menuButton,
        h(
          "div",
          { class: "np-file" },
          h("div", { class: "np-name-row" }, this.fileNameEl, this.dirtyEl),
          h("span", { class: "np-sub", text: this.l("Блокнот", "Notepad") }),
        ),
      ),
      this.menuHost,
    );

    const body = h("div", {
      class: "np-body",
      attrs: { "data-preview": this.previewVisible ? "on" : "off" },
    });
    this.bodyEl = body;
    const editor = h("textarea", {
      class: "np-editor",
      attrs: {
        spellcheck: "false",
        placeholder: this.l("Начните печатать…", "Start typing…"),
      },
    }) as HTMLTextAreaElement;
    editor.value = this.content;
    editor.addEventListener("input", () => {
      this.content = editor.value;
      this.updateLive();
    });
    this.editorEl = editor;
    body.append(editor);
    this.previewEl = null;
    if (this.previewVisible) this.attachPreview(body);

    const footer = h(
      "footer",
      { class: "np-status" },
      this.statsEl,
      h("span", { class: "np-spacer" }),
      this.messageEl,
      this.saveStateEl,
    );

    replace(this.root, header, body, footer);
    this.updateLive();
    if (this.menuOpen) this.renderMenu();
  }

  private attachPreview(body: HTMLElement): void {
    const preview = h("div", { class: "np-preview" });
    preview.addEventListener("click", (event) => this.onPreviewClick(event));
    this.previewEl = preview;
    body.append(preview);
    this.renderPreview();
  }

  private renderMenu(): void {
    const host = this.menuHost;
    if (host === null) return;
    host.replaceChildren();
    const menu = h("div", { class: "np-menu", attrs: { role: "menu" } });
    const item = (
      iconName: string,
      label: string,
      shortcut: string,
      run: () => void,
      checked = false,
    ): HTMLButtonElement => h("button", {
      class: "np-menu-item",
      attrs: { type: "button", role: "menuitem" },
      on: {
        click: () => {
          this.closeMenu();
          run();
        },
      },
    }, icon(iconName, 14), h("span", { text: label }),
      shortcut === "" ? null : h("span", { class: "np-shortcut", text: shortcut }),
      checked ? h("span", { class: "np-check", text: "✓" }) : null) as HTMLButtonElement;

    menu.append(
      item("check", this.l("Сохранить", "Save"), "Ctrl+S", () => void this.save(false)),
      item("file", this.l("Сохранить как…", "Save as…"), "Ctrl+Shift+S", () => void this.save(true)),
      item("folder", this.l("Открыть…", "Open…"), "Ctrl+O", () => void this.openDialog()),
      item("plus", this.l("Новый", "New"), "Ctrl+N", () => void this.newFile()),
      h("div", { class: "np-menu-sep" }),
      item(
        "eye",
        this.l("Предпросмотр Markdown", "Markdown preview"),
        "",
        () => this.togglePreview(),
        this.previewVisible,
      ),
    );
    host.append(menu);
  }

  private toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
    if (!this.menuOpen) {
      this.closeMenu();
      return;
    }
    this.renderMenu();
    this.installMenuOutside();
    const button = this.root.querySelector(".np-menu-button");
    button?.setAttribute("aria-expanded", "true");
  }

  private closeMenu(): void {
    this.menuOpen = false;
    this.menuHost?.replaceChildren();
    this.removeMenuOutside();
    const button = this.root.querySelector(".np-menu-button");
    button?.setAttribute("aria-expanded", "false");
  }

  private installMenuOutside(): void {
    this.removeMenuOutside();
    const handler = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".np-menu") !== null || target.closest(".np-menu-button") !== null) return;
      this.closeMenu();
    };
    window.addEventListener("pointerdown", handler, true);
    this.menuOutside = handler;
  }

  private removeMenuOutside(): void {
    if (this.menuOutside !== null) {
      window.removeEventListener("pointerdown", this.menuOutside, true);
      this.menuOutside = null;
    }
  }

  private togglePreview(): void {
    this.previewVisible = !this.previewVisible;
    if (this.bodyEl === null) return;
    this.bodyEl.dataset.preview = this.previewVisible ? "on" : "off";
    if (this.previewVisible) {
      if (this.previewEl === null) this.attachPreview(this.bodyEl);
      else this.renderPreview();
    } else if (this.previewEl !== null) {
      this.previewEl.remove();
      this.previewEl = null;
    }
  }

  private updateLive(): void {
    const dirty = this.dirty();
    if (this.fileNameEl !== null) this.fileNameEl.textContent = this.displayName();
    if (this.dirtyEl !== null) this.dirtyEl.hidden = !dirty;
    if (this.statsEl !== null) this.statsEl.textContent = this.statsText();
    if (this.saveStateEl !== null) {
      this.saveStateEl.textContent = this.busy
        ? this.l("Сохраняю…", "Saving…")
        : dirty
          ? this.l("Не сохранено", "Unsaved")
          : this.l("Сохранено", "Saved");
      this.saveStateEl.dataset.tone = dirty ? "warn" : "good";
    }
    if (this.messageEl !== null) {
      this.messageEl.textContent = this.status;
      this.messageEl.hidden = this.status === "";
      this.messageEl.dataset.tone = this.statusTone;
    }
    if (this.previewEl !== null) this.renderPreview();
  }

  private statsText(): string {
    const lines = this.content === "" ? 0 : this.content.split("\n").length;
    const words = this.content.trim() === "" ? 0 : this.content.trim().split(/\s+/).length;
    return `${lines} ${this.l("стр.", "lines")} · ${words} ${this.l("слов", "words")} · ${this.content.length} ${this.l("симв.", "chars")} · UTF-8`;
  }

  private renderPreview(): void {
    if (this.previewEl === null) return;
    if (this.content.trim() === "") {
      this.previewEl.innerHTML = `<div class="np-preview-empty">${this.l(
        "Предпросмотр Markdown появится здесь",
        "The Markdown preview appears here",
      )}</div>`;
      return;
    }
    this.previewEl.innerHTML = renderMarkdown(this.content);
  }

  private onPreviewClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest("a");
    if (link === null) return;
    event.preventDefault();
    const href = link.getAttribute("href") ?? "";
    if (/^(https?:|mailto:)/i.test(href)) {
      void this.options.run(["xdg-open", href]);
    }
  }

  private focusEditor(): void {
    window.setTimeout(() => this.editorEl?.focus(), 30);
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === "Escape" && this.menuOpen) {
      event.preventDefault();
      this.closeMenu();
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void this.save(event.shiftKey);
      return;
    }
    if (mod && event.key.toLowerCase() === "o") {
      event.preventDefault();
      void this.openDialog();
      return;
    }
    if (mod && event.key.toLowerCase() === "n") {
      event.preventDefault();
      void this.newFile();
      return;
    }
    if (event.key === "Tab" && event.target === this.editorEl) {
      event.preventDefault();
      this.insertAtCursor("  ");
    }
  }

  private insertAtCursor(text: string): void {
    const editor = this.editorEl;
    if (editor === null) return;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.setRangeText(text, start, end, "end");
    this.content = editor.value;
    this.updateLive();
  }

  private async mayDiscard(): Promise<boolean> {
    if (!this.dirty()) return true;
    if (this.options.confirm === undefined) return true;
    return await this.options.confirm({
      title: this.l("Несохранённые изменения", "Unsaved changes"),
      message: this.l(
        "В текущем файле есть несохранённые изменения. Продолжить?",
        "The current file has unsaved changes. Continue?",
      ),
      detail: this.l("Изменения будут потеряны.", "The changes will be lost."),
      confirmText: this.l("Продолжить", "Continue"),
      cancelText: this.l("Отмена", "Cancel"),
      danger: true,
    });
  }

  private async newFile(): Promise<void> {
    if (this.busy || !(await this.mayDiscard())) return;
    this.path = "";
    this.content = "";
    this.savedContent = "";
    this.status = "";
    this.statusTone = "info";
    this.render();
    this.focusEditor();
  }

  private async openDialog(): Promise<void> {
    if (this.busy || !(await this.mayDiscard())) return;
    try {
      const output = await this.options.run([
        "zenity", "--file-selection",
        `--title=${this.l("Открыть текстовый файл", "Open a text file")}`,
        `--file-filter=${this.l("Текст и Markdown", "Text and Markdown")} | *.txt *.md *.markdown *.mdown *.mkd`,
        `--file-filter=${this.l("Все файлы", "All files")} | *`,
      ]);
      const path = output.trim().split("\n").pop()?.trim() ?? "";
      if (path === "") return;
      await this.loadPath(path);
    } catch {
      // The dialog was cancelled.
    }
  }

  private async loadPath(path: string): Promise<void> {
    const result = await this.options.api.get<Record<string, unknown>>(
      `/api/files/read?path=${encodeURIComponent(path)}`,
      { timeoutSeconds: 30 },
    );
    if (!result.ok || result.value === null) {
      this.status = result.error || this.l("Не удалось открыть файл", "Could not open the file");
      this.statusTone = "bad";
      this.render();
      return;
    }
    const value = asRecord(result.value);
    if (value.ok !== true) {
      this.status = asText(value.error) || this.l("Не удалось открыть файл", "Could not open the file");
      this.statusTone = "bad";
      this.render();
      return;
    }
    this.path = path;
    this.content = asText(value.content);
    this.savedContent = this.content;
    this.status = value.truncated === true
      ? this.l("Файл больше 512 КБ и открыт частично", "The file is larger than 512 KB and was opened partially")
      : "";
    this.statusTone = "info";
    this.render();
    this.focusEditor();
  }

  private async save(as: boolean): Promise<void> {
    if (this.busy) return;
    let path = this.path;
    if (path === "" || as) {
      try {
        const home = (await this.options.run(["sh", "-c", 'printf %s "$HOME"'])).trim();
        const extension = this.previewVisible ? "md" : "txt";
        const name = this.path === ""
          ? `${this.l("Блокнот", "Notepad")}.${extension}`
          : basename(this.path);
        const suggested = home === "" ? name : `${home}/${name}`;
        const output = await this.options.run([
          "zenity", "--file-selection", "--save", "--confirm-overwrite",
          `--title=${this.l("Сохранить файл", "Save file")}`,
          `--filename=${suggested}`,
          `--file-filter=${this.l("Markdown", "Markdown")} | *.md *.markdown`,
          `--file-filter=${this.l("Текст", "Text")} | *.txt`,
        ]);
        path = output.trim().split("\n").pop()?.trim() ?? "";
      } catch {
        return;
      }
      if (path === "") return;
      if (!/\.[a-z0-9]+$/i.test(path)) path += this.previewVisible ? ".md" : ".txt";
    }

    this.busy = true;
    this.status = "";
    this.updateLive();
    try {
      const result = await this.options.api.post<Record<string, unknown>>(
        "/api/files/write",
        { path, content: this.content },
        { timeoutSeconds: 30 },
      );
      const value = result.value === null ? {} : asRecord(result.value);
      if (!result.ok || value.ok !== true) {
        this.status = result.error || asText(value.error) || this.l("Не удалось сохранить файл", "Could not save the file");
        this.statusTone = "bad";
        return;
      }
      this.path = path;
      this.savedContent = this.content;
      this.status = this.l("Сохранено", "Saved");
      this.statusTone = "good";
      this.options.notify?.(this.l("Файл сохранён", "File saved"));
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
      this.statusTone = "bad";
    } finally {
      this.busy = false;
      this.updateLive();
    }
  }
}
