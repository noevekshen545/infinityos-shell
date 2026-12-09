import { h, icon, replace } from "./dom";
import {
  TorrentClient,
  type TorrentCreateStatus,
  type TorrentDetails,
  type TorrentFile,
  type TorrentItem,
  type TorrentResult,
  type TorrentSettings,
} from "./torrent-client";
import {
  YtDlpClient,
  type YtDlpJob,
  type YtDlpMode,
  type YtDlpStatus,
} from "./ytdlp-client";
import "./torrent-app.css";

type Options = {
  lang: "ru" | "en";
  run: (argv: string[]) => Promise<string>;
  openFolder?: (path: string) => void;
  notify?: (message: string) => void;
  confirm?: (options: {
    title: string;
    message: string;
    detail?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  close?: () => void;
  /**
   * A `.torrent` path, magnet or HTTP(S) URL handed over by the shell.
   * `infinity-open --app torrent PATH` and a MIME default both land here.
   */
  initialSource?: string;
};

type View = "all" | "created" | "downloading" | "seeding" | "completed" | "history" | "media" | "settings";

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

const bytes = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let index = 0;
  let amount = value;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 100 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
};

const speed = (value: number): string => `${bytes(value)}/s`;

const eta = (seconds: number, lang: "ru" | "en"): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return lang === "ru" ? `${hours} ч ${minutes} мин` : `${hours}h ${minutes}m`;
  if (minutes > 0) return lang === "ru" ? `${minutes} мин ${secs} с` : `${minutes}m ${secs}s`;
  return lang === "ru" ? `${secs} с` : `${secs}s`;
};

const statusLabel = (item: TorrentItem, lang: "ru" | "en"): string => {
  if (item.error !== "") return item.error;
  if (item.complete) return lang === "ru" ? "Готово" : "Complete";
  if (item.paused) return lang === "ru" ? "Пауза" : "Paused";
  if (item.status === "active") return lang === "ru" ? "Скачивание" : "Downloading";
  if (item.status === "waiting") return lang === "ru" ? "В очереди" : "Queued";
  if (item.status === "removed") return lang === "ru" ? "Удалён" : "Removed";
  return item.status || (lang === "ru" ? "Ожидание" : "Waiting");
};

const base64 = (buffer: ArrayBuffer): string => {
  const view = new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < view.length; index += 1) {
    binary += String.fromCharCode(view[index] ?? 0);
  }
  return btoa(binary);
};

const hueFor = (value: string): number => {
  let hash = 0;
  for (const char of value) hash = (hash * 31 + char.codePointAt(0)!) % 360;
  return hash;
};

export class TorrentApp {
  private readonly options: Options;
  private readonly client: TorrentClient;
  private readonly root: HTMLElement;
  private readonly navEl: HTMLElement;
  private readonly statsEl: HTMLElement;
  private readonly panelTitle: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly detailEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly settingsHost: HTMLElement;
  private readonly libraryEl: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly addDialog: HTMLElement;
  private readonly magnetInput: HTMLInputElement;
  private readonly fileInput: HTMLInputElement;
  private readonly createDialog: HTMLElement;
  private readonly createPathsEl: HTMLElement;
  private readonly createNameInput: HTMLInputElement;
  private readonly createTrackerInput: HTMLInputElement;
  private readonly createSeedInput: HTMLInputElement;
  private readonly createStatusEl: HTMLElement;
  private readonly createProgressEl: HTMLElement;
  private readonly storageValue: HTMLElement;
  private readonly storageBar: HTMLElement;
  private readonly navButtons = new Map<View, HTMLButtonElement>();
  private readonly ytdlp: YtDlpClient;
  private readonly mediaHost: HTMLElement;

  private items: TorrentItem[] = [];
  private settings: TorrentSettings | null = null;
  private details: TorrentDetails | null = null;
  private detailsHash = "";
  private view: View = "all";
  private query = "";
  private selectedHash = "";
  private createPaths: string[] = [];
  private createBusy = false;
  private readonly history = new Map<string, number[]>();
  private timer: number | undefined;
  private refreshing = false;
  private freeSpace = "";
  private error = "";
  private mediaStatus: YtDlpStatus | null = null;
  private mediaJobs: YtDlpJob[] = [];
  private mediaTimer: number | undefined;
  private mediaRefreshing = false;
  private mediaReady = false;
  private mediaUrlInput: HTMLInputElement | null = null;
  private mediaModeSelect: HTMLSelectElement | null = null;
  private mediaPlaylistInput: HTMLInputElement | null = null;
  private mediaFolderInput: HTMLInputElement | null = null;
  private mediaStatusEl: HTMLElement | null = null;
  private mediaListEl: HTMLElement | null = null;
  private initialSource = "";
  private playBusy = false;
  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.stopPolling();
      return;
    }
    if (!this.root.isConnected) return;
    this.startPolling();
    void this.refresh();
    if (this.view === "media") void this.refreshMedia();
  };

  constructor(options: Options) {
    this.options = options;
    this.initialSource = options.initialSource?.trim() ?? "";
    this.client = new TorrentClient({ run: options.run });
    this.ytdlp = new YtDlpClient({ run: options.run });
    this.root = h("div", { class: "torrent-app" });
    this.navEl = h("nav", { class: "torrent-nav" });
    this.statsEl = h("section", { class: "torrent-stats" });
    this.panelTitle = h("h2", { text: this.l("Активные", "Active") });
    this.listEl = h("div", { class: "torrent-list" });
    this.detailEl = h("aside", { class: "torrent-detail" });
    this.statusEl = h("p", { class: "torrent-status", attrs: { role: "status", "aria-live": "polite" } });
    this.settingsHost = h("section", { class: "torrent-settings-host", attrs: { hidden: "hidden" } });
    this.mediaHost = h("section", { class: "torrent-media", attrs: { hidden: "hidden" } });
    this.libraryEl = h("div", { class: "torrent-layout" });
    this.search = h("input", {
      class: "torrent-search",
      attrs: {
        type: "search",
        placeholder: this.l("Поиск по торрентам…", "Search torrents…"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    this.magnetInput = h("input", {
      class: "torrent-input",
      attrs: {
        type: "text",
        placeholder: this.l("magnet:… · https://… · .torrent", "magnet:… · https://… · .torrent"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    this.fileInput = h("input", {
      class: "torrent-file",
      attrs: { type: "file", accept: ".torrent,application/x-bittorrent" },
    }) as HTMLInputElement;
    this.storageValue = h("b", { text: "—" });
    this.storageBar = h("span");
    this.createPathsEl = h("div", {
      class: "torrent-create-paths",
      text: this.l("Файл или папка не выбраны", "No file or folder selected"),
    });
    this.createNameInput = h("input", {
      class: "torrent-input",
      attrs: {
        type: "text",
        placeholder: this.l("Имя .torrent (необязательно)", ".torrent name (optional)"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    this.createTrackerInput = h("input", {
      class: "torrent-input",
      attrs: {
        type: "text",
        value: "udp://tracker.opentrackr.org:1337/announce",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    this.createSeedInput = h("input", {
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    this.createSeedInput.checked = true;
    this.createStatusEl = h("p", { class: "torrent-create-result" });
    this.createProgressEl = h("span", { class: "torrent-progress-fill" });
    this.createDialog = this.buildCreateDialog();
    this.addDialog = this.buildAddDialog();
    this.build();
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    this.statusEl.textContent = this.l("Подключение к сервису торрентов…", "Connecting to the torrent service…");
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    void this.refresh().then(() => this.consumeInitialSource());
    if (!document.hidden) this.startPolling();
  }

  private consumeInitialSource(): void {
    const source = this.initialSource;
    if (source === "") return;
    this.initialSource = "";
    void this.openSource(source);
  }

  close(): void {
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.stopPolling();
    this.options.close?.();
  }

  private startPolling(): void {
    if (this.timer === undefined) {
      this.timer = window.setInterval(() => {
        if (document.hidden) return;
        void this.refresh();
      }, 2500);
    }
    if (this.mediaTimer === undefined) {
      this.mediaTimer = window.setInterval(() => {
        if (document.hidden || this.view !== "media" || !this.root.isConnected) return;
        void this.refreshMedia();
      }, 1500);
    }
  }

  private stopPolling(): void {
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.mediaTimer !== undefined) {
      window.clearInterval(this.mediaTimer);
      this.mediaTimer = undefined;
    }
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private build(): void {
    const views: { id: View; ru: string; en: string; icon: string }[] = [
      { id: "all", ru: "Все торренты", en: "All torrents", icon: "layers" },
      { id: "created", ru: "Мои торренты", en: "My torrents", icon: "folder" },
      { id: "downloading", ru: "Загружаются", en: "Downloading", icon: "download" },
      { id: "seeding", ru: "Раздачи", en: "Seeding", icon: "arrowUp" },
      { id: "completed", ru: "Завершённые", en: "Completed", icon: "check" },
      { id: "history", ru: "История", en: "History", icon: "clock" },
      { id: "media", ru: "Медиа", en: "Media", icon: "download" },
      { id: "settings", ru: "Настройки", en: "Settings", icon: "settings" },
    ];
    for (const item of views) {
      const button = h(
        "button",
        {
          class: `torrent-nav-item ${this.view === item.id ? "active" : ""}`,
          attrs: { type: "button" },
          on: { click: () => this.setView(item.id) },
        },
        icon(item.icon, 15),
        h("span", { text: this.l(item.ru, item.en) }),
      );
      this.navButtons.set(item.id, button as HTMLButtonElement);
      this.navEl.append(button);
    }

    const rail = h(
      "aside",
      { class: "torrent-rail" },
      h(
        "div",
        { class: "torrent-brand" },
        h("span", { class: "torrent-brand-mark", text: "∞" }),
        h(
          "div",
          {},
          h("b", { text: "InfinityOS" }),
          h("span", { text: "torrents" }),
        ),
      ),
      h("div", { class: "torrent-nav-label", text: this.l("Библиотека", "Library") }),
      this.navEl,
      h(
        "div",
        { class: "torrent-rail-foot" },
        h("span", { text: this.l("Свободно", "Free") }),
        this.storageValue,
        h("div", { class: "torrent-storage-bar" }, this.storageBar),
        h("span", { class: "torrent-rail-note", text: "aria2 · DHT · шифрование" }),
      ),
    );

    const addButton = h(
      "button",
      {
        class: "torrent-primary",
        attrs: { type: "button" },
        on: { click: () => this.openAdd() },
      },
      icon("plus", 14),
      this.l("Добавить", "Add"),
    );
    const createButton = h(
      "button",
      {
        class: "torrent-ghost",
        attrs: { type: "button" },
        on: { click: () => this.openCreate() },
      },
      icon("infinity", 14),
      this.l("Создать", "Create"),
    );
    this.search.addEventListener("input", () => {
      this.query = this.search.value.trim().toLowerCase();
      this.renderList();
    });

    const top = h(
      "header",
      { class: "torrent-top" },
      h(
        "div",
        {},
        h("h1", { text: this.l("Торренты", "Torrents") }),
        h("p", {
          text: this.l(
            "Загрузки, раздачи и управление скоростью — всё в одном окне.",
            "Downloads, seeding and speed control in one window.",
          ),
        }),
      ),
      h("div", { class: "torrent-top-actions" }, this.search, createButton, addButton),
    );

    const chips = h(
      "div",
      { class: "torrent-chips" },
      this.chip("all", this.l("Все", "All")),
      this.chip("created", this.l("Мои", "Mine")),
      this.chip("downloading", this.l("Загрузки", "Downloads")),
      this.chip("seeding", this.l("Раздачи", "Seeding")),
    );

    const panel = h(
      "section",
      { class: "torrent-panel" },
      h(
        "div",
        { class: "torrent-panel-head" },
        this.panelTitle,
        chips,
      ),
      this.listEl,
    );
    replace(this.libraryEl, panel, this.detailEl);

    const main = h(
      "main",
      { class: "torrent-main" },
      top,
      this.statusEl,
      this.statsEl,
      this.libraryEl,
      this.mediaHost,
      this.settingsHost,
    );
    replace(this.root, rail, main, this.addDialog, this.createDialog);
    this.render();
  }

  private chip(view: View, label: string): HTMLElement {
    return h("button", {
      class: `torrent-chip ${this.view === view ? "on" : ""}`,
      text: label,
      attrs: { type: "button", "data-view": view },
      on: { click: () => this.setView(view) },
    });
  }

  private buildAddDialog(): HTMLElement {
    const dialog = h(
      "div",
      { class: "torrent-dialog-backdrop", attrs: { hidden: "hidden" } },
      h(
        "section",
        { class: "torrent-dialog" },
        h(
          "div",
          { class: "torrent-dialog-head" },
          h("h2", { text: this.l("Добавить торрент", "Add a torrent") }),
          h(
            "button",
            {
              class: "torrent-icon-button",
              attrs: { type: "button", title: this.l("Закрыть", "Close") },
              on: { click: () => this.closeAdd() },
            },
            icon("close", 14),
          ),
        ),
        h("p", {
          class: "torrent-dialog-hint",
          text: this.l(
            "Вставьте magnet, HTTP/FTP-ссылку или выберите файл .torrent.",
            "Paste a magnet, HTTP/FTP link, or choose a .torrent file.",
          ),
        }),
        this.magnetInput,
        h(
          "label",
          { class: "torrent-file-label" },
          icon("folder", 14),
          h("span", { text: this.l("Выбрать .torrent", "Choose .torrent") }),
          this.fileInput,
        ),
        h(
          "div",
          { class: "torrent-dialog-actions" },
          h(
            "button",
            {
              class: "torrent-ghost",
              text: this.l("Отмена", "Cancel"),
              attrs: { type: "button" },
              on: { click: () => this.closeAdd() },
            },
          ),
          h(
            "button",
            {
              class: "torrent-primary",
              text: this.l("Добавить", "Add"),
              attrs: { type: "button" },
              on: { click: () => void this.addMagnet() },
            },
          ),
        ),
      ),
    );
    dialog.addEventListener("pointerdown", (event) => {
      if (event.target === dialog) this.closeAdd();
    });
    this.magnetInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") void this.addMagnet();
    });
    this.fileInput.addEventListener("change", () => void this.addFile());
    return dialog;
  }

  private buildCreateDialog(): HTMLElement {
    const dialog = h(
      "div",
      { class: "torrent-dialog-backdrop", attrs: { hidden: "hidden" } },
      h(
        "section",
        { class: "torrent-dialog torrent-create-dialog" },
        h(
          "div",
          { class: "torrent-dialog-head" },
          h("h2", { text: this.l("Создать торрент", "Create a torrent") }),
          h(
            "button",
            {
              class: "torrent-icon-button",
              attrs: { type: "button", title: this.l("Закрыть", "Close") },
              on: { click: () => this.closeCreate() },
            },
            icon("close", 14),
          ),
        ),
        h("p", {
          class: "torrent-dialog-hint",
          text: this.l(
            "Выберите файл или папку. .torrent сохранится в папке загрузок и появится в «Моих торрентах».",
            "Choose a file or folder. The .torrent is saved in the download folder and appears in My torrents.",
          ),
        }),
        this.createPathsEl,
        h(
          "div",
          { class: "torrent-create-pickers" },
          h(
            "button",
            {
              class: "torrent-ghost",
              attrs: { type: "button" },
              on: { click: () => void this.pickCreateFiles(false) },
            },
            icon("file", 14),
            this.l("Выбрать файл", "Choose file"),
          ),
          h(
            "button",
            {
              class: "torrent-ghost",
              attrs: { type: "button" },
              on: { click: () => void this.pickCreateFiles(true) },
            },
            icon("folder", 14),
            this.l("Выбрать папку", "Choose folder"),
          ),
        ),
        h(
          "label",
          { class: "torrent-field" },
          h("span", { text: this.l("Имя .torrent", ".torrent name") }),
          this.createNameInput,
        ),
        h(
          "label",
          { class: "torrent-field" },
          h("span", { text: this.l("Трекер", "Tracker") }),
          this.createTrackerInput,
        ),
        h(
          "label",
          { class: "torrent-toggle" },
          this.createSeedInput,
          h("span", { text: this.l("Сидировать после создания", "Seed after creating") }),
        ),
        h("div", { class: "torrent-progress" }, this.createProgressEl),
        this.createStatusEl,
        h(
          "div",
          { class: "torrent-dialog-actions" },
          h(
            "button",
            {
              class: "torrent-ghost",
              text: this.l("Закрыть", "Close"),
              attrs: { type: "button" },
              on: { click: () => this.closeCreate() },
            },
          ),
          h(
            "button",
            {
              class: "torrent-primary",
              text: this.l("Создать", "Create"),
              attrs: { type: "button" },
              on: { click: () => void this.runCreate() },
            },
          ),
        ),
      ),
    );
    dialog.addEventListener("pointerdown", (event) => {
      if (event.target === dialog) this.closeCreate();
    });
    return dialog;
  }

  private openCreate(): void {
    this.createPaths = [];
    this.createNameInput.value = "";
    this.createSeedInput.checked = true;
    this.createStatusEl.textContent = "";
    this.createProgressEl.style.width = "0%";
    this.renderCreatePaths();
    this.createDialog.removeAttribute("hidden");
    window.setTimeout(() => this.createNameInput.focus(), 30);
  }

  private closeCreate(): void {
    this.createDialog.setAttribute("hidden", "hidden");
  }

  private renderCreatePaths(): void {
    if (this.createPaths.length === 0) {
      this.createPathsEl.textContent = this.l("Файл или папка не выбраны", "No file or folder selected");
      return;
    }
    const shown = this.createPaths.slice(0, 4);
    replace(
      this.createPathsEl,
      h("b", {
        text: `${this.createPaths.length} ${this.l("выбрано", "selected")}`,
      }),
      ...shown.map((path) => h("span", { text: path })),
      this.createPaths.length > shown.length
        ? h("span", { text: `+${this.createPaths.length - shown.length}` })
        : null,
    );
  }

  private async pickCreateFiles(directory: boolean): Promise<void> {
    try {
      const args = directory
        ? [
            "zenity", "--file-selection", "--directory",
            "--title=InfinityOS: " + this.l("выберите папку", "choose a folder"),
          ]
        : [
            "zenity", "--file-selection", "--multiple", "--separator=|",
            "--title=InfinityOS: " + this.l("выберите файлы", "choose files"),
          ];
      const output = await this.options.run(args);
      const paths = output
        .split(directory ? /\r?\n/ : "|")
        .map((path) => path.trim())
        .filter((path) => path !== "");
      if (paths.length > 0) {
        this.createPaths = paths;
        this.renderCreatePaths();
      }
    } catch {
      this.createStatusEl.textContent = this.l(
        "Не удалось открыть выбор файлов.",
        "Could not open the file picker.",
      );
    }
  }

  private async runCreate(): Promise<void> {
    if (this.createBusy) return;
    if (this.createPaths.length === 0) {
      this.createStatusEl.textContent = this.l(
        "Сначала выберите файл или папку.",
        "Choose a file or folder first.",
      );
      return;
    }
    this.createBusy = true;
    this.createStatusEl.textContent = this.l("Создаю .torrent…", "Creating .torrent…");
    this.createProgressEl.style.width = "0%";
    const started = await this.client.create({
      files: this.createPaths,
      name: this.createNameInput.value.trim(),
      tracker: this.createTrackerInput.value.trim(),
      seed: this.createSeedInput.checked,
    });
    if (!started.ok) {
      this.createStatusEl.textContent = started.error;
      this.createBusy = false;
      return;
    }
    const taskId = started.value.taskId;
    const deadline = Date.now() + 10 * 60 * 1000;
    let status: TorrentCreateStatus | null = null;
    let failure = "";
    while (Date.now() < deadline) {
      await delay(500);
      const next = await this.client.createStatus(taskId);
      if (!next.ok) {
        failure = next.error;
        break;
      }
      status = next.value;
      this.createProgressEl.style.width = `${Math.max(0, Math.min(100, status.percent))}%`;
      this.createStatusEl.textContent = `${status.percent}%`;
      if (status.done) break;
    }
    this.createBusy = false;
    if (failure !== "") {
      this.createStatusEl.textContent = failure;
      return;
    }
    if (status === null || !status.done) {
      this.createStatusEl.textContent = this.l(
        "Создание не завершилось вовремя.",
        "Torrent creation did not finish in time.",
      );
      return;
    }
    if (status.error !== "") {
      this.createStatusEl.textContent = status.error;
      return;
    }
    this.createProgressEl.style.width = "100%";
    const lines = [
      this.l("Готово", "Done"),
      status.infoHash !== "" ? `infoHash: ${status.infoHash}` : "",
      status.path !== "" ? `.torrent: ${status.path}` : "",
      status.seeded
        ? this.l("Раздаётся", "Seeding")
        : status.seedError !== ""
          ? `Seed: ${status.seedError}`
          : "",
    ].filter((line) => line !== "");
    this.createStatusEl.textContent = lines.join("\n");
    if (status.infoHash !== "") {
      this.selectedHash = status.infoHash;
      this.details = null;
      this.detailsHash = "";
      this.view = "created";
      this.setView("created");
      void this.refresh();
    }
  }

  private openAdd(): void {
    this.addDialog.removeAttribute("hidden");
    window.setTimeout(() => this.magnetInput.focus(), 30);
  }

  private closeAdd(): void {
    this.addDialog.setAttribute("hidden", "hidden");
    this.magnetInput.value = "";
  }

  private setView(view: View): void {
    this.view = view;
    if (view === "settings") this.settingsHost.replaceChildren();
    for (const [id, button] of this.navButtons) {
      button.classList.toggle("active", id === view);
    }
    for (const chip of this.root.querySelectorAll<HTMLElement>(".torrent-chip")) {
      chip.classList.toggle("on", chip.dataset.view === view);
    }
    this.render();
  }

  private visibleItems(): TorrentItem[] {
    let items = this.items;
    if (this.view === "created") items = items.filter((item) => item.created);
    else if (this.view === "downloading") items = items.filter((item) => !item.complete && !item.paused);
    else if (this.view === "seeding" || this.view === "completed") items = items.filter((item) => item.complete);
    else if (this.view === "history") items = items.filter((item) => item.complete || item.paused || item.error !== "");
    if (this.query !== "") {
      items = items.filter((item) => item.name.toLowerCase().includes(this.query));
    }
    return items;
  }

  private render(): void {
    const settingsMode = this.view === "settings";
    const mediaMode = this.view === "media";
    this.statsEl.hidden = settingsMode || mediaMode;
    this.libraryEl.hidden = settingsMode || mediaMode;
    this.settingsHost.hidden = !settingsMode;
    this.mediaHost.hidden = !mediaMode;
    if (settingsMode) {
      if (this.settingsHost.childElementCount === 0) this.renderSettings();
      return;
    }
    if (mediaMode) {
      this.renderMedia();
      return;
    }
    this.panelTitle.textContent =
      this.view === "created"
        ? this.l("Мои торренты", "My torrents")
        : this.view === "downloading"
        ? this.l("Загружаются", "Downloading")
        : this.view === "seeding"
          ? this.l("Раздачи", "Seeding")
          : this.view === "completed"
            ? this.l("Завершённые", "Completed")
            : this.view === "history"
              ? this.l("История", "History")
              : this.l("Активные", "Active");
    this.renderStats();
    this.renderList();
    this.renderDetail();
  }

  private async refresh(): Promise<void> {
    if (this.refreshing || !this.root.isConnected) {
      if (!this.root.isConnected) this.close();
      return;
    }
    // The media view has its own yt-dlp queue and 1.5 s poll; don't also
    // fetch the aria2 torrent list while it is open.
    if (this.view === "media") return;
    this.refreshing = true;
    const [list, settings] = await Promise.all([
      this.client.list(),
      this.settings === null ? this.client.settings() : Promise.resolve(null),
    ]);
    this.refreshing = false;
    if (!list.ok) {
      this.error = list.error;
      this.statusEl.textContent = list.error;
      this.render();
      return;
    }
    this.error = "";
    this.items = list.value;
    if (settings !== null && settings.ok) {
      this.settings = settings.value;
      if (this.view === "settings") this.settingsHost.replaceChildren();
      await this.loadFreeSpace();
    }
    for (const item of this.items) {
      const series = this.history.get(item.infoHash) ?? [];
      series.push(item.downloadSpeed);
      while (series.length > 12) series.shift();
      this.history.set(item.infoHash, series);
    }
    if (!this.items.some((item) => item.infoHash === this.selectedHash)) {
      this.selectedHash = this.items[0]?.infoHash ?? "";
    }
    if (this.selectedHash !== "") {
      const details = await this.client.details(this.selectedHash);
      if (details.ok && details.value.torrent.infoHash === this.selectedHash) {
        this.details = details.value;
        this.detailsHash = this.selectedHash;
      } else if (this.detailsHash !== this.selectedHash) {
        this.details = null;
        this.detailsHash = "";
      }
    } else {
      this.details = null;
      this.detailsHash = "";
    }
    const down = this.items.reduce((sum, item) => sum + item.downloadSpeed, 0);
    const up = this.items.reduce((sum, item) => sum + item.uploadSpeed, 0);
    this.statusEl.textContent =
      this.items.length === 0
        ? this.l("Пока нет торрентов. Добавьте magnet-ссылку или .torrent файл.", "No torrents yet. Add a magnet link or a .torrent file.")
        : `${this.items.length} ${this.l("торрентов", "torrents")} · ↓ ${speed(down)} · ↑ ${speed(up)}`;
    this.render();
  }

  private async loadFreeSpace(): Promise<void> {
    const dir = this.settings?.download_dir ?? "";
    if (dir === "") {
      this.freeSpace = "";
      return;
    }
    try {
      const output = await this.options.run([
        "sh",
        "-c",
        `df -h --output=avail ${shq(dir)} 2>/dev/null | tail -n 1`,
      ]);
      this.freeSpace = output.trim();
    } catch {
      this.freeSpace = "";
    }
    this.storageValue.textContent = this.freeSpace || "—";
    const numeric = Number.parseFloat(this.freeSpace.replace(/[^0-9.]/g, ""));
    this.storageBar.style.width = `${Number.isFinite(numeric) ? Math.max(6, Math.min(94, 100 - Math.min(90, numeric / 10))) : 64}%`;
  }

  private renderStats(): void {
    const down = this.items.reduce((sum, item) => sum + item.downloadSpeed, 0);
    const up = this.items.reduce((sum, item) => sum + item.uploadSpeed, 0);
    const active = this.items.filter((item) => !item.complete && !item.paused).length;
    const seeding = this.items.filter((item) => item.complete).length;
    const peers = this.items.reduce((sum, item) => sum + item.numPeers, 0);
    replace(
      this.statsEl,
      this.stat(this.l("Скачивание", "Download"), speed(down), `${active} ${this.l("активных", "active")}`, "down"),
      this.stat(this.l("Раздача", "Upload"), speed(up), `${seeding} ${this.l("раздач", "seeding")}`, "up"),
      this.stat(this.l("Пиры", "Peers"), String(peers), `${this.items.length} ${this.l("торрентов", "torrents")}`),
      this.stat(this.l("Место", "Space"), this.freeSpace || "—", this.l("свободно на диске", "free on disk")),
    );
  }

  private stat(label: string, value: string, hint: string, kind = ""): HTMLElement {
    return h(
      "article",
      { class: `torrent-stat ${kind}`.trim() },
      h("small", { text: label }),
      h("b", { text: value }),
      h("span", { text: hint }),
    );
  }

  private renderList(): void {
    const items = this.visibleItems();
    if (!items.some((item) => item.infoHash === this.selectedHash)) {
      this.selectedHash = items[0]?.infoHash ?? "";
    }
    if (items.length === 0) {
      replace(
        this.listEl,
        h(
          "div",
          { class: "torrent-empty" },
          icon("download", 26),
          h("b", { text: this.error !== "" ? this.error : this.l("Здесь пока пусто", "Nothing here yet") }),
          h("span", {
            text:
              this.error !== ""
                ? this.l("Проверьте, запущен ли сервис 8787.", "Check that the 8787 service is running.")
                : this.l("Добавьте magnet-ссылку или файл .torrent.", "Add a magnet link or a .torrent file."),
          }),
        ),
      );
      this.renderDetail();
      return;
    }
    replace(
      this.listEl,
      ...items.map((item) => {
        const percent = Math.round(item.progress * 100);
        const active = item.infoHash === this.selectedHash;
        const rowIcon = item.complete ? "check" : item.paused ? "pause" : "download";
        const toggle = h(
          "button",
          {
            class: "torrent-row-action",
            attrs: {
              type: "button",
              title: item.paused ? this.l("Продолжить", "Resume") : this.l("Пауза", "Pause"),
            },
            on: {
              click: (event) => {
                event.stopPropagation();
                void this.action(item.paused ? "resume" : "pause", item.infoHash);
              },
            },
          },
          icon(item.paused ? "play" : "pause", 12),
        );
        const remove = h(
          "button",
          {
            class: "torrent-row-action danger",
            attrs: { type: "button", title: this.l("Удалить", "Remove") },
            on: {
              click: (event) => {
                event.stopPropagation();
                void this.remove(item);
              },
            },
          },
          icon("trash", 12),
        );
        return h(
          "article",
          {
            class: `torrent-card ${active ? "active" : ""} ${item.complete ? "complete" : ""}`.trim(),
            on: { click: () => { this.selectedHash = item.infoHash; this.renderList(); void this.refreshDetails(); } },
          },
          h("div", { class: "torrent-card-icon" }, icon(rowIcon, 16)),
          h(
            "div",
            { class: "torrent-card-main" },
            h("b", { text: item.name, attrs: { title: item.name } }),
            h("small", {
              text: `${bytes(item.downloaded)} ${this.l("из", "of")} ${bytes(item.totalLength)} · ${speed(item.downloadSpeed)} · ${this.l("пиры", "peers")} ${item.numPeers} · ${eta(item.timeRemaining, this.options.lang)}`,
            }),
            h(
              "div",
              { class: `torrent-progress ${item.complete ? "done" : ""}`.trim() },
              h("span", { attrs: { style: `width:${percent}%` } }),
            ),
          ),
          h(
            "div",
            { class: "torrent-card-side" },
            h("b", { text: item.complete ? this.l("Готово", "Done") : `${percent}%` }),
            h("span", { text: item.complete ? `↑ ${speed(item.uploadSpeed)}` : `↓ ${speed(item.downloadSpeed)}` }),
            h("div", { class: "torrent-row-actions" }, toggle, remove),
          ),
        );
      }),
    );
    this.renderDetail();
  }

  private async refreshDetails(): Promise<void> {
    if (this.selectedHash === "") {
      this.details = null;
      this.detailsHash = "";
      this.renderDetail();
      return;
    }
    const result = await this.client.details(this.selectedHash);
    if (result.ok && result.value.torrent.infoHash === this.selectedHash) {
      this.details = result.value;
      this.detailsHash = this.selectedHash;
    } else if (this.detailsHash !== this.selectedHash) {
      this.details = null;
      this.detailsHash = "";
    }
    this.renderDetail();
  }

  private renderDetail(): void {
    const item = this.items.find((entry) => entry.infoHash === this.selectedHash);
    if (item === undefined) {
      replace(
        this.detailEl,
        h(
          "div",
          { class: "torrent-detail-empty" },
          icon("info", 22),
          h("b", { text: this.l("Выберите торрент", "Select a torrent") }),
          h("span", { text: this.l("Здесь появятся скорость, пиры и файлы.", "Speed, peers and files appear here.") }),
        ),
      );
      return;
    }
    const detail = this.detailsHash === item.infoHash && this.details !== null
      ? this.details
      : { torrent: item, peers: [], servers: [], trackers: item.announceList };
    const view = detail.torrent;
    const peers = detail.peers;
    const servers = detail.servers;
    const trackers = detail.trackers.length > 0 ? detail.trackers : view.announceList;
    const percent = Math.round(view.progress * 100);
    const hue = hueFor(view.name);
    const kv = (label: string, value: string): HTMLElement =>
      h("div", { class: "torrent-kv" }, h("span", { text: label }), h("b", { text: value }));
    const files = view.files.slice(0, 12);
    const history = this.history.get(item.infoHash) ?? [];
    const peak = Math.max(1, ...history);
    const createdOnly = view.status === "created";
    const playable = (file: TorrentFile): boolean =>
      file.media === "audio" || file.media === "video";
    const firstMedia = view.files.find((file) => playable(file));
    const trackerList = [...new Set(trackers.flat())];
    const serverList = [
      ...new Map(
        servers.map((server) => [server.currentUri || server.uri, server]),
      ).values(),
    ];
    replace(
      this.detailEl,
      h(
        "div",
        {
          class: "torrent-cover",
          style: `--hue:${hue}`,
        },
        h("b", { text: view.name }),
        view.created
          ? h("span", { class: "torrent-badge", text: this.l("Мой торрент", "My torrent") })
          : null,
      ),
      kv(this.l("Статус", "Status"), statusLabel(view, this.options.lang)),
      kv(this.l("Размер", "Size"), bytes(view.totalLength)),
      kv(this.l("Скачано", "Downloaded"), `${bytes(view.downloaded)} · ${percent}%`),
      kv(this.l("Отдано", "Uploaded"), bytes(view.uploaded)),
      kv(this.l("Рейтинг", "Ratio"), view.ratio.toFixed(2)),
      kv(this.l("Скорость", "Speed"), `↓ ${speed(view.downloadSpeed)} · ↑ ${speed(view.uploadSpeed)}`),
      kv(this.l("Сиды", "Seeds"), String(view.numSeeders)),
      kv(this.l("Пиры", "Peers"), String(view.numPeers)),
      kv(this.l("Соединения", "Connections"), String(view.connections)),
      kv(this.l("Осталось", "ETA"), eta(view.timeRemaining, this.options.lang)),
      kv(this.l("Куски", "Pieces"), `${view.numPieces} × ${bytes(view.pieceLength)}`),
      kv(this.l("Тип", "Type"), view.type || "other"),
      view.torrentPath !== "" ? kv(".torrent", view.torrentPath) : null,
      h(
        "div",
        { class: "torrent-detail-actions" },
        createdOnly
          ? h(
              "button",
              {
                class: "torrent-primary",
                attrs: { type: "button" },
                on: { click: () => void this.seedCreated(item) },
              },
              icon("arrowUp", 13),
              this.l("Сидировать", "Seed"),
            )
          : h(
              "button",
              {
                class: "torrent-ghost",
                attrs: { type: "button" },
                on: { click: () => void this.action(item.paused ? "resume" : "pause", item.infoHash) },
              },
              icon(item.paused ? "play" : "pause", 13),
              item.paused ? this.l("Продолжить", "Resume") : this.l("Пауза", "Pause"),
            ),
        firstMedia === undefined
          ? null
          : h(
              "button",
              {
                class: "torrent-ghost",
                attrs: { type: "button" },
                on: { click: () => void this.play(item, firstMedia) },
              },
              icon("play", 13),
              this.l("Смотреть", "Play"),
            ),
        h(
          "button",
          {
            class: "torrent-ghost danger",
            attrs: { type: "button" },
            on: { click: () => void this.remove(item) },
          },
          icon("trash", 13),
          this.l("Удалить", "Remove"),
        ),
        h(
          "button",
          {
            class: "torrent-ghost",
            attrs: { type: "button" },
            on: {
              click: () => {
                const folder = view.dir || this.settings?.download_dir || "";
                if (folder !== "") this.options.openFolder?.(folder);
              },
            },
          },
          icon("folder", 13),
          this.l("Папка", "Folder"),
        ),
      ),
      h(
        "div",
        { class: "torrent-detail-title" },
        h("h3", { text: this.l("Скорость", "Speed") }),
        h("span", { text: this.l("60 с", "60 s") }),
      ),
      h(
        "div",
        { class: "torrent-graph" },
        ...(history.length === 0 ? [0, 0, 0, 0, 0, 0] : history).map((value) =>
          h("i", { attrs: { style: `height:${Math.max(8, Math.round((value / peak) * 100))}%` } }),
        ),
      ),
      h(
        "div",
        { class: "torrent-detail-title" },
        h("h3", { text: this.l("Файлы", "Files") }),
        h("span", { text: String(view.files.length) }),
      ),
      files.length === 0
        ? h("p", { class: "torrent-muted", text: this.l("Список файлов пока недоступен.", "The file list is not available yet.") })
        : h(
            "div",
            { class: "torrent-files" },
            ...files.map((file) =>
              h(
                "div",
                { class: "torrent-file-row" },
                h(
                  "div",
                  { class: "torrent-file-main" },
                  h("b", { text: file.name || `#${file.index}` }),
                  h("span", { text: `${bytes(file.completedLength)} / ${bytes(file.length)}` }),
                  h("i", {
                    class: "torrent-file-progress",
                    attrs: { style: `width:${Math.round(file.progress * 100)}%` },
                  }),
                ),
                playable(file)
                  ? h(
                      "button",
                      {
                        class: "torrent-row-action",
                        attrs: { type: "button", title: this.l("Воспроизвести", "Play") },
                        on: { click: () => void this.play(item, file) },
                      },
                      icon("play", 12),
                    )
                  : null,
              ),
            ),
          ),
      peers.length > 0
        ? h(
            "div",
            { class: "torrent-detail-title" },
            h("h3", { text: this.l("Пиры", "Peers") }),
            h("span", { text: String(peers.length) }),
          )
        : null,
      peers.length > 0
        ? h(
            "div",
            { class: "torrent-peer-table" },
            ...peers.slice(0, 20).map((peer) =>
              h(
                "div",
                { class: "torrent-peer-row" },
                h("b", { text: `${peer.ip}:${peer.port}` }),
                h("span", { text: `↓ ${speed(peer.downloadSpeed)} · ↑ ${speed(peer.uploadSpeed)}` }),
                h("i", {
                  class: peer.seeder ? "torrent-peer-seed" : "",
                  text: peer.seeder ? this.l("сид", "seed") : this.l("пир", "peer"),
                }),
              ),
            ),
          )
        : null,
      trackerList.length > 0 || serverList.length > 0
        ? h(
            "div",
            { class: "torrent-detail-title" },
            h("h3", { text: this.l("Трекеры", "Trackers") }),
            h("span", { text: String(trackerList.length) }),
          )
        : null,
      trackerList.length > 0
        ? h(
            "div",
            { class: "torrent-trackers" },
            ...trackerList.slice(0, 8).map((url) => h("span", { text: url })),
          )
        : null,
      serverList.length > 0
        ? h(
            "div",
            { class: "torrent-trackers" },
            ...serverList
              .slice(0, 8)
              .map((server) =>
                h("span", {
                  text: `${server.currentUri || server.uri} · ${speed(server.downloadSpeed)}`,
                }),
              ),
          )
        : null,
    );
  }

  private renderMedia(): void {
    if (!this.mediaReady) {
      this.buildMedia();
      return;
    }
    this.renderMediaJobs();
  }

  private buildMedia(): void {
    this.mediaReady = true;
    const url = h("input", {
      class: "torrent-input torrent-media-url",
      attrs: {
        type: "text",
        placeholder: "https://youtube.com/watch?v=…",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const mode = h("select", { class: "torrent-input torrent-media-mode" }) as HTMLSelectElement;
    for (const item of this.mediaStatus?.modes ?? [
      { id: "best" as YtDlpMode, label: this.l("Лучшее качество", "Best quality") },
      { id: "1080" as YtDlpMode, label: "1080p" },
      { id: "720" as YtDlpMode, label: "720p" },
      { id: "audio" as YtDlpMode, label: this.l("Только звук (MP3)", "Audio only (MP3)") },
    ]) {
      mode.append(h("option", { text: item.label, attrs: { value: item.id } }));
    }
    const playlist = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    const folder = h("input", {
      class: "torrent-input torrent-media-folder",
      attrs: { type: "text", value: this.mediaStatus?.settings.folder ?? "~/Downloads/Media", spellcheck: "false" },
    }) as HTMLInputElement;
    const status = h("p", { class: "torrent-create-result" });
    const start = h(
      "button",
      {
        class: "torrent-primary",
        attrs: { type: "button" },
        on: { click: () => void this.startMedia() },
      },
      icon("download", 14),
      this.l("Скачать", "Download"),
    );
    const form = h(
      "div",
      { class: "torrent-media-form" },
      h("div", { class: "torrent-media-row" }, url, start),
      h(
        "div",
        { class: "torrent-media-row torrent-media-options" },
        h("label", { class: "torrent-media-check" }, playlist, h("span", { text: this.l("Плейлист", "Playlist") })),
        mode,
        folder,
      ),
      h("p", {
        class: "torrent-media-hint",
        text: this.l(
          "yt-dlp · видео и музыка с сотен сайтов. ffmpeg уже в системе.",
          "yt-dlp · video and music from hundreds of sites. ffmpeg is bundled.",
        ),
      }),
      status,
    );
    const list = h("div", { class: "torrent-list" });
    const panel = h(
      "section",
      { class: "torrent-panel torrent-media-panel" },
      h(
        "div",
        { class: "torrent-panel-head" },
        h("h2", { text: this.l("Медиа", "Media") }),
        h("span", { class: "torrent-chip", text: "yt-dlp" }),
      ),
      form,
      list,
    );
    this.mediaHost.replaceChildren(panel);
    this.mediaUrlInput = url;
    this.mediaModeSelect = mode;
    this.mediaPlaylistInput = playlist;
    this.mediaFolderInput = folder;
    this.mediaStatusEl = status;
    this.mediaListEl = list;
    void this.refreshMedia();
  }

  private async refreshMedia(): Promise<void> {
    if (this.mediaRefreshing || !this.root.isConnected) return;
    this.mediaRefreshing = true;
    const result = await this.ytdlp.status();
    this.mediaRefreshing = false;
    if (!result.ok) {
      if (this.mediaStatusEl !== null) this.mediaStatusEl.textContent = result.error;
      return;
    }
    this.mediaStatus = result.value;
    this.mediaJobs = result.value.jobs;
    if (this.mediaUrlInput !== null) this.mediaUrlInput.disabled = !result.value.available;
    if (this.mediaModeSelect !== null && this.mediaModeSelect.options.length !== result.value.modes.length) {
      const current = this.mediaModeSelect.value;
      this.mediaModeSelect.replaceChildren(
        ...result.value.modes.map((item) => h("option", { text: item.label, attrs: { value: item.id } })),
      );
      if ([...this.mediaModeSelect.options].some((option) => option.value === current)) {
        this.mediaModeSelect.value = current;
      }
    }
    if (this.mediaFolderInput !== null &&
        document.activeElement !== this.mediaFolderInput &&
        this.mediaFolderInput.value.trim() === "") {
      this.mediaFolderInput.value = result.value.settings.folder;
    }
    if (this.mediaStatusEl !== null) {
      this.mediaStatusEl.textContent = result.value.available
        ? `yt-dlp ${result.value.version || ""}`.trim()
        : this.l("yt-dlp не установлен", "yt-dlp is not installed");
    }
    this.renderMediaJobs();
  }

  private renderMediaJobs(): void {
    const list = this.mediaListEl;
    if (list === null) return;
    if (this.mediaJobs.length === 0) {
      list.replaceChildren(h("p", {
        class: "torrent-empty",
        text: this.l("Очередь пуста. Вставьте ссылку и нажмите «Скачать».", "The queue is empty. Paste a link and press Download."),
      }));
      return;
    }
    const cards = this.mediaJobs.map((job) => {
      const active = job.status === "queued" || job.status === "downloading" || job.status === "merging";
      const title = job.title || job.url;
      const statusLabel =
        job.status === "done" ? this.l("Готово", "Done") :
        job.status === "error" ? (job.error || this.l("Ошибка", "Error")) :
        job.status === "canceled" ? this.l("Отменено", "Canceled") :
        job.status === "merging" ? this.l("Склейка", "Merging") :
        job.status === "queued" ? this.l("В очереди", "Queued") :
        this.l("Загрузка", "Downloading");
      const actions = h("div", { class: "torrent-actions" });
      if (active) {
        actions.append(h("button", {
          class: "torrent-ghost",
          text: this.l("Отменить", "Cancel"),
          attrs: { type: "button" },
          on: { click: () => void this.cancelMedia(job.id) },
        }));
      }
      if (job.path !== "" || job.folder !== "") {
        actions.append(h("button", {
          class: "torrent-ghost",
          text: this.l("Открыть", "Open"),
          attrs: { type: "button" },
          on: { click: () => void this.openMedia(job.id) },
        }));
      }
      return h(
        "article",
        { class: "torrent-item" },
        h(
          "div",
          { class: "torrent-item-header" },
          h("span", { class: "torrent-icon" }, icon("download", 18)),
          h("span", { class: "torrent-name", text: title }),
          h("span", { class: `torrent-status ${job.status === "done" ? "done" : ""}`.trim(), text: statusLabel }),
        ),
        h(
          "div",
          { class: "torrent-progress" },
          h("span", { class: "torrent-progress-fill", style: `width:${Math.round(job.progress * 100)}%` }),
        ),
        h(
          "div",
          { class: "torrent-meta" },
          h("span", { text: `${Math.round(job.progress * 100)}%` }),
          h("span", { text: `${bytes(job.downloaded)} / ${bytes(job.total)}` }),
          job.status === "downloading" ? h("span", { text: speed(job.speed) }) : null,
          job.status === "downloading" ? h("span", { text: eta(job.eta, this.options.lang) }) : null,
          actions,
        ),
      );
    });
    list.replaceChildren(...cards);
  }

  private async startMedia(): Promise<void> {
    if (this.mediaUrlInput === null || this.mediaStatusEl === null) return;
    const url = this.mediaUrlInput.value.trim();
    if (url === "") {
      this.mediaStatusEl.textContent = this.l("Вставьте ссылку", "Paste a link");
      return;
    }
    const mode = (this.mediaModeSelect?.value ?? "best") as YtDlpMode;
    const folder = this.mediaFolderInput?.value.trim() ?? "";
    this.mediaStatusEl.textContent = this.l("Запускаю…", "Starting…");
    const result = await this.ytdlp.start({
      url,
      mode,
      playlist: this.mediaPlaylistInput?.checked === true,
      folder,
    });
    if (!result.ok) {
      this.mediaStatusEl.textContent = result.error;
      return;
    }
    this.mediaUrlInput.value = "";
    this.mediaStatusEl.textContent = this.l("Добавлено в очередь", "Added to queue");
    await this.refreshMedia();
  }

  private async cancelMedia(id: string): Promise<void> {
    const result = await this.ytdlp.cancel(id);
    if (!result.ok) {
      if (this.mediaStatusEl !== null) this.mediaStatusEl.textContent = result.error;
      return;
    }
    await this.refreshMedia();
  }

  private async openMedia(id: string): Promise<void> {
    const result = await this.ytdlp.open(id);
    if (!result.ok && this.mediaStatusEl !== null) this.mediaStatusEl.textContent = result.error;
  }

  private renderSettings(): void {
    const current = this.settings;
    const dir = h("input", {
      class: "torrent-input",
      attrs: { type: "text", value: current?.download_dir ?? "", spellcheck: "false" },
    }) as HTMLInputElement;
    const down = h("input", {
      class: "torrent-input",
      attrs: { type: "number", min: "0", value: String(current?.max_down_kbs ?? 0) },
    }) as HTMLInputElement;
    const up = h("input", {
      class: "torrent-input",
      attrs: { type: "number", min: "0", value: String(current?.max_up_kbs ?? 0) },
    }) as HTMLInputElement;
    const seed = h("input", {
      class: "torrent-input",
      attrs: { type: "number", min: "0", max: "100", step: "0.1", value: String(current?.seed_ratio ?? 1) },
    }) as HTMLInputElement;
    const removeData = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    removeData.checked = current?.remove_data === true;
    const auto = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    auto.checked = current?.auto_sort === true;
    const save = h(
      "button",
      {
        class: "torrent-primary",
        attrs: { type: "button" },
        on: {
          click: () => {
            void (async () => {
              try {
                const result = await this.client.saveSettings({
                  download_dir: dir.value.trim(),
                  max_down_kbs: Number(down.value) || 0,
                  max_up_kbs: Number(up.value) || 0,
                  seed_ratio: Number(seed.value) || 0,
                  remove_data: removeData.checked,
                  auto_sort: auto.checked,
                });
                if (!result.ok) {
                  this.statusEl.textContent = result.error;
                  return;
                }
                this.options.notify?.(this.l("Настройки сохранены", "Settings saved"));
                this.settings = null;
                this.settingsHost.replaceChildren();
                await this.refresh();
              } catch (error) {
                this.statusEl.textContent = error instanceof Error ? error.message : String(error);
              }
            })();
          },
        },
      },
      icon("check", 14),
      this.l("Сохранить", "Save"),
    );
    replace(
      this.settingsHost,
      h(
        "header",
        { class: "torrent-settings-head" },
        h("h1", { text: this.l("Настройки загрузок", "Download settings") }),
        h("p", {
          text: this.l(
            "Папка, лимиты скорости и сортировка файлов.",
            "Folder, speed limits and file sorting.",
          ),
        }),
      ),
      h(
        "div",
        { class: "torrent-settings-grid" },
        this.card(this.l("Папка загрузки", "Download folder"), [
          h("label", { class: "torrent-field" }, h("span", { text: this.l("Путь", "Path") }), dir),
        ]),
        this.card(this.l("Скорость", "Speed"), [
          h("label", { class: "torrent-field" }, h("span", { text: this.l("Лимит скачивания, КиБ/с (0 — без лимита)", "Download limit, KiB/s (0 = unlimited)") }), down),
          h("label", { class: "torrent-field" }, h("span", { text: this.l("Лимит раздачи, КиБ/с (0 — без лимита)", "Upload limit, KiB/s (0 = unlimited)") }), up),
        ]),
        this.card(this.l("Раздача", "Seeding"), [
          h("label", { class: "torrent-field" }, h("span", { text: this.l("Seed ratio (0 — бесконечно)", "Seed ratio (0 = unlimited)") }), seed),
          h("p", { class: "torrent-hint", text: this.l("После завершения torrent сидируется до указанного ratio, а не останавливается сразу.", "After completion the torrent keeps seeding until this ratio instead of stopping immediately.") }),
        ]),
        this.card(this.l("Поведение", "Behaviour"), [
          h("label", { class: "torrent-check" }, removeData, h("span", { text: this.l("Удалять скачанные файлы при удалении торрента", "Delete downloaded files when removing a torrent") })),
          h("label", { class: "torrent-check" }, auto, h("span", { text: this.l("Сортировать по типу", "Sort by type") })),
        ]),
      ),
      h("div", { class: "torrent-settings-actions" }, save),
    );
  }

  private card(title: string, content: HTMLElement[]): HTMLElement {
    return h("section", { class: "torrent-settings-card" }, h("h2", { text: title }), ...content);
  }

  /**
   * Add a source handed over by the shell: a `.torrent` path, a magnet or a
   * remote `.torrent` URL.  Public so an already-open window can accept a
   * second double-click from the file manager or desktop.
   */
  async openSource(source: string): Promise<void> {
    const value = source.trim();
    if (value === "") return;
    this.statusEl.textContent = this.l("Добавляю торрент…", "Adding a torrent…");
    try {
      let result: TorrentResult<unknown>;
      if (/^magnet:/i.test(value)) {
        result = await this.client.add({ magnet: value });
      } else if (/^(https?|ftp):\/\//i.test(value)) {
        result = await this.client.add({ url: value });
      } else {
        const path = this.localPath(value);
        const encoded = (await this.options.run(["base64", "-w0", "--", path])).trim();
        if (encoded === "") {
          throw new Error(
            this.l(
              `Не удалось прочитать .torrent: ${path}`,
              `Could not read the .torrent file: ${path}`,
            ),
          );
        }
        result = await this.client.add({
          file_base64: encoded,
          name: this.baseName(path) || "download.torrent",
        });
      }
      if (!result.ok) {
        this.statusEl.textContent = result.error;
        return;
      }
      this.options.notify?.(this.l("Торрент добавлен", "Torrent added"));
      await this.refresh();
    } catch (error) {
      this.statusEl.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  private localPath(value: string): string {
    let path = value.replace(/^file:\/\//i, "");
    try {
      path = decodeURIComponent(path);
    } catch {
      // A literal '%' in the path is not an escape.
    }
    return path;
  }

  private baseName(path: string): string {
    return path.split(/[\\/]/).pop() ?? "";
  }

  private async addMagnet(): Promise<void> {
    const source = this.magnetInput.value.trim();
    if (source === "") return;
    const isWebUrl = /^(https?|ftp):\/\//i.test(source);
    try {
      const result = await this.client.add(isWebUrl ? { url: source } : { magnet: source });
      if (!result.ok) {
        this.statusEl.textContent = result.error;
        return;
      }
    } catch (error) {
      this.statusEl.textContent = error instanceof Error ? error.message : String(error);
      return;
    }
    this.closeAdd();
    this.options.notify?.(this.l("Торрент добавлен", "Torrent added"));
    await this.refresh();
  }

  private async addFile(): Promise<void> {
    const file = this.fileInput.files?.[0];
    if (file === undefined) return;
    try {
      const buffer = await file.arrayBuffer();
      const result = await this.client.add({ file_base64: base64(buffer), name: file.name });
      this.fileInput.value = "";
      if (!result.ok) {
        this.statusEl.textContent = result.error;
        return;
      }
    } catch (error) {
      this.fileInput.value = "";
      this.statusEl.textContent = error instanceof Error ? error.message : String(error);
      return;
    }
    this.closeAdd();
    this.options.notify?.(this.l("Торрент добавлен", "Torrent added"));
    await this.refresh();
  }

  private async action(kind: "pause" | "resume", infoHash: string): Promise<void> {
    try {
      const result = kind === "pause"
        ? await this.client.pause(infoHash)
        : await this.client.resume(infoHash);
      if (!result.ok) {
        this.statusEl.textContent = result.error;
        return;
      }
    } catch (error) {
      this.statusEl.textContent = error instanceof Error ? error.message : String(error);
      return;
    }
    await this.refresh();
  }

  private async play(item: TorrentItem, file: TorrentFile): Promise<void> {
    if (this.playBusy) return;
    this.playBusy = true;
    try {
      if (!(await this.waitForPlayable(item.infoHash, file.index))) return;
      // aria2 numbers files from 1; torrent.py:stream() indexes the file list
      // from 0, so a multi-file torrent would otherwise play its neighbour.
      const target = await this.client.stream(item.infoHash, Math.max(0, file.index - 1));
      if (!target.ok) {
        this.statusEl.textContent = target.error;
        return;
      }
      const header = `--http-header-fields=X-Infinity-Token: ${target.value.token}`;
      this.statusEl.textContent = this.l(
        "Открываю плеер… Пока файл качается, воспроизведение дойдёт до уже скачанного края; нажмите «Смотреть» ещё раз, чтобы продолжить.",
        "Opening the player… While the file is downloading, playback stops at the downloaded edge; press Play again to continue.",
      );
      void this.options
        .run(["mpv", "--force-window=yes", "--no-terminal", header, target.value.url])
        .catch((error) => {
          this.statusEl.textContent = error instanceof Error ? error.message : String(error);
        });
    } finally {
      this.playBusy = false;
    }
  }

  /**
   * The stream route 404s until aria2 has created the file.  Wait for the
   * first verified bytes instead of opening a player on a missing file.
   */
  private async waitForPlayable(infoHash: string, index: number): Promise<boolean> {
    const deadline = Date.now() + 60_000;
    let waiting = false;
    while (Date.now() < deadline) {
      if (!this.root.isConnected) return false;
      const result = await this.client.details(infoHash);
      if (result.ok) {
        const file = result.value.torrent.files.find((entry) => entry.index === index);
        if (file !== undefined && !file.selected) {
          this.statusEl.textContent = this.l(
            "Этот файл не выбран для скачивания.",
            "This file is not selected for download.",
          );
          return false;
        }
        if (file !== undefined && file.completedLength > 0) return true;
      }
      if (!waiting) {
        waiting = true;
        this.statusEl.textContent = this.l(
          "Жду первые куски файла…",
          "Waiting for the first pieces of the file…",
        );
      }
      await delay(700);
    }
    this.statusEl.textContent = this.l(
      "Файл ещё не начал скачиваться — попробуйте позже.",
      "The file has not started downloading yet — try again later.",
    );
    return false;
  }

  private async seedCreated(item: TorrentItem): Promise<void> {
    try {
      const result = await this.client.seedCreated(item.infoHash);
      if (!result.ok) {
        this.statusEl.textContent = result.error;
        return;
      }
    } catch (error) {
      this.statusEl.textContent = error instanceof Error ? error.message : String(error);
      return;
    }
    await this.refresh();
  }

  private async remove(item: TorrentItem): Promise<void> {
    const deleteData = this.settings?.remove_data === true;
    const detail = deleteData
      ? this.l("Скачанные файлы также будут удалены.", "Downloaded files will also be deleted.")
      : this.l("Скачанные файлы останутся на диске.", "Downloaded files will stay on disk.");
    const confirmed = this.options.confirm === undefined
      ? window.confirm(this.l(`Удалить «${item.name}»? ${detail}`, `Remove "${item.name}"? ${detail}`))
      : await this.options.confirm({
          title: this.l("Удалить торрент", "Remove torrent"),
          message: this.l(`Удалить «${item.name}» из списка?`, `Remove "${item.name}" from the list?`),
          detail,
          confirmText: this.l("Удалить", "Remove"),
          cancelText: this.l("Отмена", "Cancel"),
          danger: true,
        });
    if (!confirmed) return;
    let deleteErrors = "";
    try {
      const result = await this.client.remove(item.infoHash, deleteData);
      if (!result.ok) {
        this.statusEl.textContent = result.error;
        return;
      }
      if (deleteData) {
        const payload = result.value as { deleted_files?: number; delete_errors?: string[] } | undefined;
        const deleted = Number(payload?.deleted_files ?? 0);
        const errors = payload?.delete_errors ?? [];
        if (deleted > 0 && errors.length === 0) {
          this.options.notify?.(this.l(`Удалено файлов: ${deleted}`, `Deleted files: ${deleted}`));
        }
        if (errors.length > 0) deleteErrors = errors.join("; ");
      }
    } catch (error) {
      this.statusEl.textContent = error instanceof Error ? error.message : String(error);
      return;
    }
    await this.refresh();
    if (deleteErrors !== "") this.statusEl.textContent = deleteErrors;
  }
}
