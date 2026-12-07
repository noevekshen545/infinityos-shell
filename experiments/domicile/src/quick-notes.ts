import { h, icon, replace } from "./dom";
import { FloatingPanel } from "./floating-panel";
import { NotesClient, type QuickNote } from "./notes-client";

type Lang = "ru" | "en";

type Options = {
  lang: Lang;
  host: HTMLElement;
  client: NotesClient;
  notify: (message: string) => void;
  openNotes?: () => void;
};

type StatusTone = "idle" | "busy" | "error" | "success";

const TEXT: Record<Lang, Record<string, string>> = {
  ru: {
    title: "Быстрые заметки",
    subtitle: "Сохраняется сразу",
    addPlaceholder: "Новая быстрая заметка…",
    add: "Добавить",
    empty: "Пока нет быстрых заметок.",
    emptyHint: "Запишите мысль — она сохранится автоматически.",
    emptyAction: "Новая заметка",
    loading: "Загружаю…",
    pin: "Закрепить",
    unpin: "Открепить",
    pinPanel: "Закрепить поверх окон",
    unpinPanel: "Открепить",
    pinned: "Закреплено",
    convert: "Превратить в заметку",
    remove: "Удалить",
    close: "Закрыть",
    openNotes: "Открыть заметки",
    saved: "Сохранено",
    saving: "Сохраняю…",
    converted: "Создана заметка",
    deleted: "Заметка удалена",
    offline: "Служба заметок недоступна",
    offlineHint: "Проверьте службу заметок и попробуйте снова.",
    retry: "Повторить",
    error: "Не удалось выполнить действие",
    errorTitle: "Ошибка",
    errorHint: "Повторите попытку через мгновение.",
    refresh: "Обновить",
    removeConfirm: "Удалить эту быструю заметку?",
    cancel: "Отмена",
    delete: "Удалить",
    edit: "Изменить заметку",
    notesLabel: "Заметок",
    composerHint: "Enter — добавить · Shift+Enter — перенос строки",
    justNow: "только что",
    minuteShort: "мин",
    hourShort: "ч",
    dayShort: "д",
  },
  en: {
    title: "Quick notes",
    subtitle: "Saved instantly",
    addPlaceholder: "New quick note…",
    add: "Add",
    empty: "No quick notes yet.",
    emptyHint: "Jot a thought down — it saves automatically.",
    emptyAction: "New note",
    loading: "Loading…",
    pin: "Pin",
    unpin: "Unpin",
    pinPanel: "Pin above windows",
    unpinPanel: "Unpin",
    pinned: "Pinned",
    convert: "Convert to note",
    remove: "Delete",
    close: "Close",
    openNotes: "Open notes",
    saved: "Saved",
    saving: "Saving…",
    converted: "Note created",
    deleted: "Note deleted",
    offline: "Notes service is unavailable",
    offlineHint: "Check the notes service and try again.",
    retry: "Retry",
    error: "The action could not be completed",
    errorTitle: "Error",
    errorHint: "Try again in a moment.",
    refresh: "Refresh",
    removeConfirm: "Delete this quick note?",
    cancel: "Cancel",
    delete: "Delete",
    edit: "Edit note",
    notesLabel: "Notes",
    composerHint: "Enter — add · Shift+Enter — new line",
    justNow: "just now",
    minuteShort: "min",
    hourShort: "h",
    dayShort: "d",
  },
};

const PIN_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z"/></svg>';

export class QuickNotesPalette {
  private readonly options: Options;
  private readonly text: any;
  private readonly root: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly composerInput: HTMLTextAreaElement;
  private readonly addButton: HTMLButtonElement;
  private readonly statusEl: HTMLElement;
  private readonly statusTextEl: HTMLElement;
  private readonly presenceEl: HTMLElement;
  private readonly presenceTextEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly meterEl: HTMLElement;
  private readonly floating: FloatingPanel;
  private headerEl!: HTMLElement;
  private pinButton!: HTMLButtonElement;
  private pinned = false;
  private static readonly PIN_KEY = "infinityos.domicile.quicknotes.pinned";
  private notes: QuickNote[] = [];
  private open = false;
  private busy = false;
  private loading = false;
  private offline = false;
  private lastError = "";
  private readonly outside = (event: PointerEvent): void => {
    if (this.pinned) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (!this.root.contains(target)) this.close();
  };
  private readonly escape = (event: KeyboardEvent): void => {
    if (this.pinned || event.key !== "Escape" || !this.open) return;
    event.preventDefault();
    this.close();
  };

  constructor(options: Options) {
    this.options = options;
    this.text = TEXT[options.lang];
    try {
      this.pinned = localStorage.getItem(QuickNotesPalette.PIN_KEY) === "1";
    } catch {
      this.pinned = false;
    }
    this.listEl = h("div", { class: "quick-notes-list", attrs: { role: "list" } });
    this.presenceTextEl = h("span", {
      class: "mini-agent-presence-text",
      text: this.text.loading,
    });
    this.presenceEl = h(
      "span",
      { class: "mini-agent-presence quick-notes-presence", dataset: { state: "checking" } },
      h("i", { class: "mini-agent-dot", attrs: { "aria-hidden": "true" } }),
      this.presenceTextEl,
    );
    this.statusTextEl = h("span", { class: "quick-notes-status-text", text: this.text.loading });
    this.statusEl = h(
      "div",
      {
        class: "mini-agent-status quick-notes-status",
        dataset: { tone: "busy" },
        attrs: { role: "status", "aria-live": "polite" },
      },
      this.statusTextEl,
    );
    this.composerInput = h("textarea", {
      class: "quick-notes-input",
      attrs: { rows: "1", placeholder: this.text.addPlaceholder, spellcheck: "false" },
    }) as HTMLTextAreaElement;
    this.meterEl = h("span", { class: "quick-notes-meter", text: "0" });
    this.addButton = h("button", {
      class: "primary-button quick-notes-add",
      attrs: { type: "submit", title: this.text.add, "aria-label": this.text.add },
    }) as HTMLButtonElement;
    this.addButton.append(icon("plus", 15));
    this.errorEl = h("div", { class: "quick-notes-error", attrs: { hidden: "true" } });
    this.root = this.build();
    this.floating = new FloatingPanel({
      element: this.root,
      handle: this.headerEl,
      host: this.options.host,
      storageKey: "infinityos.domicile.quicknotes.geometry",
      minWidth: 340,
      minHeight: 280,
    });
    this.composerInput.addEventListener("input", () => {
      this.autoGrow();
      this.updateComposerState();
    });
    this.composerInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      void this.add();
    });
    this.updatePresence();
    this.updateComposerState();
    this.applyPinned();
  }

  get isOpen(): boolean {
    return this.open;
  }

  get isPinned(): boolean {
    return this.pinned;
  }

  private togglePin(): void {
    this.pinned = !this.pinned;
    try {
      localStorage.setItem(QuickNotesPalette.PIN_KEY, this.pinned ? "1" : "0");
    } catch {
      // Persistence is optional.
    }
    this.applyPinned();
  }

  private applyPinned(): void {
    this.root.classList.toggle("is-pinned", this.pinned);
    this.root.style.zIndex = this.pinned ? "150" : "";
    if (this.pinButton !== undefined) {
      this.pinButton.classList.toggle("is-active", this.pinned);
      this.pinButton.setAttribute("aria-pressed", this.pinned ? "true" : "false");
      const label = this.pinned ? this.text.unpinPanel : this.text.pinPanel;
      this.pinButton.title = label;
      this.pinButton.setAttribute("aria-label", label);
      this.pinButton.replaceChildren(icon(this.pinned ? "pinOff" : "pin", 15));
    }
    if (this.open && this.pinned) {
      this.options.host.append(this.root);
    }
  }

  private build(): HTMLElement {
    const close = h("button", {
      class: "mini-agent-tool",
      attrs: { type: "button", title: this.text.close, "aria-label": this.text.close },
      on: { click: () => this.close() },
    });
    close.append(icon("close", 15));
    const openNotes = h("button", {
      class: "mini-agent-tool",
      attrs: { type: "button", title: this.text.openNotes, "aria-label": this.text.openNotes },
      on: {
        click: () => {
          this.close();
          this.options.openNotes?.();
        },
      },
    });
    openNotes.append(icon("file", 15));
    const refresh = h("button", {
      class: "mini-agent-tool",
      attrs: { type: "button", title: this.text.refresh, "aria-label": this.text.refresh },
      on: { click: () => void this.refresh() },
    });
    refresh.append(icon("refresh", 14));
    this.pinButton = h("button", {
      class: "mini-agent-tool quick-notes-pin",
      attrs: {
        type: "button",
        title: this.pinned ? this.text.unpinPanel : this.text.pinPanel,
        "aria-label": this.pinned ? this.text.unpinPanel : this.text.pinPanel,
        "aria-pressed": this.pinned ? "true" : "false",
      },
      on: { click: () => this.togglePin() },
    }) as HTMLButtonElement;
    this.pinButton.append(icon(this.pinned ? "pinOff" : "pin", 15));
    const header = h(
      "header",
      { class: "quick-notes-head" },
      h(
        "div",
        { class: "mini-agent-head-top" },
        h(
          "span",
          { class: "mini-agent-brand" },
          h("span", { class: "mini-agent-mark quick-notes-mark", attrs: { "aria-hidden": "true" } }, icon("clipboard", 17)),
          h(
            "span",
            { class: "mini-agent-brand-copy" },
            h("b", { text: this.text.title }),
            h("small", { text: this.text.subtitle }),
          ),
        ),
        this.presenceEl,
        h("span", { class: "mini-agent-head-tools" }, refresh, this.pinButton, openNotes, close),
      ),
    );
    this.headerEl = header;
    const composer = h(
      "form",
      {
        class: "quick-notes-composer",
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.add();
          },
        },
      },
      h("div", { class: "quick-notes-input-shell" }, this.composerInput, this.addButton),
      h(
        "div",
        { class: "quick-notes-compose-meta" },
        h("span", { class: "quick-notes-hint", text: this.text.composerHint }),
        this.meterEl,
      ),
    );
    return h(
      "section",
      { class: "quick-notes-palette", attrs: { role: "dialog", "aria-label": this.text.title } },
      header,
      this.errorEl,
      composer,
      this.listEl,
      this.statusEl,
    );
  }

  async toggle(): Promise<void> {
    if (this.open) {
      this.close();
      return;
    }
    await this.show();
  }

  async show(): Promise<void> {
    if (this.open) {
      this.composerInput.focus();
      return;
    }
    this.open = true;
    this.options.host.append(this.root);
    this.floating.prepare();
    document.addEventListener("pointerdown", this.outside, true);
    document.addEventListener("keydown", this.escape);
    this.composerInput.focus();
    await this.refresh();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.remove();
    document.removeEventListener("pointerdown", this.outside, true);
    document.removeEventListener("keydown", this.escape);
  }

  private async refresh(): Promise<void> {
    this.loading = true;
    this.lastError = "";
    this.setError("");
    this.setStatus(this.text.loading, "busy");
    this.updatePresence();
    if (this.notes.length === 0) this.render();
    const result = await this.options.client.quickNotes();
    this.loading = false;
    if (!result.ok) {
      this.offline = result.offline === true;
      this.lastError = result.error;
      if (this.offline && this.notes.length === 0) this.setError("");
      else if (this.offline) this.setError(this.text.offline);
      else this.setError(this.text.error, result.error);
      this.setStatus(this.offline ? this.text.offline : this.text.error, "error");
      this.render();
      this.updatePresence();
      return;
    }
    this.offline = false;
    this.lastError = "";
    this.notes = result.value;
    this.setError("");
    this.render();
    this.setStatus(this.notes.length === 0 ? this.text.empty : this.text.saved, this.notes.length === 0 ? "idle" : "success");
    this.updatePresence();
  }

  private render(): void {
    if (this.notes.length === 0) {
      replace(this.listEl, this.renderState());
      this.updatePresence();
      return;
    }
    const sorted = this.notes.slice().sort((left, right) => {
      if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
      return (right.updated ?? "").localeCompare(left.updated ?? "");
    });
    replace(
      this.listEl,
      ...sorted.map((note) => this.renderCard(note)),
    );
    this.updatePresence();
    this.growNotes();
  }

  private renderState(): HTMLElement {
    if (this.loading) {
      return h(
        "div",
        { class: "quick-notes-empty", dataset: { state: "loading" } },
        h("span", { class: "mini-agent-spinner", attrs: { "aria-hidden": "true" } }),
        h("p", { text: this.text.loading }),
      );
    }
    if (this.lastError !== "") {
      const offline = this.offline;
      const retry = h("button", {
        class: "quick-notes-state-action primary-button",
        attrs: { type: "button" },
        on: { click: () => void this.retry() },
      });
      retry.append(icon("refresh", 14), h("span", { text: this.text.retry }));
      const tools: Node[] = [retry];
      if (this.options.openNotes !== undefined) {
        const open = h("button", {
          class: "quick-notes-state-action secondary-button",
          attrs: { type: "button" },
          on: {
            click: () => {
              this.close();
              this.options.openNotes?.();
            },
          },
        });
        open.append(h("span", { text: this.text.openNotes }));
        tools.push(open);
      }
      return h(
        "div",
        { class: "quick-notes-empty", dataset: { state: offline ? "offline" : "error" } },
        h("span", { class: "mini-agent-empty-mark" }, icon("warning", 22)),
        h("h3", { text: offline ? this.text.offline : this.text.error }),
        h("p", {
          text: offline ? this.text.offlineHint : this.text.errorHint,
          attrs: { title: this.lastError },
        }),
        h("div", { class: "mini-agent-empty-actions" }, ...tools),
      );
    }
    const create = h("button", {
      class: "quick-notes-state-action primary-button",
      attrs: { type: "button" },
      on: {
        click: () => {
          this.composerInput.focus();
        },
      },
    });
    create.append(icon("plus", 14), h("span", { text: this.text.emptyAction }));
    return h(
      "div",
      { class: "quick-notes-empty", dataset: { state: "empty" } },
      h("span", { class: "mini-agent-empty-mark" }, icon("clipboard", 22)),
      h("h3", { text: this.text.empty }),
      h("p", { text: this.text.emptyHint }),
      h("div", { class: "mini-agent-empty-actions" }, create),
    );
  }

  private renderCard(note: QuickNote): HTMLElement {
    const body = h("textarea", {
      class: "quick-notes-text",
      attrs: {
        rows: "1",
        spellcheck: "false",
        "aria-label": this.text.edit,
        placeholder: this.text.addPlaceholder,
      },
    }) as HTMLTextAreaElement;
    body.value = note.text;
    body.addEventListener("input", () => this.grow(body));
    body.addEventListener("change", () => {
      const value = body.value.trim();
      if (value === "") {
        body.value = note.text;
        this.grow(body);
        return;
      }
      if (value !== note.text) void this.save(note, value);
    });
    body.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      body.blur();
    });
    const pin = h("button", {
      class: `quick-notes-tool ${note.pinned ? "active" : ""}`.trim(),
      attrs: {
        type: "button",
        title: note.pinned ? this.text.unpin : this.text.pin,
        "aria-label": note.pinned ? this.text.unpin : this.text.pin,
        "aria-pressed": note.pinned ? "true" : "false",
      },
      on: { click: () => void this.pin(note) },
    });
    pin.append(h("span", { class: "ico", html: PIN_ICON, style: { width: "13px", height: "13px" } }));
    const convert = h("button", {
      class: "quick-notes-tool",
      attrs: { type: "button", title: this.text.convert, "aria-label": this.text.convert },
      on: { click: () => void this.convert(note) },
    });
    convert.append(icon("file", 13));
    const remove = h("button", {
      class: "quick-notes-tool danger",
      attrs: { type: "button", title: this.text.remove, "aria-label": this.text.remove },
      on: { click: () => void this.remove(note) },
    });
    remove.append(icon("trash", 13));
    const stamp = note.updated ?? note.created;
    const time = this.relativeTime(stamp);
    const absolute = this.absoluteTime(stamp);
    const top = h(
      "div",
      { class: "quick-notes-card-top" },
      note.pinned
        ? h(
            "span",
            { class: "quick-notes-badge" },
            h("span", { class: "ico", html: PIN_ICON, style: { width: "9px", height: "9px" } }),
            h("span", { text: this.text.pinned }),
          )
        : null,
      time === ""
        ? null
        : h("time", {
            class: "quick-notes-time",
            text: time,
            attrs: {
              ...(stamp === undefined ? {} : { datetime: stamp }),
              ...(absolute === "" ? {} : { title: absolute }),
            },
          }),
    );
    return h(
      "article",
      {
        class: `quick-notes-card ${note.pinned ? "pinned" : ""}`.trim(),
        attrs: { role: "listitem" },
        dataset: { id: note.id },
      },
      top,
      body,
      h(
        "footer",
        { class: "quick-notes-card-foot" },
        h("div", { class: "quick-notes-card-actions" }, pin, convert, remove),
      ),
    );
  }

  private async add(): Promise<void> {
    const value = this.composerInput.value.trim();
    if (value === "" || this.busy) return;
    const saved = await this.save(undefined, value);
    if (saved) {
      this.composerInput.value = "";
      this.autoGrow();
      this.updateComposerState();
    }
  }

  private async save(note: QuickNote | undefined, value: string): Promise<boolean> {
    if (value === "" || this.busy) return false;
    this.busy = true;
    this.setBusy(true);
    this.setStatus(this.text.saving, "busy");
    this.updatePresence();
    try {
      const result = await this.options.client.saveQuickNote(value, note?.id);
      if (!result.ok) {
        this.setError(this.text.error, result.error);
        this.setStatus(this.text.error, "error");
        return false;
      }
      this.setError("");
      await this.refresh();
      return true;
    } finally {
      this.busy = false;
      this.setBusy(false);
      this.updatePresence();
      if (this.open && note === undefined) this.composerInput.focus();
    }
  }

  private async pin(note: QuickNote): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.setBusy(true);
    this.setStatus(this.text.saving, "busy");
    this.updatePresence();
    try {
      const result = await this.options.client.pinQuickNote(note.id, !note.pinned);
      if (!result.ok) {
        this.setError(this.text.error, result.error);
        this.setStatus(this.text.error, "error");
        return;
      }
      this.setError("");
      await this.refresh();
    } finally {
      this.busy = false;
      this.setBusy(false);
      this.updatePresence();
    }
  }

  private async remove(note: QuickNote): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.setBusy(true);
    this.setStatus(this.text.saving, "busy");
    this.updatePresence();
    try {
      const result = await this.options.client.deleteQuickNote(note.id);
      if (!result.ok) {
        this.setError(this.text.error, result.error);
        this.setStatus(this.text.error, "error");
        return;
      }
      this.setError("");
      await this.refresh();
      this.options.notify(this.text.deleted);
    } finally {
      this.busy = false;
      this.setBusy(false);
      this.updatePresence();
    }
  }

  private async convert(note: QuickNote): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.setBusy(true);
    this.setStatus(this.text.saving, "busy");
    this.updatePresence();
    try {
      const result = await this.options.client.quickNoteToNote(note.id);
      if (!result.ok) {
        this.setError(this.text.error, result.error);
        this.setStatus(this.text.error, "error");
        return;
      }
      this.setError("");
      this.options.notify(this.text.converted);
      await this.refresh();
    } finally {
      this.busy = false;
      this.setBusy(false);
      this.updatePresence();
    }
  }

  private setError(message: string, detail = ""): void {
    if (message === "") {
      this.errorEl.hidden = true;
      replace(this.errorEl);
      return;
    }
    this.errorEl.hidden = false;
    replace(
      this.errorEl,
      icon("warning", 14),
      h(
        "div",
        { class: "mini-agent-error-copy" },
        h("b", { text: this.text.errorTitle }),
        h("span", { text: message, attrs: detail === "" ? {} : { title: detail } }),
      ),
      h("button", {
        class: "text-button",
        text: this.text.retry,
        attrs: { type: "button" },
        on: { click: () => void this.retry() },
      }),
    );
  }

  private async retry(): Promise<void> {
    this.setError("");
    this.setStatus(this.text.loading, "busy");
    this.updatePresence();
    await this.options.client.retryNotesServer();
    await this.refresh();
  }

  private setBusy(value: boolean): void {
    this.composerInput.disabled = value;
    this.addButton.disabled = value || this.composerInput.value.trim() === "";
    this.root.classList.toggle("is-busy", value);
    this.updateComposerState();
  }

  private updateComposerState(): void {
    const hasContent = this.composerInput.value.trim() !== "";
    this.addButton.disabled = this.busy || !hasContent;
    this.meterEl.textContent = String(this.composerInput.value.length);
  }

  private autoGrow(): void {
    const element = this.composerInput;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 120)}px`;
  }

  private grow(element: HTMLTextAreaElement): void {
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 168)}px`;
  }

  private growNotes(): void {
    window.requestAnimationFrame(() => {
      for (const element of this.listEl.querySelectorAll<HTMLTextAreaElement>(".quick-notes-text")) {
        this.grow(element);
      }
    });
  }

  private updatePresence(): void {
    let state = "online";
    let label = `${this.text.notesLabel}: ${this.notes.length}`;
    if (this.offline) {
      state = "offline";
      label = this.text.offline;
    } else if (this.loading) {
      state = "checking";
      label = this.text.loading;
    } else if (this.busy) {
      state = "busy";
      label = this.text.saving;
    }
    this.presenceEl.dataset.state = state;
    this.presenceTextEl.textContent = label;
  }

  private setStatus(text: string, tone: StatusTone = "idle"): void {
    this.statusTextEl.textContent = text;
    this.statusEl.dataset.tone = tone;
  }

  private relativeTime(value: string | undefined): string {
    if (value === undefined) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const diff = Date.now() - date.getTime();
    const minute = 60_000;
    const hour = 60 * minute;
    const day = 24 * hour;
    if (diff >= 0) {
      if (diff < minute) return this.text.justNow;
      if (diff < hour) return `${Math.floor(diff / minute)} ${this.text.minuteShort}`;
      if (diff < day) return `${Math.floor(diff / hour)} ${this.text.hourShort}`;
      if (diff < 7 * day) return `${Math.floor(diff / day)} ${this.text.dayShort}`;
    }
    return date.toLocaleDateString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
      day: "2-digit",
      month: "short",
    });
  }

  private absoluteTime(value: string | undefined): string {
    if (value === undefined) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
}
