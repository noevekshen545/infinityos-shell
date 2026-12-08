import { h, icon, replace } from "./dom";
import { NOTES_BASE_URL } from "./notes-client";
import { StoreClient } from "./store-client";
import { RepositoryBrowser, repositoryAppInstalled } from "./repositories";
import "./store-app.css";
import "./store-app-extra.css";

type Options = {
  lang: "ru" | "en";
  run: (argv: string[]) => Promise<string>;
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
  /** Open an installed web app through the shell's browser. */
  openWebApp?: (id: string) => void;
};

type Tab = "catalog" | "search" | "updates" | "installed" | "repos";
type SearchSource = "catalog" | "arch" | "aur" | "flatpak";
type CardSize = "hero" | "featured" | "medium" | "small" | "slim";

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const asText = (value: unknown): string =>
  typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asBool = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "true";
const asNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

const initials = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0] ?? "?";
  if (words.length === 1) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ""}${(words[1] ?? "")[0] ?? ""}`.toUpperCase();
};

const formatSize = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value < 1024) return `${Math.round(value)} МБ`;
  return `${(value / 1024).toFixed(1)} ГБ`;
};

const formatCount = (value: unknown): string => {
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.max(0, Math.round(number))) : "0";
};

const firstSentence = (value: string): string =>
  value.replace(/\s+/g, " ").replace(/<[^>]+>/g, "").trim();

const accentOf = (app: Record<string, unknown>): string => {
  const accent = asText(app.accent).trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(accent) ? accent : "#67d7e8";
};

const isArch = (app: Record<string, unknown>): boolean =>
  asText(app.id).startsWith("arch:") || (asText(app.package) !== "" && asText(app.kind) === "native");

const isFlatpak = (app: Record<string, unknown>): boolean => asText(app.kind) === "flatpak";

const appName = (app: Record<string, unknown>): string =>
  asText(app.name) || asText(app.id) || asText(app.package);

const appPackage = (app: Record<string, unknown>): string => asText(app.package);

const appFlatpak = (app: Record<string, unknown>): string =>
  asText(app.flatpak_id) || asText(app.id).replace(/^flatpak:/, "");

const appCategory = (app: Record<string, unknown>): string =>
  asText(app.category_label) || asText(app.category) || "Другое";

const appCategoryKey = (app: Record<string, unknown>): string =>
  asText(app.category) || "other";

const appDescription = (app: Record<string, unknown>): string =>
  firstSentence(asText(app.description) || asText(app.summary)) || "Описание пока не добавлено.";

const appSize = (app: Record<string, unknown>): number =>
  asNumber(app.size_mb) || asNumber(app.installed_mb);

const appInstalled = (app: Record<string, unknown>): boolean => asBool(app.installed);

const shellQuote = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

/**
 * The shell page can live on a file:// or custom origin, where a root-relative
 * `/assets/...` URL points at the local filesystem instead of the backend.
 * Make every store image absolute so it always reaches 127.0.0.1:8787.
 */
const assetUrl = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed === "") return "";
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  return `${NOTES_BASE_URL}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
};

/**
 * Catalog icons are bundled only for a curated set.  For everything else
 * ask the shell backend: it resolves the installed .desktop/flatpak icon and
 * returns a monogram tile when the package is not installed yet, so a card
 * never ends up with an empty picture slot.
 */
const storeIconUrl = (app: Record<string, unknown>): string => {
  const explicit = asText(app.icon).trim();
  if (explicit !== "") return assetUrl(explicit);
  const lookup = asText(app.desktop) || asText(app.flatpak_id) || asText(app.id);
  return lookup === ""
    ? ""
    : assetUrl(`/api/icon?name=${encodeURIComponent(lookup)}`);
};

const iconError = (event: Event): void => {
  const image = event.target as HTMLImageElement;
  image.parentElement?.classList.remove("has-icon");
  image.remove();
};

const appBadge = (app: Record<string, unknown>): string => {
  if (appInstalled(app)) return "Установлено";
  if (asBool(app.verified)) return "Проверено";
  if (isFlatpak(app)) return "Flathub";
  if (isArch(app)) return "Arch";
  return "InfinityOS";
};

export class StoreApp {
  private readonly options: Options;
  private readonly client: StoreClient;
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly searchInput: HTMLInputElement;
  private readonly searchButton: HTMLButtonElement;
  private readonly statusLine: HTMLElement;
  private readonly jobOutput: HTMLElement;
  private readonly jobProgress: HTMLElement;
  private readonly jobBar: HTMLElement;
  private readonly jobBarFill: HTMLElement;
  private readonly jobPercent: HTMLElement;
  private readonly jobSpeed: HTMLElement;
  private readonly jobEta: HTMLElement;
  private readonly jobPhase: HTMLElement;
  private readonly updateBadge: HTMLElement;
  private tab: Tab = "catalog";
  private source: SearchSource = "catalog";
  private jobId = "";
  private jobPolling = false;
  private timer: number | undefined;
  private loading = false;
  private closed = false;
  private summary: Record<string, unknown> = {};
  private health: Record<string, unknown> = {};
  private catalogApps: unknown[] = [];
  private category = "all";
  private query = "";
  private catalogLimit = 120;
  private detail: Record<string, unknown> | null = null;
  private detailName = "";
  private detailLoading = false;

  constructor(options: Options) {
    this.options = options;
    this.client = new StoreClient({ run: options.run });
    this.root = h("div", { class: "store-app" });
    this.body = h("main", { class: "content" });
    this.searchInput = h("input", {
      attrs: {
        type: "search",
        placeholder: options.lang === "ru" ? "Найти приложение, игру или пакет…" : "Find an app, game or package…",
        spellcheck: "false",
        "aria-label": options.lang === "ru" ? "Поиск приложений" : "Search applications",
      },
    }) as HTMLInputElement;
    this.searchButton = h("button", {
      class: "search-btn",
      attrs: { type: "button", title: options.lang === "ru" ? "Найти" : "Search" },
    }, icon("search", 15), h("span", { text: options.lang === "ru" ? "Найти" : "Search" })) as HTMLButtonElement;
    this.statusLine = h("p", { class: "store-status", attrs: { role: "status", "aria-live": "polite" } });
    this.jobOutput = h("pre", { class: "store-job-output" });
    this.jobBarFill = h("span");
    this.jobBar = h("div", { class: "store-job-bar" }, this.jobBarFill);
    this.jobPercent = h("b", { class: "store-job-percent", text: "0%" });
    this.jobSpeed = h("span", { class: "store-job-speed" });
    this.jobEta = h("span", { class: "store-job-eta" });
    this.jobPhase = h("span", { class: "store-job-phase", text: this.l("Подготовка…", "Preparing…") });
    this.jobProgress = h(
      "div",
      { class: "store-job-progress" },
      this.jobBar,
      h("div", { class: "store-job-meta" }, this.jobPhase, this.jobPercent, this.jobSpeed, this.jobEta),
    );
    this.updateBadge = h("span", { class: "nav-badge", text: "0" });
    this.build();
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    if (this.closed) return;
    void this.refresh();
    void this.restoreJob();
    this.timer = window.setInterval(() => {
      if (this.closed) {
        if (this.timer !== undefined) window.clearInterval(this.timer);
        this.timer = undefined;
        return;
      }
      void this.pollJob();
    }, 1500);
  }

  close(): void {
    this.closed = true;
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    this.options.close?.();
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private build(): void {
    const nav = h("nav", { class: "nav", attrs: { "aria-label": this.l("Разделы магазина", "Store sections") } });
    const tabs: { id: Tab; ru: string; en: string; icon: string }[] = [
      { id: "catalog", ru: "Обзор", en: "Discover", icon: "home" },
      { id: "search", ru: "Поиск", en: "Search", icon: "search" },
      { id: "updates", ru: "Обновления", en: "Updates", icon: "download" },
      { id: "installed", ru: "Установлено", en: "Installed", icon: "check" },
      { id: "repos", ru: "Репозитории", en: "Repositories", icon: "grid" },
    ];
    for (const tab of tabs) {
      const button = h("button", {
        class: `nav-btn ${tab.id === this.tab ? "active" : ""}`.trim(),
        attrs: { type: "button", "data-store-tab": tab.id },
        on: {
          click: () => {
            this.tab = tab.id;
            this.updateTabs();
            void this.renderTab();
          },
        },
      }, icon(tab.icon, 17), h("span", { text: this.l(tab.ru, tab.en) }));
      if (tab.id === "updates") button.append(this.updateBadge);
      nav.append(button);
    }

    const stats = h("div", { class: "rail-stats" },
      h("div", {}, h("b", { attrs: { "data-stat-installed": "true" }, text: "—" }), h("span", { text: this.l("установлено", "installed") })),
      h("div", {}, h("b", { attrs: { "data-stat-available": "true" }, text: "—" }), h("span", { text: this.l("доступно", "available") })),
      h("div", {}, h("b", { attrs: { "data-stat-updates": "true" }, text: "—" }), h("span", { text: this.l("обновлений", "updates") })),
    );

    const rail = h("aside", { class: "rail" },
      h("div", { class: "brand" },
        h("span", { class: "brand-mark", attrs: { "aria-hidden": "true" } }, icon("infinity", 25)),
        h("div", {}, h("b", { text: "InfinityOS" }), h("span", { text: "app store" }))),
      h("div", { class: "rail-label", text: this.l("Магазин", "Store") }),
      nav,
      h("div", { class: "rail-spacer" }),
      h("div", { class: "rail-card" },
        h("div", { class: "rail-card-head" },
          h("h4", { text: this.l("Библиотека", "Library") }),
          h("span", { class: "live-chip", text: this.l("live", "live") })),
        stats,
        h("div", { class: "disk" },
          h("div", { class: "disk-line" },
            h("span", { text: this.l("Источники", "Sources") }),
            h("b", { text: "pacman · AUR · Flathub" })),
          h("div", { class: "disk-bar" }, h("span", { attrs: { style: "width:100%" } })))),
      h("div", { class: "rail-sources" },
        h("span", { text: "pacman" }), h("span", { text: "AUR" }), h("span", { text: "Flatpak" }), h("span", { text: "local-first" })),
    );

    const topbar = h("header", { class: "topbar" },
      h("div", { class: "crumbs" },
        h("span", { text: "InfinityOS" }), icon("chevronRight", 12), h("b", { text: this.l("Магазин приложений", "App store") })),
      h("div", { class: "top-actions" },
        h("button", { class: "icon-btn", attrs: { type: "button", title: this.l("Обновить базы пакетов", "Refresh package databases") }, on: { click: () => void this.refreshDatabases() } }, icon("refresh", 15)),
        h("button", { class: "icon-btn", attrs: { type: "button", title: this.l("Обновить каталог", "Refresh catalog") }, on: { click: () => void this.refresh() } }, icon("download", 15)),
        h("button", { class: "avatar", attrs: { type: "button", title: "InfinityOS", "aria-label": "InfinityOS" }, text: "I" })),
    );

    const workspace = h("div", { class: "workspace" },
      topbar,
      h("div", { class: "store-status-wrap" }, this.statusLine),
      this.body,
      h("section", { class: "store-job" },
        h("div", { class: "store-job-head" },
          h("b", { text: this.l("Операция", "Job") }),
          h("span", { text: this.l("установка и обновления", "install and updates") }),
          h("button", { class: "text-btn", attrs: { type: "button" }, on: { click: () => this.root.querySelector(".store-job")?.classList.remove("active") } }, icon("close", 13))),
        this.jobProgress,
        this.jobOutput),
    );

    replace(this.root, h("div", { class: "app-shell store-dashboard" }, rail, workspace));
    this.searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") void this.search();
    });
    this.searchButton.addEventListener("click", () => void this.search());
    this.updateTabs();
    this.renderEmpty();
  }

  private renderEmpty(): void {
    replace(this.body, h("section", { class: "section" }, h("div", { class: "search-empty" }, icon("spark", 26), h("b", { text: this.l("Загружаем каталог…", "Loading the catalog…") }))));
  }

  private updateTabs(): void {
    for (const button of this.root.querySelectorAll<HTMLElement>("[data-store-tab]")) {
      button.classList.toggle("active", button.dataset.storeTab === this.tab);
    }
  }

  private updateStats(): void {
    const installed = this.root.querySelector<HTMLElement>("[data-stat-installed]");
    const available = this.root.querySelector<HTMLElement>("[data-stat-available]");
    const updates = this.root.querySelector<HTMLElement>("[data-stat-updates]");
    if (installed !== null) installed.textContent = formatCount(this.summary.installed);
    if (available !== null) available.textContent = formatCount(this.summary.available);
    if (updates !== null) updates.textContent = formatCount(this.summary.update_count);
    this.updateBadge.textContent = formatCount(this.summary.update_count);
    this.updateBadge.classList.toggle("hidden", asNumber(this.summary.update_count) === 0);
  }

  private statusChips(): HTMLElement {
    const archReady = asBool(this.health.arch_ready);
    const pacman = asBool(this.health.pacman);
    const aurReady = asBool(this.health.aur_ready);
    const helper = asText(this.health.aur_helper);
    const flatpak = asBool(this.health.flatpak);
    const chip = (tone: string, label: string, title: string): HTMLElement =>
      h("span", { class: `store-health ${tone}`, attrs: { title } },
        icon(tone === "good" ? "check" : "info", 12),
        h("span", { text: label }));
    const chips = h("div", { class: "store-status-chips" },
      chip(archReady ? "good" : "warn",
        archReady ? this.l("Arch: готов", "Arch: ready") : this.l("Arch: нет базы", "Arch: no database"),
        asText(this.health.arch_error) || this.l("Официальные репозитории Arch", "Official Arch repositories")),
      chip(aurReady ? "good" : "info",
        helper !== ""
          ? `AUR: ${helper}`
          : aurReady ? this.l("AUR: вручную", "AUR: manual") : this.l("AUR: опционально", "AUR: optional"),
        asText(this.health.aur_error) || this.l("AUR через paru/yay или git + makepkg", "AUR via paru/yay or git + makepkg")),
      chip(flatpak ? "good" : "info",
        flatpak ? "Flatpak: готов" : "Flatpak: нет",
        this.l("Пользовательские Flatpak-приложения", "User Flatpak applications")),
    );
    if (!archReady && pacman) {
      chips.append(h("button", { class: "soft-pill", attrs: { type: "button" }, on: { click: () => void this.refreshDatabases() } }, icon("refresh", 12), h("span", { text: this.l("Обновить базы", "Refresh databases") })));
    }
    return chips;
  }

  private async refresh(): Promise<void> {
    if (this.closed || this.loading) return;
    this.loading = true;
    this.statusLine.textContent = this.l("Загружаем каталог…", "Loading the catalog…");
    const [summary, health] = await Promise.all([
      this.client.summary(),
      this.client.health(),
    ]);
    this.loading = false;
    if (!summary.ok) {
      this.statusLine.textContent = summary.error;
      return;
    }
    if (health.ok) this.health = asRecord(health.value);
    this.summary = asRecord(summary.value);
    this.catalogApps = asArray(this.summary.apps);
    this.updateStats();
    this.statusLine.textContent = this.l(
      `${formatCount(this.summary.installed)} установлено · ${formatCount(this.summary.available)} доступно · ${formatCount(this.summary.update_count)} обновлений`,
      `${formatCount(this.summary.installed)} installed · ${formatCount(this.summary.available)} available · ${formatCount(this.summary.update_count)} updates`,
    );
    await this.renderTab();
  }

  private async renderTab(): Promise<void> {
    switch (this.tab) {
      case "catalog": this.renderCatalog(); break;
      case "search": this.renderSearch(); break;
      case "updates": this.renderUpdates(asArray(this.summary.updates)); break;
      case "installed": await this.renderInstalled(); break;
      case "repos": await this.renderRepos(); break;
    }
  }

  private appIcon(app: Record<string, unknown>, size = 18): HTMLElement {
    const name = appName(app);
    const accent = accentOf(app);
    const iconUrl = storeIconUrl(app);
    const box = h("span", { class: "app-icon", attrs: { style: `--accent:${accent};width:${size}px;height:${size}px` } },
      h("span", { class: "catalog-icon-letter", text: initials(name) }));
    if (iconUrl !== "") {
      const image = h("img", {
        class: "catalog-icon-img",
        attrs: { src: iconUrl, alt: "", loading: "lazy" },
        on: { error: iconError },
      }) as HTMLImageElement;
      box.classList.add("has-icon");
      box.append(image);
    }
    return box;
  }

  private appArt(app: Record<string, unknown>): HTMLElement {
    const accent = accentOf(app);
    const art = h("div", {
      class: "app-art",
      attrs: { style: `--accent:${accent};--art:radial-gradient(120% 120% at 15% 0%, ${accent}55, transparent 58%), linear-gradient(150deg, ${accent}22, rgba(6,10,18,.96))` },
    },
      h("span", { class: "app-chip", text: appCategory(app) }),
      asBool(app.verified) ? h("span", { class: "app-rating", text: "✓" }) : null,
      h("span", { class: "app-art-watermark", attrs: { "aria-hidden": "true" } }, this.appIconContent(app)));
    return art;
  }

  private actionButton(label: string, run: () => void, kind: "install" | "open" | "remove" | "busy" = "install", disabled = false): HTMLButtonElement {
    const button = h("button", {
      class: `install-btn ${kind === "open" ? "is-installed" : ""}`.trim(),
      attrs: { type: "button" },
      on: { click: (event: Event) => { event.stopPropagation(); run(); } },
    }, icon(kind === "open" ? "play" : kind === "remove" ? "trash" : "download", 12), h("span", { text: label })) as HTMLButtonElement;
    button.disabled = disabled || kind === "busy";
    return button;
  }

  private appActions(app: Record<string, unknown>, compact = false): HTMLElement {
    const installed = appInstalled(app);
    const actions = h("div", { class: "bento-actions" });
    if (installed) {
      actions.append(this.actionButton(compact ? "" : this.l("Открыть", "Open"), () => void this.launchApp(app), "open"));
      actions.append(this.actionButton(compact ? "" : this.l("Удалить", "Remove"), () => void this.removeApp(app), "remove"));
      return actions;
    }
    if (isFlatpak(app)) {
      actions.append(this.actionButton(compact ? "" : this.l("Установить", "Install"), () => void this.installFlatpak(appFlatpak(app)), "install", appFlatpak(app) === ""));
    } else if (isArch(app)) {
      actions.append(this.actionButton(compact ? "" : this.l("Установить", "Install"), () => void this.installPackage(appPackage(app), "arch"), "install", appPackage(app) === ""));
    } else {
      actions.append(h("span", { class: "store-badge", text: this.l("В системе", "Built-in") }));
    }
    return actions;
  }

  private renderHero(): HTMLElement {
    const quick = ["Firefox", "Telegram", "Steam", "Blender", "OpenCode", "VS Code"];
    return h("section", { class: "hero store-hero" },
      h("div", { class: "hero-copy" },
        h("span", { class: "eyebrow" }, h("span", { class: "dot" }), h("span", { text: this.l("InfinityOS Store · каталог системы", "InfinityOS Store · system catalog") })),
        h("h1", {}, h("span", { text: this.l("Приложения, которые ", "Apps that make ") }), h("br"), h("span", { class: "grad", text: this.l("делают систему вашей.", "the system yours.") })),
        h("p", { text: this.l("Подборка приложений, игр и инструментов для InfinityOS. Каталог, Arch, AUR и Flatpak — в одном месте, с понятными карточками и установкой в один клик.", "A curated collection of apps, games and tools for InfinityOS. Catalog, Arch, AUR and Flatpak in one place, with clear cards and one-click installs.") }),
        h("div", { class: "search-row" },
          h("div", { class: "search-box" }, icon("search", 17), this.searchInput, h("kbd", { text: "Enter" })),
          this.searchButton),
        h("div", { class: "quick-row" },
          h("b", { text: this.l("Попробуйте:", "Try:") }),
          ...quick.map((name) => h("button", {
            class: "quick-chip",
            attrs: { type: "button" },
            on: { click: () => { this.searchInput.value = name; void this.search(); } },
          }, name))),
        h("div", { class: "hero-stats" },
          h("span", { class: "hero-stat" }, icon("grid", 12), h("b", { text: formatCount(this.summary.available) }), h("span", { text: this.l("приложений", "apps") })),
          h("span", { class: "hero-stat" }, icon("download", 12), h("b", { text: formatCount(this.summary.update_count) }), h("span", { text: this.l("обновлений", "updates") })),
          h("span", { class: "hero-stat" }, icon("check", 12), h("b", { text: "local-first" }), h("span", { text: this.l("поиск", "search") }))),
        this.statusChips()),
      h("div", { class: "hero-visual", attrs: { "aria-hidden": "true" } },
        h("div", { class: "hero-ring" }),
        h("div", { class: "hero-tile tile-1", attrs: { style: "--tile:#26a5e4" } }, icon("apps", 42)),
        h("div", { class: "hero-tile tile-2", attrs: { style: "--tile:#5865f2" } }, icon("infinity", 52)),
        h("div", { class: "hero-tile tile-3", attrs: { style: "--tile:#66c0f4" } }, icon("play", 40)),
        h("div", { class: "hero-float float-1" }, h("b", { text: "64" }), h("span", { text: this.l("встроенных", "built-in") })),
        h("div", { class: "hero-float float-2" }, h("b", { text: "400+" }), h("span", { text: this.l("Arch-пакетов", "Arch packages") }))),
    );
  }

  private popularApps(): Record<string, unknown>[] {
    const apps = this.catalogApps.map(asRecord);
    const byId = new Map(apps.map((app) => [asText(app.id), app]));
    const popular = asArray(this.summary.popular).map(asText);
    const rows: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    for (const id of popular) {
      const app = byId.get(id);
      if (app !== undefined && !seen.has(appName(app))) {
        rows.push(app);
        seen.add(appName(app));
      }
    }
    const preferred = ["OpenCode", "Visual Studio Code", "Firefox", "Steam", "Telegram", "Discord", "Spotify", "VLC", "Blender", "GIMP", "Krita", "OBS Studio", "LibreOffice", "Thunderbird", "Signal", "qBittorrent", "Audacity", "Inkscape", "Kdenlive", "Zen"];
    for (const name of preferred) {
      if (rows.length >= 20) break;
      const app = apps.find((item) => appName(item).toLowerCase() === name.toLowerCase());
      if (app !== undefined && !seen.has(appName(app))) {
        rows.push(app);
        seen.add(appName(app));
      }
    }
    for (const app of apps) {
      if (rows.length >= 20) break;
      if (!seen.has(appName(app)) && appInstalled(app)) {
        rows.push(app);
        seen.add(appName(app));
      }
    }
    return rows.slice(0, 20);
  }

  private bentoCard(app: Record<string, unknown>, size: CardSize, index: number): HTMLElement {
    const installed = appInstalled(app);
    const accent = accentOf(app);
    const badge = index === 0 ? this.l("№1 в подборке", "#1 pick") : index === 1 ? this.l("Выбор редакции", "Editor's choice") : index === 2 ? this.l("Хит недели", "Hit of the week") : appCategory(app);
    return h("article", {
      class: `bento-card is-${size} ${installed ? "is-installed" : ""}`.trim(),
      attrs: { style: `--accent:${accent};--art:radial-gradient(120% 130% at 18% 0%, ${accent}66, transparent 60%), linear-gradient(150deg, ${accent}22, rgba(7,12,22,.97))` },
    },
      h("div", { class: "bento-top" },
        h("span", { class: "bento-icon" }, this.appIconContent(app)),
        h("span", { class: `bento-pill ${index === 0 ? "hot" : index === 1 ? "editor" : ""}`.trim(), text: badge })),
      h("span", { class: "bento-watermark", attrs: { "aria-hidden": "true" } }, this.appIconContent(app)),
      h("div", { class: "bento-bottom" },
        h("div", { class: "bento-copy" },
          h("span", { class: "bento-kicker", text: appCategory(app) }),
          h("h3", { text: appName(app) }),
          h("p", { class: "bento-desc", text: appDescription(app) }),
          h("div", { class: "bento-meta" },
            h("span", { class: "star", text: installed ? this.l("установлено", "installed") : this.l("готово к установке", "ready to install") }),
            h("span", { class: "sep" }),
            h("span", { text: isFlatpak(app) ? "Flathub" : isArch(app) ? `Arch · ${asText(app.repo) || "extra"}` : "InfinityOS" }),
            appSize(app) > 0 ? h("span", { class: "sep" }) : null,
            appSize(app) > 0 ? h("span", { text: formatSize(appSize(app)) }) : null)),
        this.appActions(app, true)),
    );
  }

  private appIconContent(app: Record<string, unknown>): HTMLElement {
    const letter = h("span", { class: "catalog-icon-letter", text: initials(appName(app)) });
    const iconUrl = storeIconUrl(app);
    if (iconUrl === "") return letter;
    return h("span", { class: "catalog-icon has-icon" },
      letter,
      h("img", {
        class: "catalog-icon-img",
        attrs: { src: iconUrl, alt: "", loading: "lazy" },
        on: { error: iconError },
      }));
  }

  private renderCatalog(): void {
    const apps = this.catalogApps.map(asRecord);
    const categories = new Map<string, { label: string; count: number }>();
    for (const app of apps) {
      const key = appCategoryKey(app);
      const row = categories.get(key) ?? { label: appCategory(app), count: 0 };
      row.count += 1;
      categories.set(key, row);
    }
    const filtered = this.category === "all"
      ? apps
      : apps.filter((app) => appCategoryKey(app) === this.category);
    const visible = filtered.slice(0, this.catalogLimit);
    const chips = h("div", { class: "category-row" },
      h("button", {
        class: `chip ${this.category === "all" ? "active" : ""}`.trim(),
        attrs: { type: "button" },
        on: { click: () => { this.category = "all"; this.catalogLimit = 120; this.renderCatalog(); } },
      }, h("span", { text: this.l("Все", "All") }), h("span", { text: String(apps.length) })),
      ...[...categories.entries()]
        .sort((a, b) => b[1].count - a[1].count)
        .map(([key, row]) => h("button", {
          class: `chip ${this.category === key ? "active" : ""}`.trim(),
          attrs: { type: "button" },
          on: { click: () => { this.category = key; this.catalogLimit = 120; this.renderCatalog(); } },
        }, h("span", { text: row.label }), h("span", { text: String(row.count) }))));

    const popular = this.popularApps();
    const sizes: CardSize[] = ["hero", "featured", "featured", "small", "small", "small", "small", "small", "small", "medium", "medium", "slim", "slim", "slim", "slim", "slim", "slim", "slim", "slim", "slim"];
    const popularSection = h("section", { class: "section" },
      h("div", { class: "section-head" },
        h("div", {},
          h("span", { class: "section-kicker", text: this.l("Подборка недели", "This week's picks") }),
          h("h2", {}, h("span", { text: this.l("Популярное сейчас", "Popular now") }), h("span", { class: "count-pill", text: String(popular.length) })),
          h("p", { text: this.l("Крупные обложки, живая сетка и приложения, которые устанавливают чаще всего.", "Large artwork, a lively grid and the apps people install most.") })),
        h("div", { class: "section-tools" },
          h("span", { class: "soft-pill" }, icon("clock", 12), h("span", { text: this.l("За неделю", "This week") })),
          h("button", { class: "text-btn", attrs: { type: "button" }, on: { click: () => { this.category = "all"; this.body.querySelector(".section")?.scrollIntoView({ behavior: "smooth" }); } } }, h("span", { text: this.l("Все приложения →", "All apps →") })))),
      h("div", { class: "bento" }, ...popular.map((app, index) => this.bentoCard(app, sizes[index] ?? "slim", index))),
    );

    const catalogSection = h("section", { class: "section" },
      h("div", { class: "section-head" },
        h("div", {},
          h("span", { class: "section-kicker", text: this.l("Остальные приложения", "More applications") }),
          h("h2", {}, h("span", { text: this.l("Каталог", "Catalog") }), h("span", { class: "count-pill", text: String(filtered.length) })),
          h("p", { text: this.l("Обложки, рейтинги и источники — карточки стали заметно полезнее.", "Artwork, badges and sources make every card more useful.") })),
        h("div", { class: "section-tools" },
          h("span", { class: "soft-pill" }, icon("grid", 12), h("span", { text: this.l("По категориям", "By category") })))),
      chips,
      h("div", { class: "catalog-grid" }, ...visible.map((app) => this.catalogCard(app))),
      filtered.length > visible.length
        ? h("div", { class: "store-more" }, h("button", { class: "search-btn", attrs: { type: "button" }, on: { click: () => { this.catalogLimit += 120; this.renderCatalog(); } } }, icon("download", 14), h("span", { text: this.l(`Показать ещё ${Math.min(120, filtered.length - visible.length)}`, `Show ${Math.min(120, filtered.length - visible.length)} more`) })))
        : null,
    );

    replace(this.body, this.renderHero(), popularSection, catalogSection);
  }

  private catalogCard(app: Record<string, unknown>): HTMLElement {
    const installed = appInstalled(app);
    const size = appSize(app);
    return h("article", {
      class: `app-card ${installed ? "is-installed" : ""}`.trim(),
      attrs: { style: `--accent:${accentOf(app)}` },
    },
      this.appArt(app),
      h("div", { class: "app-body" },
        h("div", { class: "app-title-row" },
          h("span", { class: "app-icon" }, this.appIconContent(app)),
          h("div", { class: "app-title" }, h("h3", { text: appName(app) }), h("span", { text: `${asText(app.vendor) || (isArch(app) ? "Arch Linux" : "InfinityOS")} · ${appCategory(app)}` }))),
        h("p", { class: "app-desc", text: appDescription(app) }),
        h("div", { class: "app-sources" },
          h("span", { text: isFlatpak(app) ? "Flathub" : isArch(app) ? `Arch · ${asText(app.repo) || "extra"}` : "InfinityOS" }),
          size > 0 ? h("span", { text: formatSize(size) }) : null,
          installed ? h("span", { text: this.l("установлено", "installed") }) : null),
        h("div", { class: "app-foot" },
          h("span", { class: "app-source", text: asText(app.version) || asText(app.package) || asText(app.id) }),
          isArch(app) ? this.detailsButton(appPackage(app)) : null,
          this.appActions(app))),
    );
  }

  private detailsButton(name: string): HTMLButtonElement {
    return h("button", {
      class: "install-btn",
      attrs: { type: "button" },
      on: { click: (event: Event) => { event.stopPropagation(); void this.showPackageDetails(name); } },
    }, icon("info", 12), h("span", { text: this.l("Детали", "Details") })) as HTMLButtonElement;
  }

  private async showPackageDetails(name: string): Promise<void> {
    if (name === "") return;
    this.detailName = name;
    this.detailLoading = true;
    this.detail = null;
    this.renderDetail();
    const result = await this.client.request("GET", `/api/store/pkg?name=${encodeURIComponent(name)}`);
    this.detailLoading = false;
    if (!result.ok) {
      this.detail = { ok: false, error: result.error };
    } else {
      this.detail = asRecord(result.value);
    }
    this.renderDetail();
  }

  private renderDetail(): void {
    this.root.querySelector(".store-detail-overlay")?.remove();
    if (this.detail === null && !this.detailLoading) return;
    const detail = this.detail ?? {};
    const info = asRecord(detail.info);
    const rows = Object.entries(info).slice(0, 30).map(([key, value]) =>
      h("div", { class: "store-detail-row" }, h("span", { text: key }), h("b", { text: asText(value) })));
    const overlay = h("div", {
      class: "store-detail-overlay",
      on: { click: (event: Event) => { if (event.target === overlay) this.closeDetail(); } },
    },
      h("section", { class: "store-detail-panel" },
        h("div", { class: "store-detail-head" },
          h("div", {}, h("span", { class: "section-kicker", text: asText(detail.source) || "package" }), h("h3", { text: this.detailName })),
          h("button", { class: "icon-btn", attrs: { type: "button", title: this.l("Закрыть", "Close") }, on: { click: () => this.closeDetail() } }, icon("close", 15))),
        this.detailLoading
          ? h("div", { class: "search-empty" }, icon("clock", 24), h("b", { text: this.l("Читаем пакет…", "Reading the package…") }))
          : detail.ok === false
            ? h("div", { class: "search-empty" }, h("b", { text: asText(detail.error) || this.l("Пакет не найден", "Package not found") }))
            : rows.length === 0
              ? h("div", { class: "search-empty" }, h("b", { text: this.l("Нет данных", "No data") }))
              : h("div", { class: "store-detail-grid" }, ...rows),
        h("div", { class: "store-detail-actions" },
          h("button", { class: "search-btn", attrs: { type: "button" }, on: { click: () => void this.installPackage(this.detailName, "arch") } }, icon("download", 14), h("span", { text: this.l("Установить из Arch", "Install from Arch") })),
          h("button", { class: "text-btn", attrs: { type: "button" }, on: { click: () => this.closeDetail() } }, h("span", { text: this.l("Закрыть", "Close") })))),
    );
    this.root.append(overlay);
  }

  private closeDetail(): void {
    this.detail = null;
    this.detailLoading = false;
    this.root.querySelector(".store-detail-overlay")?.remove();
  }

  private renderSearch(): void {
    const sources: { id: SearchSource; label: string }[] = [
      { id: "catalog", label: this.l("Каталог", "Catalog") },
      { id: "arch", label: "Arch" },
      { id: "aur", label: "AUR" },
      { id: "flatpak", label: "Flatpak" },
    ];
    const sourceRow = h("div", { class: "category-row" },
      ...sources.map((source) => {
        const disabled = source.id === "aur" && !asBool(this.health.aur_ready);
        return h("button", {
          class: `chip ${this.source === source.id ? "active" : ""}`.trim(),
          attrs: { type: "button", ...(disabled ? { title: asText(this.health.aur_error) } : {}) },
          on: {
            click: () => {
              if (disabled) {
                this.statusLine.textContent = asText(this.health.aur_error)
                  || this.l("AUR опционален: поиск по Arch работает.", "AUR is optional: Arch search works.");
                return;
              }
              this.source = source.id;
              this.renderSearch();
            },
          },
        }, h("span", { text: source.label }));
      }));
    const banner = h("div", { class: "search-banner" },
      h("span", { class: "search-banner-icon" }, icon("check", 16)),
      h("div", {},
        h("b", { text: this.l("Локальный каталог отвечает сразу", "The local catalog answers instantly") }),
        h("span", { text: this.l("Поиск по 564 приложениям без интернета. Arch, AUR и Flatpak подключаются по запросу.", "Search 564 apps without the network. Arch, AUR and Flatpak are queried on demand.") })));
    replace(this.body,
      h("section", { class: "section search-section" },
        h("div", { class: "section-head" },
          h("div", {},
            h("span", { class: "section-kicker", text: this.l("Поиск", "Search") }),
            h("h2", {}, h("span", { text: this.l("Найти приложение", "Find an application") })),
            h("p", { text: this.l("Фильтр по локальному каталогу или удалённый поиск по пакетным источникам.", "Filter the local catalog or search remote package sources.") })),
          h("div", { class: "section-tools" },
            h("button", { class: "text-btn", attrs: { type: "button" }, on: { click: () => { this.tab = "catalog"; this.updateTabs(); void this.renderTab(); } } }, h("span", { text: this.l("← Вернуться в магазин", "← Back to the store") })))),
        h("div", { class: "search-row" }, h("div", { class: "search-box" }, icon("search", 17), this.searchInput, h("kbd", { text: "Enter" })), this.searchButton),
        sourceRow,
        banner,
        h("div", { class: "search-results" }, this.localSearchResults())),
    );
  }

  private localSearchResults(): HTMLElement {
    const query = this.searchInput.value.trim().toLowerCase();
    if (query === "") {
      return h("div", { class: "search-empty" }, icon("search", 26), h("b", { text: this.l("Введите запрос", "Type a query") }), h("span", { text: this.l("Например: Firefox, Telegram, Steam, Blender.", "For example: Firefox, Telegram, Steam, Blender.") }));
    }
    if (this.source !== "catalog") {
      return h("div", { class: "search-empty" }, icon("globe", 26), h("b", { text: this.l(`Поиск в ${this.source}`, `Searching ${this.source}`) }), h("span", { text: this.l("Нажмите Enter или «Найти», чтобы выполнить удалённый запрос.", "Press Enter or Search to run the remote query.") }));
    }
    const rows = this.catalogApps.map(asRecord).filter((app) => {
      const haystack = `${appName(app)} ${asText(app.vendor)} ${asText(app.description)} ${asText(app.summary)} ${asText(app.package)} ${asText(app.category_label)}`.toLowerCase();
      return haystack.includes(query);
    }).slice(0, 120);
    return h("div", { class: "catalog-grid" }, ...rows.map((app) => this.catalogCard(app)));
  }

  private async search(): Promise<void> {
    const query = this.searchInput.value.trim();
    if (query === "") return;
    this.query = query;
    this.tab = "search";
    this.updateTabs();
    this.renderSearch();
    if (this.source === "catalog") return;
    const results = h("div", { class: "catalog-grid" },
      h("div", { class: "search-empty" }, icon("search", 24), h("b", { text: this.l("Ищем…", "Searching…") })));
    const section = this.body.querySelector(".search-results");
    if (section !== null) replace(section, results);
    let rows: HTMLElement[] = [];
    try {
      if (this.source === "flatpak") {
        const output = await this.options.run(["flatpak", "search", "--columns=application,name,description", query]);
        for (const line of output.split(/\r?\n/)) {
          const parts = line.split("\t");
          if (parts.length < 2 || parts[0] === "") continue;
          if (rows.length >= 60) break;
          const id = parts[0] ?? "";
          const name = parts[1] ?? id;
          const description = parts[2] ?? id;
          rows.push(this.packageCard({ name: name || id, description: description || id, version: "", repo: id }, "flatpak", id));
        }
      } else {
        const result = this.source === "aur" ? await this.client.aur(query) : await this.client.arch(query);
        if (!result.ok) {
          if (section !== null) replace(section, h("div", { class: "search-empty" }, icon("warning", 24), h("b", { text: result.error })));
          return;
        }
        rows = asArray(asRecord(result.value).results).map((value) => {
          const pkg = asRecord(value);
          return this.packageCard(pkg, this.source === "aur" ? "aur" : "arch", asText(pkg.name));
        });
      }
    } catch (error) {
      if (section !== null) replace(section, h("div", { class: "search-empty" }, icon("warning", 24), h("b", { text: String(error) })));
      return;
    }
    if (section === null) return;
    replace(section,
      h("div", { class: "section-head" },
        h("div", {}, h("h2", { text: this.l(`Результаты: ${query}`, `Results: ${query}`) }), h("p", { text: `source: ${this.source} · ${rows.length}` }))),
      rows.length === 0
        ? h("div", { class: "search-empty" }, icon("search", 24), h("b", { text: this.l("Ничего не найдено", "Nothing found") }))
        : h("div", { class: "catalog-grid" }, ...rows));
  }

  private packageCard(pkg: Record<string, unknown>, source: string, installName: string): HTMLElement {
    const name = asText(pkg.name) || installName;
    const installed = asBool(pkg.installed);
    const accent = source === "aur" ? "#a78bfa" : "#67d7e8";
    const description = firstSentence(asText(pkg.description)) || this.l("Без описания", "No description");
    return h("article", { class: `app-card ${installed ? "is-installed" : ""}`.trim(), attrs: { style: `--accent:${accent}` } },
      h("div", { class: "app-art", attrs: { style: `--accent:${accent};--art:linear-gradient(150deg, ${accent}44, rgba(6,10,18,.96))` } },
        h("span", { class: "app-chip", text: source === "flatpak" ? "Flatpak" : source.toUpperCase() }),
        h("span", { class: "app-art-watermark", attrs: { "aria-hidden": "true" } }, icon("apps", 80))),
      h("div", { class: "app-body" },
        h("div", { class: "app-title-row" },
          h("span", { class: "app-icon" }, h("span", { class: "catalog-icon-letter", text: initials(name) })),
          h("div", { class: "app-title" }, h("h3", { text: name }), h("span", { text: `${asText(pkg.version) || "—"} · ${asText(pkg.repo) || source}` }))),
        h("p", { class: "app-desc", text: description }),
        h("div", { class: "app-sources" }, h("span", { text: source === "flatpak" ? "Flathub" : source })),
        h("div", { class: "app-foot" },
          h("span", { class: "app-source", text: installName }),
          h("button", {
            class: "install-btn",
            attrs: { type: "button", ...(installed ? { disabled: "disabled" } : {}) },
            on: {
              click: () => {
                if (installed) return;
                if (source === "flatpak") void this.installFlatpak(installName);
                else void this.installPackage(installName, source);
              },
            },
          }, icon(installed ? "check" : "download", 12), h("span", { text: installed ? this.l("Установлено", "Installed") : this.l("Установить", "Install") }))),
      ));
  }

  private renderUpdates(updates: unknown[]): void {
    const rows = updates.map((value) => {
      const item = asRecord(value);
      const file = asText(item.file);
      const name = asText(item.name) || asText(item.id);
      const kind = asText(item.kind);
      const policy = asText(item.policy);
      const held = asBool(item.held);
      const sourceId = asText(item.id).replace(/^(flatpak|aur):/, "");
      const update = (): void => {
        if (kind === "flatpak") void this.installFlatpak(sourceId);
        else if (kind === "aur") void this.installPackage(name, "aur");
        else void this.installUpdate(file);
      };
      return h("article", { class: "update-row" },
        h("span", { class: "update-icon" }, icon("download", 18)),
        h("div", { class: "update-copy" },
          h("b", { text: name }),
          h("span", { text: `${asText(item.installed_version) || "—"} → ${asText(item.version) || "—"} · ${asText(item.source) || kind || "package"}` }),
          policy !== ""
            ? h("span", { class: "store-hint", text: `${this.l("политика", "policy")}: ${policy}${asText(item.pinned_version) ? ` ${asText(item.pinned_version)}` : ""}` })
            : null),
        held
          ? h("span", { class: "store-badge warn", text: policy })
          : asBool(item.newer)
            ? h("button", { class: "install-btn", attrs: { type: "button" }, on: { click: update } }, icon("download", 12), h("span", { text: this.l("Обновить", "Update") }))
            : h("span", { class: "store-badge good", text: this.l("Актуально", "Current") }));
    });
    replace(this.body,
      h("section", { class: "section" },
        h("div", { class: "section-head" },
          h("div", {}, h("span", { class: "section-kicker", text: this.l("Обслуживание", "Maintenance") }), h("h2", { text: this.l("Обновления", "Updates") }), h("p", { text: this.l("Приложения и пакеты с более новыми версиями. Обновление выполняется через pacman и Flatpak.", "Apps and packages with newer versions. Updates run through pacman and Flatpak.") })),
          h("div", { class: "section-tools" }, h("span", { class: "soft-pill" }, icon("refresh", 12), h("span", { text: this.l("проверка при открытии", "checked on open") })))),
        rows.length === 0
          ? h("div", { class: "search-empty" }, icon("check", 26), h("b", { text: this.l("Всё актуально", "Everything is current") }))
          : h("div", { class: "update-grid" }, ...rows)));
  }

  private async renderInstalled(): Promise<void> {
    replace(this.body, h("div", { class: "search-empty", text: this.l("Загружаем установленные пакеты…", "Loading installed packages…") }));
    const [result, flatpakResult] = await Promise.all([
      this.client.installed(),
      this.client.flatpakStatus(),
    ]);
    if (!result.ok) {
      replace(this.body, h("div", { class: "search-empty" }, h("b", { text: result.error })));
      return;
    }
    const payload = asRecord(result.value);
    const policy = asRecord(asRecord(this.summary.policy).entries);
    const policyRow = (name: string): HTMLElement => {
      const entry = asRecord(policy[name]);
      const select = h("select", { class: "store-policy-select", attrs: { title: this.l("Политика обновлений", "Update policy") } }) as HTMLSelectElement;
      for (const [value, label] of [
        ["", this.l("обычно", "normal")],
        ["hold", "hold"],
        ["ignore", "ignore"],
        ["pin", "pin"],
      ] as [string, string][]) {
        select.append(h("option", { attrs: { value }, text: label }));
      }
      select.value = asText(entry.mode);
      select.addEventListener("change", () => void this.setPackagePolicy(name, select.value || "none"));
      return select;
    };
    const rows = asArray(payload.results).slice(0, 300).map((value) => {
      const pkg = asRecord(value);
      const name = asText(pkg.name);
      return h("article", { class: "installed-row" },
        h("span", { class: "app-icon has-icon", attrs: { style: "--accent:#48d597;width:30px;height:30px" } },
          h("span", { class: "catalog-icon-letter", text: initials(name) }),
          h("img", {
            class: "catalog-icon-img",
            attrs: { src: assetUrl(`/api/icon?name=${encodeURIComponent(name)}`), alt: "", loading: "lazy" },
            on: { error: iconError },
          })),
        h("div", { class: "installed-copy" }, h("b", { text: name }), h("span", { text: `${asText(pkg.version)}${pkg.explicit === true ? " · explicit" : ""}` })),
        h("span", { class: "store-badge", text: asText(pkg.repo) || "local" }),
        policyRow(name),
        h("button", { class: "install-btn is-installed", attrs: { type: "button" }, on: { click: () => void this.launchPackage(name) } }, icon("play", 12), h("span", { text: this.l("Открыть", "Open") })),
        h("button", { class: "install-btn", attrs: { type: "button" }, on: { click: () => void this.removePackage(name) } }, icon("trash", 12), h("span", { text: this.l("Удалить", "Remove") })));
    });
    const flatpakRows = asArray(flatpakResult.ok ? asRecord(flatpakResult.value).apps : []).map((value) => {
      const app = asRecord(value);
      const id = asText(app.id);
      const name = asText(app.name) || id;
      return h("article", { class: "installed-row" },
        h("span", { class: "app-icon has-icon", attrs: { style: "--accent:#67d7e8;width:30px;height:30px" } },
          h("span", { class: "catalog-icon-letter", text: initials(name) }),
          h("img", {
            class: "catalog-icon-img",
            attrs: { src: assetUrl(`/api/icon?name=${encodeURIComponent(id)}`), alt: "", loading: "lazy" },
            on: { error: iconError },
          })),
        h("div", { class: "installed-copy" }, h("b", { text: name }), h("span", { text: `${id}${asText(app.version) ? ` · ${asText(app.version)}` : ""}` })),
        h("span", { class: "store-badge", text: "flatpak" }),
        h("button", { class: "install-btn is-installed", attrs: { type: "button" }, on: { click: () => void this.launchFlatpakApp(id, name) } }, icon("play", 12), h("span", { text: this.l("Открыть", "Open") })),
        h("button", { class: "search-btn", attrs: { type: "button" }, on: { click: () => void this.editFlatpakPermissions(id, name) } },
          icon("shield", 12), h("span", { text: this.l("Права", "Permissions") })),
        h("button", { class: "install-btn", attrs: { type: "button" }, on: { click: () => void this.removeFlatpakApp(id, name) } }, icon("trash", 12), h("span", { text: this.l("Удалить", "Remove") })));
    });
    replace(this.body,
      h("section", { class: "section" },
        h("div", { class: "section-head" },
          h("div", {}, h("span", { class: "section-kicker", text: this.l("Библиотека", "Library") }), h("h2", { text: this.l("Установлено", "Installed") }), h("p", { text: `${rows.length} ${this.l("пакетов", "packages")}` }))),
        rows.length === 0
          ? h("div", { class: "search-empty", text: this.l("Список пуст", "The list is empty") })
          : h("div", { class: "installed-grid" }, ...rows)),
      flatpakRows.length === 0
        ? null
        : h("section", { class: "section", style: { marginTop: "18px" } },
            h("div", { class: "section-head" },
              h("div", {}, h("span", { class: "section-kicker", text: "Flatpak" }), h("h2", { text: this.l("Приложения Flatpak", "Flatpak applications") }), h("p", { text: this.l("Точечные права: сеть, устройства, файлы.", "Fine-grained access: network, devices, files.") }))),
            h("div", { class: "installed-grid" }, ...flatpakRows)));
  }

  private async renderRepos(): Promise<void> {
    replace(this.body, h("div", { class: "search-empty", text: this.l("Читаем репозитории…", "Reading repositories…") }));
    const [pacman, flatpak] = await Promise.all([
      this.options.run(["sh", "-c", "grep '^\\[' /etc/pacman.conf 2>/dev/null | tr -d '[]'"]),
      this.options.run(["sh", "-c", "flatpak remotes --columns=name,url 2>/dev/null || true"]),
    ]);
    const name = h("input", { class: "store-input", attrs: { type: "text", placeholder: this.l("имя (например extra)", "name (for example extra)") } }) as HTMLInputElement;
    const url = h("input", { class: "store-input", attrs: { type: "text", placeholder: "https://mirror.example.com/archlinux/$repo/os/$arch" } }) as HTMLInputElement;
    const customRepositories = new RepositoryBrowser({
      kind: "apps",
      lang: this.options.lang,
      run: this.options.run,
      onNotify: this.options.notify,
      confirm: (message) =>
        this.options.confirm === undefined
          ? Promise.resolve(window.confirm(message))
          : this.options.confirm({
              title: this.l("Репозитории приложений", "App repositories"),
              message,
              confirmText: this.l("Продолжить", "Continue"),
              cancelText: this.l("Отмена", "Cancel"),
              danger: true,
            }),
      installedApp: (repository, app) => repositoryAppInstalled(repository, app),
      onInstallApp: async (_repository, app) => {
        if (app.install.type === "flatpak") {
          await this.installFlatpak(app.install.id ?? "");
          return;
        }
        await this.installPackage(app.install.name ?? "", app.install.type);
      },
    }).element();
    replace(this.body,
      h("section", { class: "section" },
        h("div", { class: "section-head" },
          h("div", {}, h("span", { class: "section-kicker", text: this.l("Источники", "Sources") }), h("h2", { text: this.l("Репозитории", "Repositories") }), h("p", { text: this.l("Pacman, Flatpak и пользовательские репозитории приложений.", "Pacman, Flatpak and user app repositories.") }))),
        h("div", { class: "repo-grid" },
          h("section", { class: "repo-card" },
            h("div", { class: "repo-head" }, icon("terminal", 18), h("b", { text: "Pacman" })),
            h("pre", { class: "repo-list", text: pacman.trim() || "—" }),
            h("p", { class: "store-hint", text: this.l("Добавляет запись в /etc/pacman.conf и запускает pacman -Sy.", "Adds an entry to /etc/pacman.conf and runs pacman -Sy.") }),
            h("div", { class: "repo-form" }, name, url, h("button", { class: "search-btn", attrs: { type: "button" }, on: { click: () => void this.addRepository(name.value, url.value) } }, icon("plus", 14), h("span", { text: this.l("Добавить", "Add") })))),
          h("section", { class: "repo-card" },
            h("div", { class: "repo-head" }, icon("grid", 18), h("b", { text: "Flatpak" })),
            h("pre", { class: "repo-list", text: flatpak.trim() || "—" }),
            h("div", { class: "repo-actions" }, h("button", { class: "search-btn", attrs: { type: "button" }, on: { click: () => void this.addFlathub() } }, icon("plus", 14), h("span", { text: this.l("Добавить Flathub", "Add Flathub") }))))),
        customRepositories));
  }

  private async launchApp(app: Record<string, unknown>): Promise<void> {
    const id = asText(app.id);
    const kind = asText(app.kind);
    if (kind === "web" || id.startsWith("web:")) {
      const webappId = id.replace(/^web:/, "");
      if (webappId === "") return;
      if (this.options.openWebApp !== undefined) {
        this.options.openWebApp(webappId);
        return;
      }
      const result = await this.client.startWebapp(webappId);
      if (!result.ok) {
        this.statusLine.textContent = result.error;
        return;
      }
      const url = asText(asRecord(result.value).url);
      if (url !== "") window.open(url, "_blank", "noopener");
      return;
    }
    if (isFlatpak(app)) {
      await this.launchFlatpakApp(appFlatpak(app), appName(app));
      return;
    }
    const desktop = asText(app.desktop).replace(/\.desktop$/i, "");
    const exec = asText(app.exec);
    const packageName = appPackage(app);
    const launched = await this.launchDesktopOrCommand(desktop, exec, packageName);
    if (!launched) {
      this.statusLine.textContent = this.l(
        `Не удалось запустить «${appName(app)}». Проверьте, что приложение установлено.`,
        `Could not launch “${appName(app)}”. Check that the application is installed.`,
      );
    }
  }

  /**
   * Launch an installed desktop app from any XDG application directory.
   * `gio launch` needs the file itself (it does not search XDG), so try the
   * profile's own entries first and fall back to `gtk-launch` and the
   * catalog's Exec line.  The run callback returns stdout only, so the
   * `__STORE_LAUNCHED__` marker is the exit status we can trust.
   */
  private async launchDesktopOrCommand(desktop: string, exec: string, packageName: string): Promise<boolean> {
    const lines = ["launched=0"];
    if (desktop !== "") {
      lines.push(
        'for f in "$HOME/.local/share/applications/' + desktop + '.desktop" ' +
          '"/usr/share/applications/' + desktop + '.desktop" ' +
          '"/usr/local/share/applications/' + desktop + '.desktop"; do',
        '  if [ -f "$f" ]; then',
        '    gio launch "$f" >/dev/null 2>&1 && launched=1 && break',
        '  fi',
        'done',
        'if [ "$launched" = 0 ] && command -v gtk-launch >/dev/null 2>&1; then',
        `  gtk-launch ${shellQuote(desktop)} >/dev/null 2>&1 && launched=1`,
        'fi',
      );
    }
    if (exec !== "") {
      lines.push(
        'if [ "$launched" = 0 ]; then',
        `  setsid ${exec} >/dev/null 2>&1 &`,
        '  launched=1',
        'fi',
      );
    }
    if (packageName !== "") {
      lines.push(
        `if [ "$launched" = 0 ] && command -v ${shellQuote(packageName)} >/dev/null 2>&1; then`,
        `  setsid ${shellQuote(packageName)} >/dev/null 2>&1 &`,
        '  launched=1',
        'fi',
        'if [ "$launched" = 0 ] && command -v gtk-launch >/dev/null 2>&1; then',
        `  gtk-launch ${shellQuote(packageName)} >/dev/null 2>&1 && launched=1`,
        'fi',
      );
    }
    lines.push('if [ "$launched" = 1 ]; then echo __STORE_LAUNCHED__; fi');
    const output = await this.options.run(["sh", "-c", lines.join("\n")]);
    return output.includes("__STORE_LAUNCHED__");
  }

  private async launchPackage(name: string): Promise<void> {
    if (name === "") return;
    const launched = await this.launchDesktopOrCommand(name, "", name);
    if (!launched) {
      this.statusLine.textContent = this.l(
        `Не удалось запустить «${name}».`,
        `Could not launch “${name}”.`,
      );
    }
  }

  private async launchFlatpakApp(id: string, name: string): Promise<void> {
    if (id === "") return;
    await this.runAction(this.client.launchFlatpak(id), name);
  }

  private async installPackage(name: string, source: string): Promise<void> {
    if (name === "") return;
    if (source === "aur") {
      const review = await this.client.aurReview(name);
      if (!review.ok) {
        this.statusLine.textContent = review.error;
        return;
      }
      const payload = asRecord(review.value);
      if (payload.ok === false) {
        this.statusLine.textContent = asText(payload.error) || this.l("AUR недоступен", "AUR is unavailable");
        return;
      }
      this.showAurReview(name, payload);
      return;
    }
    const result = await this.client.installPackage(name, source);
    await this.reportJob(result, `install ${name}`);
  }

  private showAurReview(name: string, review: Record<string, unknown>): void {
    this.root.querySelector(".store-review-overlay")?.remove();
    const token = asText(review.token);
    const overlay = h("div", {
      class: "store-detail-overlay store-review-overlay",
      on: { click: (event: Event) => { if (event.target === overlay) overlay.remove(); } },
    },
      h("section", { class: "store-detail-panel store-review-panel" },
        h("div", { class: "store-detail-head" },
          h("div", {},
            h("span", { class: "section-kicker", text: "AUR · PKGBUILD" }),
            h("h3", { text: name })),
          h("button", { class: "icon-btn", attrs: { type: "button", title: this.l("Закрыть", "Close") }, on: { click: () => overlay.remove() } }, icon("close", 15))),
        h("p", { class: "store-hint", text: this.l(
          "Проверьте PKGBUILD перед сборкой. Установка разрешена только для показанной версии; если файл изменится, сборка отменится.",
          "Review the PKGBUILD before building. Installation is bound to this exact revision; if the file changes, the build is cancelled.",
        ) }),
        h("div", { class: "store-review-meta" },
          h("span", { class: "soft-pill", text: token.slice(0, 16) }),
          h("a", { class: "text-btn", attrs: { href: asText(review.url), target: "_blank", rel: "noopener" }, text: this.l("Страница AUR", "AUR page") })),
        h("pre", { class: "store-review-code", text: asText(review.pkgbuild) }),
        asText(review.srcinfo) === ""
          ? null
          : h("details", { class: "store-review-srcinfo" },
              h("summary", { text: ".SRCINFO" }),
              h("pre", { class: "store-review-code", text: asText(review.srcinfo) })),
        h("div", { class: "store-detail-actions" },
          h("button", { class: "search-btn", attrs: { type: "button" }, on: {
            click: () => { overlay.remove(); void this.startAurInstall(name, token); },
          } }, icon("download", 14), h("span", { text: this.l("Собрать и установить", "Build and install") })),
          h("button", { class: "text-btn", attrs: { type: "button" }, on: { click: () => overlay.remove() } },
            h("span", { text: this.l("Отмена", "Cancel") })))),
    );
    this.root.append(overlay);
  }

  private async startAurInstall(name: string, token: string): Promise<void> {
    const result = await this.client.installPackage(name, "aur", token);
    if (!result.ok) {
      // A changed PKGBUILD is an error response that carries a fresh review.
      const payload = asRecord(result.payload);
      if (payload.needs_review === true) {
        const review = asRecord(payload.review);
        this.statusLine.textContent = result.error;
        if (asText(review.token) !== "") this.showAurReview(name, review);
        return;
      }
      this.statusLine.textContent = result.error;
      return;
    }
    const payload = asRecord(result.value);
    if (payload.needs_review === true) {
      const review = asRecord(payload.review);
      this.statusLine.textContent = asText(payload.error)
        || this.l("PKGBUILD изменился, проверьте заново", "The PKGBUILD changed, review it again");
      if (asText(review.token) !== "") this.showAurReview(name, review);
      return;
    }
    await this.reportJob(result, `install ${name}`);
  }

  private async setPackagePolicy(name: string, mode: string): Promise<void> {
    const result = await this.client.setPackagePolicy(name, mode as "hold" | "ignore" | "pin" | "none");
    if (!result.ok) {
      this.statusLine.textContent = result.error;
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.statusLine.textContent = asText(payload.error) || this.l("Политика не сохранена", "Policy was not saved");
      return;
    }
    this.options.notify?.(this.l(`Политика ${name}: ${mode}`, `${name} policy: ${mode}`));
    await this.refresh();
  }

  private async editFlatpakPermissions(id: string, name: string): Promise<void> {
    const result = await this.client.flatpakOverrides(id);
    if (!result.ok) {
      this.statusLine.textContent = result.error;
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.statusLine.textContent = asText(payload.error) || this.l("Не удалось прочитать права", "Could not read permissions");
      return;
    }
    this.root.querySelector(".store-permissions-overlay")?.remove();
    const catalog = asRecord(payload.catalog);
    const enabled = asRecord(asRecord(payload.permissions).enabled);
    const boxes: { group: string; value: string; input: HTMLInputElement }[] = [];
    const groups = Object.keys(catalog).map((group) => {
      const values = asArray(catalog[group]).map(asText).filter((value) => value !== "");
      const active = asArray(enabled[group]).map(asText);
      return h("section", { class: "store-permission-group" },
        h("b", { text: group }),
        h("div", { class: "store-permission-values" },
          ...values.map((value) => {
            const input = h("input", { attrs: { type: "checkbox", ...(active.includes(value) ? { checked: "checked" } : {}) } }) as HTMLInputElement;
            boxes.push({ group, value, input });
            return h("label", { class: "store-permission-check" }, input, h("span", { text: value }));
          })));
    });
    const overlay = h("div", {
      class: "store-detail-overlay store-permissions-overlay",
      on: { click: (event: Event) => { if (event.target === overlay) overlay.remove(); } },
    },
      h("section", { class: "store-detail-panel store-permissions-panel" },
        h("div", { class: "store-detail-head" },
          h("div", {},
            h("span", { class: "section-kicker", text: "Flatpak · permissions" }),
            h("h3", { text: name || id })),
          h("button", { class: "icon-btn", attrs: { type: "button", title: this.l("Закрыть", "Close") }, on: { click: () => overlay.remove() } }, icon("close", 15))),
        h("p", { class: "store-hint", text: id }),
        payload.has_overrides === true
          ? h("p", { class: "store-hint", text: this.l("Права переопределены пользователем.", "User overrides are active.") })
          : null,
        groups.length === 0
          ? h("div", { class: "search-empty", text: this.l("Нет доступных прав", "No editable permissions") })
          : h("div", { class: "store-permission-groups" }, ...groups),
        h("div", { class: "store-detail-actions" },
          h("button", { class: "search-btn", attrs: { type: "button" }, on: {
            click: async () => {
              const permissions: Record<string, string[]> = {};
              for (const group of Object.keys(catalog)) permissions[group] = [];
              for (const box of boxes) {
                if (!box.input.checked) continue;
                (permissions[box.group] ??= []).push(box.value);
              }
              const saved = await this.client.flatpakSetOverrides(id, permissions);
              if (!saved.ok) { this.statusLine.textContent = saved.error; return; }
              const savedPayload = asRecord(saved.value);
              if (savedPayload.ok === false) { this.statusLine.textContent = asText(savedPayload.error); return; }
              overlay.remove();
              this.options.notify?.(this.l("Права Flatpak сохранены", "Flatpak permissions saved"));
              await this.refresh();
            },
          } }, icon("check", 14), h("span", { text: this.l("Сохранить", "Save") })),
          h("button", { class: "text-btn", attrs: { type: "button" }, on: {
            click: async () => {
              if (!(await this.confirm(this.l("Сбросить права Flatpak?", "Reset Flatpak permissions?"), name || id))) return;
              const reset = await this.client.flatpakResetOverrides(id);
              if (!reset.ok) { this.statusLine.textContent = reset.error; return; }
              overlay.remove();
              this.options.notify?.(this.l("Права сброшены", "Permissions reset"));
              await this.refresh();
            },
          } }, h("span", { text: this.l("Сбросить", "Reset") })),
          h("button", { class: "text-btn", attrs: { type: "button" }, on: { click: () => overlay.remove() } },
            h("span", { text: this.l("Закрыть", "Close") })))),
    );
    this.root.append(overlay);
  }

  private async removePackage(name: string): Promise<void> {
    if (name === "") return;
    if (!(await this.confirm(this.l("Удалить пакет?", "Remove package?"), name))) return;
    const result = await this.client.removePackage(name, "arch");
    await this.reportJob(result, `remove ${name}`);
  }

  private async installFlatpak(id: string): Promise<void> {
    if (id === "") return;
    const result = await this.client.installFlatpak(id);
    await this.reportJob(result, `flatpak ${id}`);
  }

  private async installUpdate(file: string): Promise<void> {
    if (file === "") return;
    const result = await this.client.installUpdate(file);
    await this.reportJob(result, file);
  }

  private async removeFlatpakApp(id: string, name: string): Promise<void> {
    if (id === "") return;
    if (!(await this.confirm(this.l("Удалить приложение?", "Remove application?"), name))) return;
    const result = await this.client.removeFlatpak(id);
    await this.reportJob(result, `remove ${name}`);
  }

  private async removeApp(app: Record<string, unknown>): Promise<void> {
    const name = appName(app);
    if (isFlatpak(app)) {
      if (!(await this.confirm(this.l("Удалить приложение?", "Remove application?"), name))) return;
      const result = await this.client.removeFlatpak(appFlatpak(app));
      await this.reportJob(result, `remove ${name}`);
      return;
    }
    if (isArch(app)) {
      await this.removePackage(appPackage(app));
      return;
    }
    if (!(await this.confirm(this.l("Скрыть приложение?", "Hide application?"), name))) return;
    const result = await this.client.removeApp(asText(app.id));
    if (!result.ok) {
      this.statusLine.textContent = result.error;
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.statusLine.textContent = asText(payload.error) || this.l(
        "Не удалось скрыть приложение.",
        "Could not hide the application.",
      );
      return;
    }
    this.options.notify?.(this.l("Скрыто", "Hidden"));
    await this.refresh();
  }

  private async reportJob(result: { ok: boolean; value?: unknown; error?: string }, label: string): Promise<void> {
    if (!result.ok) {
      this.statusLine.textContent = result.error ?? label;
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.statusLine.textContent = asText(payload.error) || label;
      return;
    }
    const job = asRecord(payload.job);
    const id = asText(job.id);
    if (id === "") {
      // Hide app and update installs finish inline and return no background job.
      this.jobId = "";
      this.jobOutput.textContent = "";
      this.root.querySelector<HTMLElement>(".store-job")?.classList.remove("active");
      this.options.notify?.(this.l(`Готово: ${label}`, `Done: ${label}`));
      await this.refresh();
      return;
    }
    this.jobId = id;
    this.jobOutput.textContent = asText(job.log) || this.l("Операция запущена…", "Job started…");
    this.updateJobProgress(job);
    this.root.querySelector<HTMLElement>(".store-job")?.classList.add("active");
    if (this.jobFailed(job)) {
      this.showJobFailure(job, label);
      return;
    }
    const status = asText(job.status).toLowerCase();
    if (status === "done") {
      await this.finishJob(label);
      return;
    }
    this.statusLine.textContent = `${label}: ${status || "queued"}`;
  }

  /** Live progress from the background package job. */
  private updateJobProgress(job: Record<string, unknown>): void {
    const status = asText(job.status).toLowerCase();
    const running = status === "running" || status === "queued";
    const raw = Number(job.percent);
    const percent = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
    const phase = asText(job.phase) || asText(job.name) || this.l("Операция", "Job");
    this.jobPhase.textContent = phase;
    this.jobPercent.textContent = `${Math.round(percent)}%`;
    this.jobSpeed.textContent = asText(job.speed);
    this.jobEta.textContent = asText(job.eta);
    this.jobBar.classList.toggle("indeterminate", running && percent <= 0);
    this.jobBarFill.style.width = `${percent}%`;
    this.root.querySelector<HTMLElement>(".store-job")?.classList.toggle("running", running);
    if (running) {
      this.statusLine.textContent = [
        phase,
        `${Math.round(percent)}%`,
        asText(job.speed),
        asText(job.eta) === "" ? "" : `${this.l("осталось", "remaining")} ${asText(job.eta)}`,
      ].filter((part) => part !== "").join(" · ");
    }
    if (!running && status === "done") {
      this.jobPercent.textContent = "100%";
      this.jobBarFill.style.width = "100%";
      this.jobBar.classList.remove("indeterminate");
    }
  }

  private jobFailed(job: Record<string, unknown>): boolean {
    const status = asText(job.status).toLowerCase();
    if (status === "error" || status === "failed" || status === "canceled" || status === "cancelled") {
      return true;
    }
    const code = Number(job.code);
    return Number.isFinite(code) && code !== 0;
  }

  private jobErrorText(job: Record<string, unknown>, fallback: string): string {
    const direct = asText(job.error).trim();
    if (direct !== "") return direct.slice(0, 600);
    const tail = asText(job.log)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .slice(-3)
      .join(" ");
    return (tail || fallback).slice(0, 600);
  }

  private showJobFailure(job: Record<string, unknown>, label: string): void {
    this.jobId = "";
    this.jobOutput.textContent = asText(job.log) || this.jobOutput.textContent;
    this.statusLine.textContent = `${label}: ${this.jobErrorText(job, this.l(
      "операция завершилась с ошибкой",
      "the operation failed",
    ))}`;
    this.root.querySelector<HTMLElement>(".store-job")?.classList.add("active");
  }

  private async finishJob(label: string): Promise<void> {
    this.jobId = "";
    this.root.querySelector<HTMLElement>(".store-job")?.classList.remove("active");
    this.options.notify?.(this.l(`Готово: ${label}`, `Done: ${label}`));
    await this.refresh();
  }

  private async pollJob(): Promise<void> {
    if (!this.root.isConnected) {
      this.close();
      return;
    }
    if (this.jobId === "" || this.jobPolling) return;
    this.jobPolling = true;
    try {
      const id = this.jobId;
      const result = await this.client.job(id);
      if (this.jobId !== id) return;
      if (!result.ok) {
        this.statusLine.textContent = result.error;
        return;
      }
      const job = asRecord(result.value);
      const status = asText(job.status).toLowerCase();
      this.jobOutput.textContent = asText(job.log) || this.jobOutput.textContent;
      this.updateJobProgress(job);
      if (this.jobFailed(job)) {
        this.showJobFailure(job, asText(job.name) || id);
        return;
      }
      if (status === "done") {
        await this.finishJob(asText(job.name) || id);
        return;
      }
      if (status !== "") this.statusLine.textContent = `${asText(job.name) || id}: ${status}`;
    } finally {
      this.jobPolling = false;
    }
  }

  /**
   * A store window can be closed while a package job is still running.  The
   * backend keeps the job, so reattach the job panel on open instead of
   * silently dropping progress and completion.
   */
  private async restoreJob(): Promise<void> {
    if (this.closed || this.jobId !== "") return;
    const result = await this.client.jobs();
    if (!result.ok || this.closed || this.jobId !== "") return;
    const jobs = asArray(asRecord(result.value).jobs).map(asRecord);
    const active = jobs.find((job) => {
      const status = asText(job.status).toLowerCase();
      return status === "queued" || status === "running";
    });
    if (active === undefined) return;
    const id = asText(active.id);
    if (id === "") return;
    this.jobId = id;
    this.jobOutput.textContent = asText(active.log) || this.l(
      "Операция выполняется…",
      "Job is running…",
    );
    this.updateJobProgress(active);
    this.statusLine.textContent = `${asText(active.name) || id}: ${asText(active.status)}`;
    this.root.querySelector<HTMLElement>(".store-job")?.classList.add("active");
  }

  private async runChecked(argv: string[]): Promise<{ ok: boolean; output: string }> {
    const command = `${argv.map(shq).join(" ")} 2>&1; printf '\\n__EXIT:%s\\n' $?`;
    let raw = "";
    try {
      raw = await this.options.run(["sh", "-c", command]);
    } catch (error) {
      return {
        ok: false,
        output: error instanceof Error ? error.message : String(error),
      };
    }
    const match = /__EXIT:(\d+)\s*$/.exec(raw);
    const code = match === null ? 1 : Number(match[1]);
    return {
      ok: code === 0,
      output: raw.replace(/\n?__EXIT:\d+\s*$/, "").trim(),
    };
  }

  private async refreshDatabases(): Promise<void> {
    this.statusLine.textContent = this.l("Обновляем базы…", "Refreshing databases…");
    const result = await this.runChecked(["pkexec", "pacman", "-Sy"]);
    if (!result.ok) {
      this.statusLine.textContent = result.output || this.l(
        "Не удалось обновить базы.",
        "Could not refresh databases.",
      );
      return;
    }
    await this.refresh();
    this.statusLine.textContent = this.l("Базы обновлены.", "Databases refreshed.");
  }

  private async addFlathub(): Promise<void> {
    const result = await this.runChecked([
      "flatpak", "remote-add", "--user", "--if-not-exists", "flathub",
      "https://dl.flathub.org/repo/flathub.flatpakrepo",
    ]);
    if (!result.ok) {
      this.statusLine.textContent = result.output || this.l(
        "Не удалось добавить Flathub.",
        "Could not add Flathub.",
      );
      return;
    }
    await this.refresh();
    this.statusLine.textContent = this.l("Flathub добавлен.", "Flathub added.");
  }

  private async addRepository(name: string, url: string): Promise<void> {
    const repo = name.trim();
    const server = url.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(repo) || !/^https?:\/\/\S+$/.test(server)) {
      this.statusLine.textContent = this.l("Некорректное имя или URL репозитория.", "Invalid repository name or URL.");
      return;
    }
    if (server.startsWith("http://") && !/^http:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(server)) {
      this.statusLine.textContent = this.l(
        "Пакетный репозиторий должен использовать HTTPS: по HTTP подпись можно подменить.",
        "A package repository must use HTTPS: HTTP allows the signature metadata to be replaced.",
      );
      return;
    }
    if (!(await this.confirm(this.l("Добавить репозиторий?", "Add repository?"), `[${repo}]\nServer = ${server}`))) return;
    const script = `printf '\\n[%s]\\nServer = %s\\n' ${shq(repo)} ${shq(server)} >> /etc/pacman.conf && pacman -Sy`;
    const result = await this.runChecked(["pkexec", "sh", "-c", script]);
    if (!result.ok) {
      this.statusLine.textContent = result.output || this.l(
        "Не удалось добавить репозиторий.",
        "Could not add repository.",
      );
      return;
    }
    await this.refresh();
    this.statusLine.textContent = this.l("Репозиторий добавлен.", "Repository added.");
  }

  private async confirm(title: string, message: string): Promise<boolean> {
    if (this.options.confirm === undefined) return window.confirm(`${title}\n\n${message}`);
    return this.options.confirm({
      title,
      message,
      confirmText: this.l("Продолжить", "Continue"),
      cancelText: this.l("Отмена", "Cancel"),
      danger: true,
    });
  }

  private async runAction(action: Promise<{ ok: boolean; value?: unknown; error?: string }>, label: string): Promise<void> {
    try {
      const result = await action;
      if (!result.ok) {
        this.statusLine.textContent = result.error ?? label;
        return;
      }
      const payload = asRecord(result.value);
      if (payload.ok === false) {
        this.statusLine.textContent = asText(payload.error) || label;
      }
    } catch (error) {
      this.statusLine.textContent = `${label}: ${String(error)}`;
    }
  }
}
