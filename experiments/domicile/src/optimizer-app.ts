import { h, icon, replace } from "./dom";
import { ShellApi } from "./shell-api";
import {
  PERFORMANCE_PRESETS,
  type PerformanceAdvisor,
  type PerformancePreset,
} from "./performance-advisor";
import "./optimizer-app.css";

type Options = {
  lang: "ru" | "en";
  run: (argv: string[]) => Promise<string>;
  performance?: PerformanceAdvisor;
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
};

type View = "overview" | "profiles" | "cleanup" | "disk" | "duplicates" | "performance" | "log";

type Cleaner = {
  name: string;
  label: string;
  category: string;
  system: boolean;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const asText = (value: unknown): string =>
  typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const asBool = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "true";

const bytes = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return "0 Б";
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  let index = 0;
  let amount = value;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 100 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
};

const percent = (part: number, whole: number): number =>
  whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0;

const formatDate = (value: number): string => {
  if (!value) return "—";
  const date = new Date(value < 1e12 ? value * 1000 : value);
  return date.toLocaleString(undefined, {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });
};

const cleanerLabel = (value: string): string => {
  const parts = value.split(".");
  return parts.length > 1 ? value : value;
};

const recommended = new Set([
  "system.cache", "system.tmp", "system.logs", "system.rotated_logs",
  "system.thumbnail_cache", "thumbnails.cache", "bash.tmp",
  "firefox.cache", "chromium.cache", "google_chrome.cache", "brave.cache",
  "zen.cache", "vscode.cache", "jetbrains.cache",
]);

export class OptimizerApp {
  private readonly options: Options;
  private readonly api: ShellApi;
  private readonly root: HTMLElement;
  private view: View = "overview";
  private status: Record<string, unknown> = {};
  private cleaners: Cleaner[] = [];
  private selected = new Set<string>();
  private cacheInfo: Record<string, unknown> = {};
  private previewResult: Record<string, unknown> | null = null;
  private diskResult: Record<string, unknown> | null = null;
  private duplicatesResult: Record<string, unknown> | null = null;
  private job: Record<string, unknown> = {};
  private logLines: string[] = [];
  private query = "";
  private diskPath = "/home";
  private dupPaths = "/home";
  private minSize = "10M";
  private hidden = true;
  private priority = "newest";
  private zramSize = 4096;
  private zramAlgorithm = "zstd";
  private profile = "desktop";
  private notice = "";
  private error = "";
  private loading = false;
  private jobActive = false;
  private cleanersLoaded = false;
  private cacheLoaded = false;
  private cacheKeep = 3;
  private timer: number | undefined;
  private statusTimer: number | undefined;
  private noticeTimer: number | undefined;
  private closed = false;
  private pollingPaused = false;
  private jobPolling = false;
  private jobKickTimer: number | undefined;
  private readonly onVisibility = (): void => {
    if (this.closed) return;
    if (!this.appVisible()) {
      this.pollingPaused = true;
      return;
    }
    this.pollingPaused = false;
    void this.refresh();
  };
  private performanceBusy = false;
  private performanceResult = "";
  private gameMode: Record<string, unknown> = {};
  private gameConfig: Record<string, unknown> = {};
  private gameConfigText = "";
  private gameConfigLoaded = false;
  private gameList: Record<string, unknown>[] = [];
  private gameBusy = false;
  private gameResult = "";

  constructor(options: Options) {
    this.options = options;
    this.api = new ShellApi({ run: options.run });
    this.root = h("div", { class: "optimizer-app" });
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    this.closed = false;
    this.pollingPaused = false;
    document.removeEventListener("visibilitychange", this.onVisibility);
    document.addEventListener("visibilitychange", this.onVisibility);
    if (this.timer === undefined) {
      this.timer = window.setInterval(() => void this.pollJob(), 1500);
    }
    if (this.statusTimer === undefined) {
      this.statusTimer = window.setInterval(() => {
        if (!this.pollingAllowed(false)) return;
        if (!this.loading && !this.jobActive) void this.refresh(true);
      }, 30_000);
    }
    void this.refresh();
  }

  close(): void {
    this.closed = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    if (this.timer !== undefined) window.clearInterval(this.timer);
    if (this.statusTimer !== undefined) window.clearInterval(this.statusTimer);
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    if (this.jobKickTimer !== undefined) window.clearTimeout(this.jobKickTimer);
    this.timer = undefined;
    this.statusTimer = undefined;
    this.noticeTimer = undefined;
    this.jobKickTimer = undefined;
    this.options.close?.();
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private appVisible(): boolean {
    if (this.closed || !this.root.isConnected || document.hidden) return false;
    for (let node: HTMLElement | null = this.root; node !== null; node = node.parentElement) {
      if (node.hidden || node.style.display === "none" || node.classList.contains("is-hidden")) return false;
    }
    return true;
  }

  private pollingAllowed(active: boolean): boolean {
    if (this.closed || !this.root.isConnected) return false;
    if (!this.appVisible()) {
      this.pollingPaused = true;
      return active;
    }
    if (this.pollingPaused) {
      this.pollingPaused = false;
      void this.refresh();
    }
    return true;
  }

  private async refresh(silent = false): Promise<void> {
    if (this.closed || this.loading) return;
    this.loading = true;
    if (!silent) this.statusPillText(this.l("Проверка…", "Checking…"));
    const [status, game] = await Promise.all([
      this.api.get<Record<string, unknown>>("/api/optimizer/status"),
      this.api.get<Record<string, unknown>>("/api/gamemode/status"),
    ]);
    if (this.closed || !this.root.isConnected) {
      this.loading = false;
      return;
    }
    if (!status.ok) {
      this.loading = false;
      this.error = status.error;
      this.render();
      return;
    }
    this.status = asRecord(status.value);
    if (game.ok) this.gameMode = asRecord(game.value);
    const zramStatus = asRecord(this.status.zram);
    if (asBool(zramStatus.active)) {
      const sizeMb = Math.round(asNumber(zramStatus.disksize) / (1024 * 1024));
      if (sizeMb > 0) this.zramSize = sizeMb;
      const algorithm = asText(zramStatus.algorithm);
      if (algorithm !== "") this.zramAlgorithm = algorithm;
    }
    this.error = "";
    if (this.view === "cleanup" && !this.cleanersLoaded) await this.loadCleaners();
    if (this.view === "cleanup" && !this.cacheLoaded) await this.loadCache();
    if (this.view === "log" && this.logLines.length === 0) await this.loadLog();
    this.loading = false;
    this.render();
  }

  private statusPillText(text: string): void {
    const node = this.root.querySelector<HTMLElement>("[data-opt-status] span");
    if (node !== null) node.textContent = text;
  }

  private async loadCleaners(): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>("/api/optimizer/cleaners");
    if (!result.ok) {
      this.error = result.error;
      return;
    }
    const payload = asRecord(result.value);
    this.cleaners = asArray(payload.cleaners).map((value) => {
      const item = asRecord(value);
      return {
        name: asText(item.name),
        label: asText(item.label) || cleanerLabel(asText(item.name)),
        category: asText(item.category) || "apps",
        system: asBool(item.system),
      };
    }).filter((item) => item.name !== "");
    if (this.selected.size === 0) {
      for (const cleaner of this.cleaners) {
        if (recommended.has(cleaner.name)) this.selected.add(cleaner.name);
      }
    }
    this.cleanersLoaded = true;
  }

  private async loadCache(): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>("/api/optimizer/cache");
    if (result.ok) this.cacheInfo = asRecord(result.value);
    this.cacheLoaded = true;
  }

  private async loadLog(): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>("/api/optimizer/log?limit=300");
    if (result.ok) {
      this.logLines = asArray(asRecord(result.value).lines).map((line) => asText(line));
    } else {
      this.logLines = [`[error] ${result.error}`];
    }
  }

  private async loadGameMode(force = false): Promise<void> {
    const [config, games] = await Promise.all([
      this.api.get<Record<string, unknown>>("/api/gamemode/config"),
      this.api.get<Record<string, unknown>>("/api/gamemode/games"),
    ]);
    if (config.ok) {
      this.gameConfig = asRecord(config.value);
      if (force || !this.gameConfigLoaded) {
        this.gameConfigText = asText(this.gameConfig.content) || asText(this.gameConfig.default);
        this.gameConfigLoaded = true;
      }
    }
    if (games.ok) this.gameList = asArray(asRecord(games.value).games).map(asRecord);
  }

  private async gameAction(action: string): Promise<void> {
    if (this.gameBusy) return;
    this.gameBusy = true;
    this.gameResult = this.l("Выполняем…", "Running…");
    this.render();
    const result = await this.api.post<Record<string, unknown>>("/api/gamemode/action", { action });
    this.gameBusy = false;
    if (!result.ok) {
      this.gameResult = result.error;
      this.showNotice(result.error, "bad");
    } else {
      const payload = asRecord(result.value);
      this.gameResult = asText(payload.output) || asText(payload.error) || `${action}: ok`;
      if (payload.status !== undefined) this.gameMode = asRecord(payload.status);
      if (action === "reload") this.gameConfigLoaded = false;
      this.showNotice(`${action}: ${payload.ok === false ? this.l("ошибка", "error") : this.l("готово", "done")}`, payload.ok === false ? "bad" : "good");
      if (action === "test") this.gameResult = asText(payload.output) || this.gameResult;
    }
    await this.refresh(true);
  }

  private async saveGameConfig(reset = false): Promise<void> {
    if (this.gameBusy) return;
    this.gameBusy = true;
    this.gameResult = reset ? this.l("Сбрасываем конфигурацию…", "Resetting configuration…") : this.l("Сохраняем конфигурацию…", "Saving configuration…");
    this.render();
    const result = reset
      ? await this.api.post<Record<string, unknown>>("/api/gamemode/config", { action: "reset" })
      : await this.api.post<Record<string, unknown>>("/api/gamemode/config", { content: this.gameConfigText });
    this.gameBusy = false;
    if (!result.ok) {
      this.gameResult = result.error;
      this.showNotice(result.error, "bad");
    } else {
      this.gameResult = this.l("Сохранено. Демон перечитает конфигурацию.", "Saved. The daemon will reload the configuration.");
      this.showNotice(this.gameResult, "good");
      this.gameConfigLoaded = false;
      await this.loadGameMode(true);
    }
    this.render();
  }

  private async toggleGame(id: string, enabled: boolean): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/gamemode/game", { id, enabled });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    await this.loadGameMode();
    this.render();
  }

  private setView(view: View): void {
    this.view = view;
    if (view === "cleanup") {
      void this.loadCleaners().then(() => { if (!this.cacheLoaded) return this.loadCache(); }).then(() => this.render());
    }
    if (view === "log" && this.logLines.length === 0) {
      void this.loadLog().then(() => this.render());
    }
    if (view === "performance" && !this.gameConfigLoaded) {
      void this.loadGameMode().then(() => this.render());
    }
    this.render();
  }

  private showNotice(message: string, kind: "info" | "good" | "warn" | "bad" = "info"): void {
    this.notice = message;
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.notice = "";
      const node = this.root.querySelector<HTMLElement>(".opt-notice");
      if (node !== null) node.textContent = "";
      this.noticeTimer = undefined;
    }, 9000);
    const node = this.root.querySelector<HTMLElement>(".opt-notice");
    if (node !== null) {
      node.textContent = message;
      node.className = `opt-notice ${kind}`;
    }
  }

  private render(): void {
    if (this.error !== "" && Object.keys(this.status).length === 0) {
      this.renderError();
      return;
    }
    const views: { id: View; ru: string; en: string; icon: string }[] = [
      { id: "overview", ru: "Обзор", en: "Overview", icon: "home" },
      { id: "profiles", ru: "Профили", en: "Profiles", icon: "gauge" },
      { id: "cleanup", ru: "Очистка", en: "Cleanup", icon: "trash" },
      { id: "disk", ru: "Диск", en: "Disk", icon: "layers" },
      { id: "duplicates", ru: "Дубликаты", en: "Duplicates", icon: "clipboard" },
      { id: "performance", ru: "Производительность", en: "Performance", icon: "settings" },
      { id: "log", ru: "Журнал", en: "Log", icon: "file" },
    ];
    const recommendations = asArray(this.status.recommendations).map(asRecord);
    const nav = h("nav", { class: "opt-nav" });
    for (const item of views) {
      nav.append(
        h(
          "button",
          {
            class: `opt-nav-item ${this.view === item.id ? "active" : ""}`,
            attrs: { type: "button" },
            on: { click: () => this.setView(item.id) },
          },
          icon(item.icon, 16),
          h("span", { class: "opt-nav-label", text: this.l(item.ru, item.en) }),
          item.id === "overview" && recommendations.length > 0
            ? h("span", { class: "opt-nav-count", text: String(recommendations.length) })
            : null,
        ),
      );
    }
    const score = asNumber(this.status.score);
    const rail = h(
      "aside",
      { class: "opt-rail" },
      h(
        "div",
        { class: "opt-brand" },
        h("span", { class: "opt-brand-mark", text: "∞" }),
        h("div", {}, h("b", { text: "InfinityOS" }), h("span", { text: "optimization" })),
      ),
      h("div", { class: "opt-nav-label", text: this.l("Центр", "Center") }),
      nav,
      h(
        "div",
        { class: "opt-rail-foot" },
        h("span", { class: "opt-rail-label", text: this.l("Состояние", "Health") }),
        h("div", { class: "opt-mini-score" },
          h("span", { class: `opt-mini-ring ${score >= 80 ? "good" : score >= 50 ? "warn" : "bad"}`, attrs: { style: `--score:${score}` } }),
          h("div", {}, h("b", { text: `${score}/100` }), h("span", { text: recommendations.length > 0 ? this.l(`${recommendations.length} рекомендаций`, `${recommendations.length} recommendations`) : this.l("всё в порядке", "all good") }))),
        h("span", { class: "opt-rail-backend", text: asText(asRecord(this.status.versions).gdu) ? `gdu ${asText(asRecord(this.status.versions).gdu)}` : this.l("инструменты готовы", "tools ready") }),
      ),
    );
    const topbar = h(
      "header",
      { class: "opt-topbar" },
      h("div", { class: "opt-breadcrumb" }, h("span", { text: "InfinityOS" }), icon("chevronRight", 12), h("b", { text: this.l("Оптимизация", "Optimization") })),
      h("div", { class: "opt-topbar-actions" },
        h("span", { class: `opt-status-pill ${score >= 80 ? "good" : score >= 50 ? "warn" : "bad"}`, attrs: { "data-opt-status": "true" } }, icon("shield", 12), h("span", { text: this.statusText() })),
        h("button", { class: "opt-icon-button", attrs: { type: "button", title: this.l("Обновить", "Refresh") }, on: { click: () => void this.refresh() } }, icon("refresh", 15)),
      ),
    );
    const head = h("header", { class: "opt-view-head" }, h("div", {}, this.viewTitle(), this.viewSub()), this.viewActions());
    const content = h("div", { class: "opt-content" });
    const jobPanel = h("section", { class: "opt-job" },
      h("div", { class: "opt-job-head" }, h("b", { text: this.l("Операция", "Operation") }), h("span", { text: asText(this.job.phase) || this.l("Выполняется…", "Running…") })),
      h("div", { class: "opt-job-track" }, h("span", { attrs: { style: `width:${Math.max(3, asNumber(this.job.percent))}%` } })),
    );
    jobPanel.classList.toggle("active", this.jobActive);
    replace(
      this.root,
      h("div", { class: "opt-dashboard" }, rail, h("main", { class: "opt-main" }, topbar, head, h("p", { class: `opt-notice ${this.notice === "" ? "" : "good"}`, text: this.notice }), jobPanel, content)),
    );
    switch (this.view) {
      case "overview": this.renderOverview(content); break;
      case "profiles": this.renderProfiles(content); break;
      case "cleanup": this.renderCleanup(content); break;
      case "disk": this.renderDisk(content); break;
      case "duplicates": this.renderDuplicates(content); break;
      case "performance": this.renderPerformance(content); break;
      case "log": this.renderLog(content); break;
    }
  }

  private renderError(): void {
    replace(this.root,
      h("div", { class: "opt-auth" },
        h("section", { class: "opt-auth-hero" },
          h("div", { class: "opt-brand" }, h("span", { class: "opt-brand-mark", text: "∞" }), h("div", {}, h("b", { text: "InfinityOS" }), h("span", { text: "optimization" }))),
          h("span", { class: "opt-auth-mark" }, icon("warning", 34)),
          h("h1", { text: this.l("Нет связи с сервисом", "Service unreachable") }),
          h("p", { text: this.error })),
        h("section", { class: "opt-auth-card" },
          h("h2", { text: this.l("Повторить попытку", "Try again") }),
          h("button", { class: "opt-primary wide", attrs: { type: "button" }, on: { click: () => void this.refresh() } }, icon("refresh", 15), h("span", { text: this.l("Обновить", "Refresh") })))));
  }

  private statusText(): string {
    const score = asNumber(this.status.score);
    if (score >= 85) return this.l("Оптимизировано", "Optimized");
    if (score >= 60) return this.l("Есть что улучшить", "Can improve");
    if (Object.keys(this.status).length === 0) return this.l("Проверка", "Checking");
    return this.l("Нужна оптимизация", "Needs attention");
  }

  private viewTitle(): HTMLElement {
    const titles: Record<View, [string, string]> = {
      overview: ["Центр оптимизации", "Optimization Center"],
      profiles: ["Профили системы", "System profiles"],
      cleanup: ["Комплексная уборка", "Cleanup"],
      disk: ["Анализ диска", "Disk analysis"],
      duplicates: ["Дубликаты и мусор", "Duplicates and junk"],
      performance: ["Производительность", "Performance"],
      log: ["Журнал оптимизации", "Optimization log"],
    };
    return h("h1", { text: this.l(...titles[this.view]) });
  }

  private viewSub(): HTMLElement {
    const texts: Record<View, [string, string]> = {
      overview: ["Память, приоритеты, накопитель и защита от фризов — в одном месте.", "Memory, priorities, disk and freeze protection in one place."],
      profiles: ["Слабый, средний и мощный ПК: память, питание и эффекты. Game Mode остаётся отдельным режимом.", "Low-end, balanced and high-end: memory, power and effects. Game Mode stays a separate mode."],
      cleanup: ["BleachBit, paccache и безопасные системные очистители.", "BleachBit, paccache and safe system cleaners."],
      disk: ["Быстрое параллельное сканирование gdu с топом каталогов и файлов.", "Fast parallel gdu scan with top directories and files."],
      duplicates: ["fclones находит одинаковые файлы и показывает, сколько места можно вернуть.", "fclones finds identical files and shows how much space can be reclaimed."],
      performance: ["zram, ananicy-cpp, systemd-oomd, scx_lavd, kernel profiles and power profiles.", "zram, ananicy-cpp, systemd-oomd, scx_lavd, kernel profiles and power profiles."],
      log: ["История очисток, сканирований и изменений системы.", "History of cleanups, scans and system changes."],
    };
    return h("p", { text: this.l(...texts[this.view]) });
  }

  private viewActions(): HTMLElement {
    const actions = h("div", { class: "opt-view-actions" });
    if (this.view === "overview") {
      const recommendations = asArray(this.status.recommendations);
      if (recommendations.length > 0) {
        actions.append(this.primary(this.l("Применить рекомендации", "Apply recommendations"), () => void this.applyRecommendations(), "check"));
      }
      actions.append(this.ghost(this.l("Очистка", "Cleanup"), () => this.setView("cleanup"), "trash"));
      actions.append(this.ghost(this.l("Анализ диска", "Disk scan"), () => this.setView("disk"), "layers"));
    } else if (this.view === "cleanup") {
      actions.append(this.ghost(this.l("Предпросмотр", "Preview"), () => void this.previewClean(), "eye"));
      actions.append(this.primary(this.l("Очистить", "Clean"), () => void this.clean(), "trash"));
    } else if (this.view === "disk") {
      actions.append(this.primary(this.l("Сканировать", "Scan"), () => void this.scanDisk(), "layers"));
    } else if (this.view === "duplicates") {
      actions.append(this.primary(this.l("Найти дубликаты", "Find duplicates"), () => void this.scanDuplicates(), "search"));
    } else if (this.view === "log") {
      actions.append(this.ghost(this.l("Обновить", "Refresh"), () => { this.logLines = []; void this.loadLog().then(() => this.render()); }, "refresh"));
    }
    return actions;
  }

  private primary(label: string, run: () => void, iconName: string): HTMLButtonElement {
    return h("button", { class: "opt-primary", attrs: { type: "button" }, on: { click: run } }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
  }

  private ghost(label: string, run: () => void, iconName: string): HTMLButtonElement {
    return h("button", { class: "opt-ghost", attrs: { type: "button" }, on: { click: run } }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
  }

  private stat(label: string, value: string, hint: string, tone: string): HTMLElement {
    return h("article", { class: `opt-stat ${tone}` }, h("small", { text: label }), h("b", { text: value }), h("span", { text: hint }));
  }

  private card(title: string, subtitle: string, children: (HTMLElement | null)[]): HTMLElement {
    return h("section", { class: "opt-card" },
      h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: title }), h("p", { text: subtitle }))),
      ...children,
    );
  }

  private toggle(checked: boolean, run: (value: boolean) => void): HTMLElement {
    const input = h("input", { attrs: { type: "checkbox", ...(checked ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    input.addEventListener("change", () => run(input.checked));
    return h("label", { class: "opt-switch" }, input, h("span", { class: "opt-switch-track" }));
  }

  private serviceState(unit: string): { active: boolean; enabled: boolean } {
    const item = asRecord(asRecord(this.status.services)[unit]);
    return { active: asBool(item.active), enabled: asBool(item.enabled) };
  }

  private renderOverview(content: HTMLElement): void {
    const memory = asRecord(this.status.memory);
    const zram = asRecord(this.status.zram);
    const disk = asRecord(this.status.disk);
    const cache = asRecord(this.status.cache);
    const score = asNumber(this.status.score);
    const recommendations = asArray(this.status.recommendations).map(asRecord);
    const memUsed = asNumber(memory.used);
    const memTotal = asNumber(memory.total);
    const diskFree = asNumber(disk.free);
    const diskTotal = asNumber(disk.total);
    const zramActive = asBool(zram.active);
    const ananicy = this.serviceState("ananicy-cpp.service");
    const oomd = this.serviceState("systemd-oomd.service");
    const scx = this.serviceState("scx_lavd.service");
    const gamemode = asBool(this.status.gamemode_running);
    const activeServices = [zramActive, ananicy.active, oomd.active, scx.active, gamemode].filter(Boolean).length;
    const preset = this.options.performance?.preset() ?? null;
    const presetInfo = PERFORMANCE_PRESETS.find((item) => item.id === preset);
    const gameBlocked = preset === "weak";
    const scoreTone = score >= 80 ? "good" : score >= 50 ? "warn" : "bad";

    const hero = h("section", { class: `opt-hero ${scoreTone}` },
      h("div", { class: "opt-hero-row" },
        h("div", { class: `opt-ring ${scoreTone}`, attrs: { style: `--score:${score}` } },
          h("div", { class: "opt-ring-inner" }, h("b", { text: String(score) }), h("span", { text: "/100" }))),
        h("div", { class: "opt-hero-copy" },
          h("span", { class: `opt-hero-badge ${recommendations.length === 0 ? "good" : "warn"}` }, icon(recommendations.length === 0 ? "check" : "warning", 13), h("span", { text: recommendations.length === 0 ? this.l("Система оптимизирована", "System optimized") : this.l("Есть рекомендации", "Recommendations available") })),
          h("h2", { text: score >= 85 ? this.l("Всё работает на максимум", "Everything is running at its best") : this.l("Сделаем систему быстрее", "Let's make the system faster") }),
          h("p", { text: recommendations.length === 0 ? this.l("zram, приоритеты, защита от фризов и питание настроены. Можно заняться очисткой диска.", "zram, priorities, freeze protection and power are configured. You can focus on disk cleanup.") : this.l(`${recommendations.length} рекомендаций: ${recommendations.map((item) => asText(item.title)).join(" · ")}.`, `${recommendations.length} recommendations: ${recommendations.map((item) => asText(item.title)).join(" · ")}.`) }),
          h("div", { class: "opt-hero-metrics" },
            h("span", { class: "opt-hero-metric" }, icon("activity", 12), h("span", { text: `${this.l("Память", "Memory")} ${Math.round(percent(memUsed, memTotal))}%` })),
            h("span", { class: "opt-hero-metric" }, icon("layers", 12), h("span", { text: `zram ${zramActive ? bytes(asNumber(zram.disksize)) : this.l("выкл", "off")}` })),
            h("span", { class: "opt-hero-metric" }, icon("shield", 12), h("span", { text: `${this.l("Сервисы", "Services")} ${activeServices}/5` })),
          ),
          h("div", { class: "opt-hero-actions" },
            recommendations.length > 0 ? this.primary(this.l("Применить рекомендации", "Apply recommendations"), () => void this.applyRecommendations(), "check") : null,
            this.ghost(this.l("Очистить кэш", "Clean cache"), () => this.setView("cleanup"), "trash"),
            this.ghost(this.l("Профили", "Profiles"), () => this.setView("profiles"), "gauge"),
          ),
        ),
        h("div", { class: "opt-hero-icon" }, icon("shield", 30)),
      ),
    );

    const health = h("div", { class: "opt-health-grid" },
      this.healthCard(
        this.l("Память", "Memory"),
        `${Math.round(percent(memUsed, memTotal))}%`,
        `${bytes(memUsed)} / ${bytes(memTotal)}`,
        percent(memUsed, memTotal),
        percent(memUsed, memTotal) > 85 ? "bad" : percent(memUsed, memTotal) > 70 ? "warn" : "good",
        "activity",
      ),
      this.healthCard(
        "zram",
        zramActive ? bytes(asNumber(zram.disksize)) : this.l("выкл.", "off"),
        zramActive ? `${bytes(asNumber(zram.used))} ${this.l("сжато", "compressed")}` : this.l("swap в RAM не активен", "swap in RAM is off"),
        zramActive ? Math.max(4, percent(asNumber(zram.used), asNumber(zram.disksize))) : 4,
        zramActive ? "good" : "warn",
        "layers",
      ),
      this.healthCard(
        this.l("Диск", "Disk"),
        `${Math.round(percent(diskFree, diskTotal))}%`,
        `${bytes(diskFree)} ${this.l("свободно", "free")}`,
        percent(diskFree, diskTotal),
        percent(diskFree, diskTotal) < 15 ? "bad" : percent(diskFree, diskTotal) < 30 ? "warn" : "good",
        "database",
      ),
      this.healthCard(
        this.l("Кэш пакетов", "Package cache"),
        bytes(asNumber(cache.bytes)),
        `${asNumber(cache.files)} ${this.l("файлов", "files")}`,
        0,
        asNumber(cache.bytes) > 2 * 1024 ** 3 ? "warn" : "violet",
        "folder",
        false,
      ),
    );

    const services = h("section", { class: "opt-card opt-services-card" },
      h("div", { class: "opt-card-head" },
        h("div", {}, h("h3", { text: this.l("Сервисы", "Services") }), h("p", { text: this.l("Фоновая оптимизация и защита", "Background optimization and protection") })),
        h("span", { class: `opt-badge ${activeServices >= 3 ? "opt-badge-good" : ""}`.trim(), text: `${activeServices}/5` }),
      ),
      h("div", { class: "opt-service-grid" },
        this.serviceCard("zram", this.l("zram", "zram"), this.l("Сжатый swap", "Compressed swap"), zramActive, zramActive, () => this.setView("performance"), "layers"),
        this.serviceCard("ananicy", this.l("Приоритеты", "Priorities"), this.l("ananicy-cpp", "ananicy-cpp"), ananicy.active, ananicy.enabled, () => void this.toggleService("ananicy-cpp.service"), "settings"),
        this.serviceCard("oomd", this.l("Защита от фризов", "Freeze protection"), "systemd-oomd", oomd.active, oomd.enabled, () => void this.toggleService("systemd-oomd.service"), "shield"),
        this.serviceCard("scx", this.l("Планировщик", "Scheduler"), "scx_lavd (sched-ext)", scx.active, scx.enabled, () => void this.toggleScx(), "settings"),
        this.serviceCard("gamemode", this.l("Игры", "Games"), "GameMode", gamemode, asBool(this.status.gamemode), () => { this.setView("performance"); }, "play"),
      ),
    );

    const quick = h("section", { class: "opt-card opt-quick-card" },
      h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: this.l("Быстрые действия", "Quick actions") }), h("p", { text: this.l("Частые задачи — в один клик", "Common tasks in one click") }))),
      h("div", { class: "opt-quick-grid" },
        this.quickAction(this.l("Очистка", "Cleanup"), this.l("BleachBit и paccache", "BleachBit and paccache"), () => this.setView("cleanup"), "trash"),
        this.quickAction(this.l("Диск", "Disk"), this.l("gdu: где занято место", "gdu: where space went"), () => this.setView("disk"), "database"),
        this.quickAction(this.l("Дубликаты", "Duplicates"), this.l("fclones: лишние копии", "fclones: extra copies"), () => this.setView("duplicates"), "clipboard"),
        this.quickAction(this.l("Профили", "Profiles"), this.l("RAM, питание и эффекты", "RAM, power and effects"), () => this.setView("profiles"), "gauge"),
      ),
    );

    const profileCard = this.card(
      this.l("Текущий профиль", "Current profile"),
      this.l("Пресет задаёт память, питание и эффекты", "The preset sets memory, power and effects"),
      [
        h("div", { class: "opt-profile-mini" },
          h("span", { class: `opt-profile-mini-icon ${preset ?? "balanced"}` }, icon(preset === "weak" ? "battery" : preset === "powerful" ? "play" : "gauge", 17)),
          h("div", { class: "opt-profile-mini-copy" },
            h("b", { text: presetInfo === undefined ? this.l("Пользовательский", "Custom") : this.l(presetInfo.ru, presetInfo.en) }),
            h("span", { text: presetInfo === undefined ? this.l("Настройки не выбраны", "No preset selected") : this.l(presetInfo.ruHint, presetInfo.enHint) }),
          ),
          h("span", { class: `opt-badge ${gameBlocked ? "opt-badge-warn" : "opt-badge-good"}`.trim(), text: gameBlocked ? this.l("Game Mode off", "Game Mode off") : this.l("Game Mode ok", "Game Mode ok") }),
        ),
        h("div", { class: "opt-quick-foot" },
          h("button", { class: "opt-ghost", attrs: { type: "button" }, on: { click: () => this.setView("profiles") } }, icon("gauge", 13), h("span", { text: this.l("Настроить профиль", "Tune profile") })),
          h("span", { class: "opt-hint", text: this.l("Применяется после перезапуска сеанса", "Applies after session restart") }),
        ),
      ],
    );

    const recs = recommendations.length === 0
      ? h("section", { class: "opt-card opt-all-good" }, h("span", { class: "opt-all-good-icon" }, icon("check", 24)), h("div", {}, h("h3", { text: this.l("Рекомендаций нет", "No recommendations") }), h("p", { text: this.l("Все ключевые оптимизации включены. Периодически запускайте очистку и анализ диска.", "All key optimizations are enabled. Run cleanup and disk analysis regularly.") })))
      : h("section", { class: "opt-card opt-recs" },
          h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: this.l("Рекомендации", "Recommendations") }), h("p", { text: this.l("Что можно улучшить прямо сейчас", "What can be improved right now") })), h("span", { class: "opt-badge opt-badge-warn", text: String(recommendations.length) })),
          ...recommendations.map((item) => this.recommendationCard(item)),
        );

    const recent = h("section", { class: "opt-card" },
      h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: this.l("Инструменты", "Tools") }), h("p", { text: this.l("Проверенные CLI-движки", "Proven CLI engines") }))),
      h("div", { class: "opt-tool-grid" },
        this.tool("BleachBit", this.l("Комплексная уборка", "Comprehensive cleaning"), "bleachbit"),
        this.tool("gdu", this.l("Анализ диска", "Disk analysis"), "gdu"),
        this.tool("fclones", this.l("Дубликаты файлов", "Duplicate files"), "fclones"),
        this.tool("paccache", this.l("Кэш пакетов", "Package cache"), "pacman-contrib"),
      ),
    );

    replace(content, hero, health, h("div", { class: "opt-overview-grid" },
      h("div", { class: "opt-overview-main" }, services, recs, recent),
      h("div", { class: "opt-overview-side" }, quick, profileCard),
    ));
  }

  private healthCard(
    label: string,
    value: string,
    hint: string,
    ratio: number,
    tone: string,
    iconName: string,
    showBar = true,
  ): HTMLElement {
    const width = Math.max(2, Math.min(100, ratio));
    return h("article", { class: `opt-health ${tone}` },
      h("div", { class: "opt-health-head" },
        h("span", { class: "opt-health-icon" }, icon(iconName, 15)),
        h("div", {}, h("small", { text: label }), h("b", { text: value })),
        h("span", { class: "opt-health-dot" }),
      ),
      showBar ? h("div", { class: "opt-health-track" }, h("span", { attrs: { style: `width:${width}%` } })) : null,
      h("span", { class: "opt-health-hint", text: hint }),
    );
  }

  private quickAction(label: string, detail: string, run: () => void, iconName: string): HTMLElement {
    return h("button", { class: "opt-quick", attrs: { type: "button" }, on: { click: run } },
      h("span", { class: "opt-quick-icon" }, icon(iconName, 15)),
      h("span", { class: "opt-quick-copy" }, h("b", { text: label }), h("small", { text: detail })),
      icon("chevronRight", 12),
    );
  }

  private recommendationCard(item: Record<string, unknown>): HTMLElement {
    const action = asText(item.action);
    return h("div", { class: `opt-rec ${asText(item.tone) || "info"}` },
      h("span", { class: "opt-rec-icon" }, icon(asText(item.tone) === "bad" ? "warning" : "info", 15)),
      h("div", { class: "opt-rec-copy" }, h("b", { text: asText(item.title) }), h("span", { text: asText(item.detail) })),
      h("button", { class: "opt-text-button", attrs: { type: "button" }, on: { click: () => this.runRecommendation(action) } }, h("span", { text: this.l("Исправить", "Fix") }), icon("chevronRight", 12)),
    );
  }

  private tool(name: string, detail: string, available: string): HTMLElement {
    const version = asText(asRecord(this.status.versions)[available]);
    return h("div", { class: "opt-tool" }, h("span", { class: "opt-tool-icon" }, icon("terminal", 15)), h("div", {}, h("b", { text: name }), h("span", { text: detail })), version !== "" ? h("code", { text: version.slice(0, 22) }) : null);
  }

  private serviceCard(id: string, title: string, subtitle: string, active: boolean, enabled: boolean, run: () => void, iconName: string): HTMLElement {
    return h("article", { class: `opt-service ${active ? "on" : ""}`.trim() },
      h("div", { class: "opt-service-head" },
        h("span", { class: "opt-service-icon" }, icon(iconName, 16)),
        h("span", { class: `opt-service-dot ${active ? "on" : ""}`.trim() }),
        h("b", { text: title }),
      ),
      h("span", { class: "opt-service-sub", text: subtitle }),
      h("div", { class: "opt-service-foot" },
        h("span", { class: `opt-service-state ${active ? "on" : ""}`.trim(), text: active ? this.l("активно", "active") : this.l("выключено", "off") }),
        h("button", { class: "opt-text-button", attrs: { type: "button" }, on: { click: run } }, h("span", { text: active ? this.l("Настроить", "Configure") : this.l("Включить", "Enable") }), icon("chevronRight", 12)),
      ),
      enabled ? null : h("span", { class: "opt-service-hint", text: this.l("не включено при загрузке", "not enabled at boot") }),
    );
  }

  private renderProfiles(content: HTMLElement): void {
    const performance = this.options.performance;
    if (performance === undefined) {
      replace(content, this.card(
        this.l("Профили недоступны", "Profiles unavailable"),
        this.l("PerformanceAdvisor не подключён к Центру оптимизации.", "PerformanceAdvisor is not connected to the Optimization Center."),
        [],
      ));
      return;
    }
    const preset = performance.preset();
    const last = performance.lastCheck();
    const current = PERFORMANCE_PRESETS.find((item) => item.id === preset);
    const recommended = last === null ? null : last.advice.level === "lite" ? "weak" : "balanced";
    const recommendedInfo = PERFORMANCE_PRESETS.find((item) => item.id === recommended);
    const details = last === null
      ? this.l("Проверка оборудования ещё не выполнялась.", "The hardware check has not run yet.")
      : [
          `${this.l("Последняя проверка", "Last checked")}: ${new Date(last.checkedAt).toLocaleString()}`,
          ...performance.describe(last.profile, last.advice),
        ].join("\n");

    const hero = h("section", { class: "opt-hero good" },
      h("div", { class: "opt-hero-row" },
        h("div", { class: "opt-hero-copy" },
          h("span", { class: "opt-hero-badge" }, icon("gauge", 13), h("span", {
            text: this.l("Профили системы", "System profiles"),
          })),
          h("h2", { text: this.l("Один профиль — понятные компромиссы", "One profile, clear trade-offs") }),
          h("p", {
            text: this.l(
              "Профиль задаёт память, питание и эффекты. Game Mode остаётся отдельным режимом и переопределяет их на время игры.",
              "A profile sets memory, power and effects. Game Mode stays separate and overrides them while gaming.",
            ),
          }),
          h("div", { class: "opt-hero-actions" },
            current === undefined ? null : h("span", { class: "opt-badge" }, h("span", {
              text: this.l("текущий: ", "current: ") + this.l(current.ru, current.en),
            })),
            recommendedInfo === undefined ? null : h("span", { class: "opt-badge" }, h("span", {
              text: this.l("рекомендация: ", "recommended: ") + this.l(recommendedInfo.ru, recommendedInfo.en),
            })),
          ),
        ),
        h("div", { class: "opt-hero-icon" }, icon("gauge", 30)),
      ),
    );

    const profiles = h("div", { class: "opt-profile-grid" },
      ...PERFORMANCE_PRESETS.map((item) => {
        const active = item.id === preset;
        return h("button", {
          class: `opt-profile ${active ? "active" : ""}`.trim(),
          attrs: {
            type: "button",
            "aria-pressed": String(active),
            ...(this.performanceBusy ? { disabled: "disabled" } : {}),
          },
          on: { click: () => void this.applyPerformancePreset(item.id) },
        },
          h("span", { class: "opt-profile-head" },
            h("span", { class: `opt-profile-icon ${item.id}` }, icon(item.id === "weak" ? "battery" : item.id === "balanced" ? "gauge" : "play", 17)),
            h("span", { class: "opt-profile-copy" },
              h("b", { text: this.l(item.ru, item.en) }),
              h("small", { text: this.l(item.ruHint, item.enHint) }),
            ),
            active ? h("span", { class: "opt-badge" }, h("span", { text: this.l("выбран", "selected") })) : null,
          ),
          h("span", { class: "opt-profile-meta" },
            h("span", { class: "opt-badge" }, h("span", { text: item.id === "weak" ? "memory: low" : item.id === "balanced" ? "memory: balanced" : "memory: balanced" })),
            h("span", { class: "opt-badge" }, h("span", { text: item.id === "weak" ? "power-saver" : item.id === "balanced" ? "balanced" : "performance" })),
          ),
          h("span", { class: "opt-profile-action", text: active ? this.l("Текущий профиль", "Current profile") : this.l("Применить профиль", "Apply profile") }),
        );
      }),
    );

    const detailsCard = this.card(
      this.l("Проверка оборудования", "Hardware check"),
      this.l("Рекомендация не применяется автоматически.", "The recommendation is never applied automatically."),
      [
        h("pre", { class: "opt-profile-details", text: details }),
        h("div", { class: "opt-hero-actions" },
          this.primary(
            this.l("Проверить оборудование", "Check hardware"),
            () => { void performance.checkNow().then(() => this.render()); },
            "activity",
          ),
        ),
        this.performanceResult === "" ? null : h("pre", { class: "opt-profile-details", text: this.performanceResult }),
      ],
    );

    replace(content, hero, profiles, detailsCard);
  }

  private async applyPerformancePreset(preset: PerformancePreset): Promise<void> {
    const performance = this.options.performance;
    if (performance === undefined || this.performanceBusy) return;
    this.performanceBusy = true;
    this.performanceResult = this.l("Применяем профиль:", "Applying the preset:");
    this.render();
    try {
      const result = await performance.setPreset(preset);
      const info = PERFORMANCE_PRESETS.find((item) => item.id === preset);
      const lines = [
        `${this.l("Применено", "Applied")}: ${info === undefined ? preset : this.l(info.ru, info.en)}`,
      ];
      if (result.system.length > 0) {
        lines.push(`${this.l("Системные настройки", "System settings")}: ${result.system.join(", ")}`);
      }
      if (result.errors.length > 0) {
        lines.push(`${this.l("Не удалось", "Skipped")}:`);
        lines.push(...result.errors.map((error) => `- ${error}`));
      }
      this.performanceResult = lines.join("\n");
    } catch (error) {
      this.performanceResult = `${this.l("Ошибка", "Error")}: ${
        error instanceof Error ? error.message : String(error)
      }`;
    } finally {
      this.performanceBusy = false;
      await this.refresh(true);
    }
  }

  private renderCleanup(content: HTMLElement): void {
    const selected = [...this.selected];
    const categories: Record<string, Cleaner[]> = {};
    for (const cleaner of this.cleaners) {
      if (this.query !== "" && !`${cleaner.label} ${cleaner.name}`.toLowerCase().includes(this.query.toLowerCase())) continue;
      (categories[cleaner.category] ||= []).push(cleaner);
    }
    const categoryNames: Record<string, [string, string]> = {
      system: ["Система", "System"],
      packages: ["Пакеты", "Packages"],
      browsers: ["Браузеры", "Browsers"],
      apps: ["Приложения", "Applications"],
    };
    const preview = this.previewResult === null ? null : h("div", { class: "opt-preview" },
      h("div", { class: "opt-preview-head" }, icon("eye", 14), h("b", { text: this.l("Предпросмотр", "Preview") }), h("span", { text: this.l(`${bytes(asNumber(this.previewResult.reclaimed))} можно освободить`, `${bytes(asNumber(this.previewResult.reclaimed))} can be freed`) })),
      h("pre", { text: asText(this.previewResult.output) || this.l("Очистители не нашли файлов.", "No files found.") }),
    );
    const toolbar = h("div", { class: "opt-clean-toolbar" },
      h("label", { class: "opt-search" }, icon("search", 14), h("input", { attrs: { type: "search", placeholder: this.l("Найти очиститель…", "Find a cleaner…"), value: this.query }, on: { input: (event) => { this.query = (event.target as HTMLInputElement).value; this.renderCleanup(content); const next = this.root.querySelector<HTMLInputElement>(".opt-search input"); if (next !== null) { next.focus(); next.setSelectionRange(this.query.length, this.query.length); } } } })),
      h("span", { class: "opt-selected-count", text: this.l(`${selected.length} выбрано`, `${selected.length} selected`) }),
      h("button", { class: "opt-text-button", attrs: { type: "button" }, on: { click: () => { for (const cleaner of this.cleaners) if (recommended.has(cleaner.name)) this.selected.add(cleaner.name); this.render(); } } }, h("span", { text: this.l("Рекомендуемые", "Recommended") })),
      h("button", { class: "opt-text-button", attrs: { type: "button" }, on: { click: () => { this.selected.clear(); this.render(); } } }, h("span", { text: this.l("Снять всё", "Clear") })),
    );
    const groups = Object.entries(categories).map(([category, items]) =>
      h("section", { class: "opt-cleaner-group" },
        h("div", { class: "opt-cleaner-group-head" }, h("b", { text: this.l(...(categoryNames[category] ?? [category, category])) }), h("span", { text: `${items.length}` })),
        h("div", { class: "opt-cleaner-list" },
          ...items.map((cleaner) => {
            const input = h("input", { attrs: { type: "checkbox", ...(this.selected.has(cleaner.name) ? { checked: "checked" } : {}) } }) as HTMLInputElement;
            input.addEventListener("change", () => {
              if (input.checked) this.selected.add(cleaner.name);
              else this.selected.delete(cleaner.name);
              this.renderCleanup(content);
            });
            return h("label", { class: `opt-cleaner ${this.selected.has(cleaner.name) ? "selected" : ""}`.trim() },
              input,
              h("span", { class: "opt-check" }, this.selected.has(cleaner.name) ? icon("check", 11) : null),
              h("div", { class: "opt-cleaner-copy" }, h("b", { text: cleaner.label }), h("span", { text: cleaner.name })),
              cleaner.system ? h("span", { class: "opt-badge", text: this.l("система", "system") }) : null,
            );
          }),
        ),
      ),
    );
    const cache = asRecord(this.cacheInfo);
    const cacheOutput = asText(cache.output);
    const cacheCard = this.card(this.l("Кэш пакетов", "Package cache"), this.l("paccache удаляет старые версии пакетов pacman", "paccache removes old pacman packages"), [
      h("div", { class: "opt-cache-row" },
        h("div", { class: "opt-cache-size" }, h("b", { text: bytes(asNumber(asRecord(this.status.cache).bytes)) }), h("span", { text: this.l("в /var/cache/pacman/pkg", "in /var/cache/pacman/pkg") })),
        h("div", { class: "opt-cache-actions" },
          h("button", { class: "opt-ghost", attrs: { type: "button" }, on: { click: () => void this.dryCache() } }, icon("eye", 13), h("span", { text: this.l("Проверить", "Check") })),
          h("button", { class: "opt-primary", attrs: { type: "button" }, on: { click: () => void this.cleanCache() } }, icon("trash", 13), h("span", { text: this.l("Очистить старые", "Clean old") })),
        ),
      ),
      h("label", { class: "opt-cache-keep", attrs: { style: "display:flex;align-items:center;gap:8px;margin-top:8px;font-size:11px" } },
        h("span", { text: this.l("Хранить версий:", "Keep versions:") }),
        (() => {
          const select = h("select", { class: "opt-ghost", attrs: { style: "padding:4px 8px" } }) as HTMLSelectElement;
          for (let value = 0; value <= 9; value += 1) {
            select.append(h("option", { attrs: { value: String(value), ...(value === this.cacheKeep ? { selected: "selected" } : {}) }, text: String(value) }));
          }
          select.addEventListener("change", () => { this.cacheKeep = Number(select.value); });
          return select;
        })(),
      ),
      cacheOutput !== "" ? h("pre", { class: "opt-cache-output", text: cacheOutput }) : null,
    ]);
    const main = h("div", { class: "opt-cleanup-grid" },
      h("section", { class: "opt-card opt-cleaners-card" },
        h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: "BleachBit" }), h("p", { text: this.l("Сотни готовых очистителей: система, кэши приложений, браузеры", "Hundreds of ready cleaners: system, app caches, browsers") }))),
        toolbar,
        ...(this.cleaners.length === 0
          ? [h("div", { class: "opt-empty" }, icon("trash", 24), h("b", { text: this.l("BleachBit не установлен", "BleachBit is not installed") }), h("span", { text: this.l("Проверьте пакет bleachbit.", "Check the bleachbit package.") }))]
          : groups),
      ),
      h("div", { class: "opt-cleanup-side" }, preview, cacheCard),
    );
    replace(content, main);
  }

  private renderDisk(content: HTMLElement): void {
    const input = h("input", { class: "opt-input", attrs: { type: "text", value: this.diskPath, spellcheck: "false" } }) as HTMLInputElement;
    const result = this.diskResult;
    const scanCard = h("section", { class: "opt-card" },
      h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: "gdu" }), h("p", { text: this.l("Параллельное сканирование, JSON-экспорт и топ файлов", "Parallel scanning, JSON export and top files") }))),
      h("div", { class: "opt-scan-row" },
        h("label", { class: "opt-field grow" }, h("span", { text: this.l("Путь", "Path") }), input),
        h("button", { class: "opt-primary", attrs: { type: "button" }, on: { click: () => { this.diskPath = input.value.trim() || "/home"; void this.scanDisk(); } } }, icon("search", 14), h("span", { text: this.l("Сканировать", "Scan") })),
      ),
      h("div", { class: "opt-chips" },
        ...["/home", "/", "/var", "/tmp"].map((path) => h("button", { class: `opt-chip ${this.diskPath === path ? "active" : ""}`.trim(), attrs: { type: "button" }, on: { click: () => { this.diskPath = path; this.render(); } } }, h("span", { text: path }))),
      ),
    );
    let resultView: HTMLElement | null = null;
    if (result !== null) {
      const total = asNumber(result.total);
      const children = asArray(result.children).map(asRecord);
      const files = asArray(result.top_files).map(asRecord);
      resultView = h("div", { class: "opt-disk-result" },
        h("section", { class: "opt-card opt-disk-summary" },
          h("div", { class: "opt-disk-total" }, h("small", { text: this.l("Всего", "Total") }), h("b", { text: bytes(total) }), h("span", { text: `${asNumber(result.items)} ${this.l("элементов", "items")} · ${asNumber(result.read_errors)} ${this.l("ошибок чтения", "read errors")}` })),
          h("div", { class: "opt-disk-bars" }, ...children.slice(0, 10).map((child) => h("div", { class: "opt-bar-row" },
            h("span", { class: "opt-bar-label", text: asText(child.name) || "/" }),
            h("div", { class: "opt-bar" }, h("span", { attrs: { style: `width:${Math.max(2, percent(asNumber(child.size), total))}%` } })),
            h("b", { text: bytes(asNumber(child.size)) }),
          ))),
        ),
        h("section", { class: "opt-card" },
          h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: this.l("Крупнейшие файлы", "Largest files") }), h("p", { text: this.l("Крупнейшие файлы в выбранном пути", "Largest files in the selected path") }))),
          h("div", { class: "opt-file-list" }, ...files.slice(0, 16).map((file) => h("div", { class: "opt-file-row" }, h("span", { text: asText(file.path) }), h("b", { text: bytes(asNumber(file.size)) })))),
        ),
      );
    }
    replace(content, scanCard, resultView);
  }

  private renderDuplicates(content: HTMLElement): void {
    const paths = h("input", { class: "opt-input", attrs: { type: "text", value: this.dupPaths, spellcheck: "false" } }) as HTMLInputElement;
    const min = h("select", { class: "opt-input" }, ...["1M", "10M", "100M", "1G"].map((value) => h("option", { attrs: { value, ...(this.minSize === value ? { selected: "selected" } : {}) }, text: value }))) as HTMLSelectElement;
    const hidden = h("input", { attrs: { type: "checkbox", ...(this.hidden ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    hidden.addEventListener("change", () => { this.hidden = hidden.checked; });
    const result = this.duplicatesResult;
    const form = h("section", { class: "opt-card" },
      h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: "fclones" }), h("p", { text: this.l("Самый быстрый поиск одинаковых файлов (Rust, JSON-отчёт)", "The fastest identical-file finder (Rust, JSON report)") }))),
      h("div", { class: "opt-scan-row" },
        h("label", { class: "opt-field grow" }, h("span", { text: this.l("Пути через запятую", "Paths separated by commas") }), paths),
        h("label", { class: "opt-field" }, h("span", { text: this.l("Минимум", "Minimum") }), min),
        h("label", { class: "opt-check-row" }, hidden, h("span", { text: this.l("Скрытые файлы", "Hidden files") })),
        h("button", { class: "opt-primary", attrs: { type: "button" }, on: { click: () => { this.dupPaths = paths.value.trim() || "/home"; this.minSize = min.value; void this.scanDuplicates(); } } }, icon("search", 14), h("span", { text: this.l("Найти", "Find") })),
      ),
      h("p", { class: "opt-hint", text: this.l("Скрытые файлы включаются отдельным флагом. Для системных путей helper уже настроен и повышает права сам.", "Hidden files are opt-in. System paths are handled by the privileged helper automatically.") }),
    );
    let resultView: HTMLElement | null = null;
    if (result !== null) {
      const groups = asArray(result.groups).map(asRecord);
      resultView = h("section", { class: "opt-card opt-dupes" },
        h("div", { class: "opt-card-head" },
          h("div", {}, h("h3", { text: this.l(`${groups.length} групп дубликатов`, `${groups.length} duplicate groups`) }), h("p", { text: this.l(`${bytes(asNumber(result.wasted))} можно освободить`, `${bytes(asNumber(result.wasted))} can be freed`) })),
          h("div", { class: "opt-dupe-actions" },
            h("select", { class: "opt-input", attrs: { "data-priority": "true" }, on: { change: (event) => { this.priority = (event.target as HTMLSelectElement).value; } } },
              h("option", { attrs: { value: "newest" }, text: this.l("Оставить старые", "Keep oldest") }),
              h("option", { attrs: { value: "oldest" }, text: this.l("Оставить новые", "Keep newest") }),
            ),
            h("button", { class: "opt-danger", attrs: { type: "button" }, on: { click: () => void this.removeDuplicates(asText(result.id)) } }, icon("trash", 13), h("span", { text: this.l("Удалить дубликаты", "Remove duplicates") })),
          ),
        ),
        ...groups.slice(0, 30).map((group) => h("div", { class: "opt-dupe-group" },
          h("div", { class: "opt-dupe-head" }, h("b", { text: `${bytes(asNumber(group.size))} × ${asNumber(group.count)}` }), h("span", { text: this.l(`лишних ${bytes(asNumber(group.wasted))}`, `wasted ${bytes(asNumber(group.wasted))}`) })),
          h("div", { class: "opt-dupe-paths" }, ...asArray(group.paths).slice(0, 6).map((path) => h("code", { text: asText(path) }))),
        )),
      );
    }
    replace(content, form, resultView);
  }

  private renderPerformance(content: HTMLElement): void {
    const zram = asRecord(this.status.zram);
    const zramActive = asBool(zram.active);
    const zswapActive = asBool(zram.zswap);
    const size = h("select", { class: "opt-input" }, ...[0, 1024, 2048, 4096, 8192, 16384].map((value) => h("option", { attrs: { value: String(value), ...(this.zramSize === value ? { selected: "selected" } : {}) }, text: value === 0 ? this.l("Выключить", "Off") : `${value / 1024} ГБ` }))) as HTMLSelectElement;
    const algo = h("select", { class: "opt-input" }, ...["zstd", "lz4", "lzo-rle"].map((value) => h("option", { attrs: { value, ...(this.zramAlgorithm === value ? { selected: "selected" } : {}) }, text: value }))) as HTMLSelectElement;
    const zramCard = this.card("zram", this.l("Сжатый swap в RAM — самый заметный эффект при нехватке памяти", "Compressed swap in RAM — the biggest effect when memory is tight"), [
      h("div", { class: "opt-zram-row" },
        h("div", { class: `opt-zram-state ${zramActive ? "on" : ""}`.trim() }, h("span", { class: "opt-service-dot" }), h("b", { text: zramActive ? this.l("Активен", "Active") : this.l("Выключен", "Off") }), zramActive ? h("span", { text: `${bytes(asNumber(zram.disksize))} · ${bytes(asNumber(zram.used))} ${this.l("сжато", "compressed")}` }) : null),
        h("label", { class: "opt-field" }, h("span", { text: this.l("Размер", "Size") }), size),
        h("label", { class: "opt-field" }, h("span", { text: this.l("Алгоритм", "Algorithm") }), algo),
        h("button", { class: "opt-primary", attrs: { type: "button" }, on: { click: () => { this.zramSize = Number(size.value); this.zramAlgorithm = algo.value; void this.applyZram(); } } }, icon("check", 14), h("span", { text: this.l("Применить", "Apply") })),
      ),
      h("p", {
        class: "opt-hint",
        text: zswapActive
          ? this.l(
              "zswap включён и дублирует zram. Выключите его параметром ядра zswap.enabled=0.",
              "zswap is on and duplicates zram. Disable it with the kernel parameter zswap.enabled=0.",
            )
          : this.l(
              "zswap выключен: zram — единственный слой сжатия памяти.",
              "zswap is off: zram is the only compressed-memory layer.",
            ),
      }),
    ]);
    const serviceCards = h("div", { class: "opt-card" },
      h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: this.l("Службы", "Services") }), h("p", { text: this.l("Управление фоновыми оптимизаторами", "Manage background optimizers") }))),
      h("div", { class: "opt-service-list" },
        this.serviceRow("ananicy-cpp.service", "ananicy-cpp", this.l("Автоматические nice/ionice-приоритеты", "Automatic nice/ionice priorities")),
        this.serviceRow("systemd-oomd.service", "systemd-oomd", this.l("PSI-защита от зависаний из-за памяти", "PSI-based memory freeze protection")),
        this.serviceRow("scx_lavd.service", "scx_lavd", this.l("Экспериментальный sched-ext планировщик; может дать фризы", "Experimental sched-ext scheduler; may cause stalls")),
        this.serviceRow("fstrim.timer", "fstrim.timer", this.l("Периодический TRIM для SSD", "Periodic SSD TRIM")),
        h("div", { class: "opt-service-row" },
          h("span", { class: "opt-service-dot on" }),
          h("div", { class: "opt-service-copy" }, h("b", { text: "fstrim" }), h("span", { text: this.l("Разовый TRIM всех SSD сейчас", "Run TRIM on all SSDs now") })),
          h("span", { class: "opt-service-state", text: this.l("вручную", "manual") }),
          this.ghost(this.l("TRIM", "TRIM"), () => void this.fstrimNow(), "refresh")),
      ),
    );
    const power = asRecord(this.status.power);
    const profiles = asArray(power.profiles).map(asText);
    const current = asText(power.profile);
    const powerCard = this.card(this.l("Питание и CPU", "Power and CPU"), this.l("power-profiles-daemon: профиль применяется к частотам и лимитам", "power-profiles-daemon: profile controls frequencies and limits"), [
      h("div", { class: "opt-power-row" },
        ...(profiles.length === 0 ? [h("span", { class: "opt-hint", text: this.l("power-profiles-daemon недоступен", "power-profiles-daemon is unavailable") })] : profiles.map((item) => h("button", { class: `opt-power ${item === current ? "active" : ""}`.trim(), attrs: { type: "button" }, on: { click: () => void this.setPower(item) } }, icon("power", 14), h("span", { text: item }), item === current ? h("span", { class: "opt-badge", text: this.l("сейчас", "now") }) : null))),
        h("div", { class: "opt-cpu-facts" }, h("span", { text: `${this.l("Губернатор", "Governor")}: ${asText(this.status.governor) || "—"}` }), h("span", { text: `EPP: ${asText(this.status.energy_preference) || "—"}` })),
      ),
    ]);
    const profilesList = asArray(this.status.profiles).map(asText);
    const profileSelect = h("select", { class: "opt-input" }, ...profilesList.map((item) => h("option", { attrs: { value: item, ...(asText(this.status.profile) === item ? { selected: "selected" } : {}) }, text: item }))) as HTMLSelectElement;
    const kernelCard = this.card(this.l("Профиль ядра", "Kernel profile"), this.l("Согласованные sysctl для рабочего стола, игр, пропускной способности и батареи", "Consistent sysctls for desktop, gaming, throughput and battery"), [
      h("div", { class: "opt-scan-row" },
        h("label", { class: "opt-field grow" }, h("span", { text: this.l("Профиль", "Profile") }), profileSelect),
        h("button", { class: "opt-primary", attrs: { type: "button" }, on: { click: () => void this.applyProfile(profileSelect.value) } }, icon("check", 14), h("span", { text: this.l("Применить", "Apply") })),
      ),
      h("div", { class: "opt-sysctl-grid" }, ...Object.entries(asRecord(this.status.sysctls)).map(([key, value]) => h("div", { class: "opt-sysctl" }, h("code", { text: key }), h("b", { text: asText(value) || "—" })))),
    ]);
    const gamemodePreset = this.options.performance?.preset() ?? null;
    const gm = this.gameMode;
    const service = asRecord(gm.service);
    const gamemodeBlocked = asBool(gm.blocked) || gamemodePreset === "weak";
    const gamemodeInstalled = asBool(gm.available);
    const gamemodeRunning = asBool(gm.active) || asBool(gm.daemon_running);
    const gamemodeEnabled = asBool(service.service_enabled);
    const gmPreset = asText(gm.preset) || gamemodePreset || "balanced";
    const configText = h("textarea", {
      class: "opt-input opt-gm-config",
      attrs: { rows: "11", spellcheck: "false", "aria-label": this.l("Конфигурация GameMode", "GameMode configuration") },
    }) as HTMLTextAreaElement;
    configText.value = this.gameConfigText;
    configText.addEventListener("input", () => { this.gameConfigText = configText.value; });
    const configPath = asText(gm.config_path) || "~/.config/gamemode.ini";
    const steamOptions = asText(gm.steam_launch_options) || "gamemoderun %command%";
    const gameRows = this.gameList.map((game) => {
      const id = asText(game.id);
      const wrapped = asBool(game.wrapped);
      return h("div", { class: "opt-gm-game" },
        h("span", { class: `opt-gm-dot ${wrapped ? "on" : ""}`.trim() }),
        h("div", { class: "opt-gm-game-copy" },
          h("b", { text: asText(game.name) || id }),
          h("span", { text: wrapped ? this.l("запускается через gamemoderun", "launches through gamemoderun") : this.l("обычный запуск", "normal launch") })),
        this.toggle(wrapped, (value) => void this.toggleGame(id, value)));
    });
    const gamemode = this.card(this.l("Игровой режим", "Game mode"), "Feral GameMode · отдельный режим, не профиль", [
      h("div", { class: `opt-gamemode ${gamemodeBlocked ? "blocked" : ""}`.trim() },
        h("span", { class: "opt-service-icon" }, icon("play", 17)),
        h("div", {},
          h("b", { text: gamemodeBlocked
            ? this.l("Заблокирован на слабом ПК", "Blocked on a low-end PC")
            : gamemodeRunning
              ? this.l("GameMode активен", "GameMode is active")
              : gamemodeInstalled
                ? this.l("GameMode готов", "GameMode is ready")
                : this.l("GameMode не установлен", "GameMode is not installed") }),
          h("span", { text: gamemodeBlocked
            ? this.l("Сначала переключите профиль на Balanced. Game Mode может выключить экономию памяти и эффекты — на слабом ПК это снова сделает систему неотзывчивой.", "Switch the profile to Balanced first. Game Mode can disable memory savings and effects, which would make a low-end PC unresponsive again.")
            : this.l("gamemoderun повышает приоритет игры, переключает governor и I/O. Включайте его только на время игры.", "gamemoderun raises the game's priority and switches the governor and I/O. Enable it for the duration of a game.") })),
        h("span", { class: `opt-badge ${gamemodeBlocked ? "bad" : gamemodeRunning ? "good" : ""}`.trim(), text: gamemodeBlocked ? this.l("заблокировано", "blocked") : gamemodeRunning ? this.l("активен", "active") : gamemodeInstalled ? this.l("готов", "ready") : this.l("нет", "missing") })),
      h("div", { class: "opt-gm-facts" },
        this.gmFact(this.l("Демон", "Daemon"), gamemodeRunning ? this.l("запущен", "running") : this.l("остановлен", "stopped")),
        this.gmFact(this.l("Автозапуск", "At boot"), gamemodeEnabled ? this.l("включён", "enabled") : this.l("выключен", "disabled")),
        this.gmFact(this.l("Профиль", "Preset"), gmPreset),
        this.gmFact(this.l("Игр с обёрткой", "Wrapped games"), String(asNumber(gm.games_enabled)))),
      gamemodeBlocked
        ? h("div", { class: "opt-gm-blocked" },
            icon("warning", 16),
            h("div", {},
              h("b", { text: this.l("Сначала Balanced или Low", "Switch to Balanced or Low first") }),
              h("span", { text: this.l("На слабом профиле Game Mode отключён на уровне бэкенда, а не только в интерфейсе.", "On the low-end preset Game Mode is blocked by the backend, not only by the UI.") })),
            this.primary(this.l("Открыть профили", "Open profiles"), () => this.setView("profiles"), "gauge"))
        : null,
      h("div", { class: "opt-gm-actions" },
        this.gmButton(gamemodeRunning ? this.l("Остановить", "Stop") : this.l("Запустить", "Start"), gamemodeRunning ? "stop" : "start", "power", gamemodeBlocked || !gamemodeInstalled),
        this.gmButton(gamemodeEnabled ? this.l("Выключить автозапуск", "Disable at boot") : this.l("Включить автозапуск", "Enable at boot"), gamemodeEnabled ? "disable" : "enable", "restart", gamemodeBlocked || !gamemodeInstalled),
        this.gmButton(this.l("Перечитать", "Reload"), "reload", "refresh", gamemodeBlocked || !gamemodeInstalled),
        this.gmButton(this.l("Проверить", "Test"), "test", "check", gamemodeBlocked || !gamemodeInstalled)),
      h("div", { class: "opt-gm-steam" },
        h("div", {}, h("b", { text: "Steam" }), h("span", { text: this.l("Параметры запуска для конкретной игры", "Launch options for a specific game") })),
        h("code", { text: steamOptions }),
        this.ghost(this.l("Копировать", "Copy"), () => {
          const clipboard = navigator.clipboard;
          if (clipboard === undefined) {
            this.showNotice(steamOptions, "info");
            return;
          }
          void clipboard.writeText(steamOptions)
            .then(() => this.showNotice(this.l("Скопировано", "Copied"), "good"))
            .catch(() => this.showNotice(steamOptions, "info"));
        }, "clipboard")),
      h("details", { class: "opt-gm-config-box" },
        h("summary", {}, icon("settings", 14), h("span", { text: this.l("Конфигурация gamemode.ini", "gamemode.ini configuration") }), h("small", { text: configPath })),
        configText,
        h("div", { class: "opt-gm-config-actions" },
          this.primary(this.l("Сохранить", "Save"), () => void this.saveGameConfig(false), "check"),
          this.ghost(this.l("Сбросить", "Reset"), () => void this.saveGameConfig(true), "refresh"),
          h("span", { class: "opt-hint", text: this.l("Пользовательский файл переопределяет /etc/gamemode.ini.", "The user file overrides /etc/gamemode.ini.") }))),
      h("div", { class: "opt-gm-games-head" },
        h("b", { text: this.l("Игры в меню", "Games in the menu") }),
        h("span", { text: this.l("Обёртка создаёт пользовательский .desktop-файл", "The wrapper creates a user .desktop entry") })),
      gameRows.length === 0
        ? h("p", { class: "opt-hint", text: this.l("Игры с категорией Game не найдены. Установите игру или добавьте .desktop-файл.", "No entries with the Game category were found. Install a game or add a .desktop file.") })
        : h("div", { class: "opt-gm-games" }, ...gameRows),
      this.gameResult === "" ? null : h("pre", { class: "opt-profile-details", text: this.gameResult }),
    ]);
    replace(content, zramCard, h("div", { class: "opt-perf-grid" }, serviceCards, powerCard), h("div", { class: "opt-perf-grid" }, kernelCard, gamemode));
  }

  private gmFact(label: string, value: string): HTMLElement {
    return h("div", { class: "opt-gm-fact" }, h("span", { text: label }), h("b", { text: value }));
  }

  private gmButton(label: string, action: string, iconName: string, disabled: boolean): HTMLButtonElement {
    const button = h("button", { class: "opt-ghost", attrs: { type: "button" }, on: { click: () => void this.gameAction(action) } },
      icon(iconName, 13), h("span", { text: label })) as HTMLButtonElement;
    button.disabled = disabled || this.gameBusy;
    return button;
  }

  private serviceRow(unit: string, name: string, detail: string): HTMLElement {
    const state = this.serviceState(unit);
    return h("div", { class: "opt-service-row" },
      h("span", { class: `opt-service-dot ${state.active ? "on" : ""}`.trim() }),
      h("div", { class: "opt-service-copy" }, h("b", { text: name }), h("span", { text: detail })),
      h("span", { class: "opt-service-state", text: state.active ? this.l("активно", "active") : this.l("выключено", "off") }),
      h("button", { class: `opt-mini-toggle ${state.active ? "on" : ""}`.trim(), attrs: { type: "button", title: state.active ? this.l("Выключить", "Disable") : this.l("Включить", "Enable") }, on: { click: () => void this.toggleService(unit) } }, icon(state.active ? "pause" : "play", 13)),
    );
  }

  private renderLog(content: HTMLElement): void {
    const body = h("section", { class: "opt-card opt-log-card" },
      h("div", { class: "opt-card-head" }, h("div", {}, h("h3", { text: this.l("Журнал", "Log") }), h("p", { text: this.l("Действия Optimization Center", "Optimization Center actions") }))),
      h("pre", { class: "opt-log", text: this.logLines.length === 0 ? this.l("Журнал пуст.", "The log is empty.") : this.logLines.join("\n") }),
    );
    replace(content, body);
  }

  private async previewClean(): Promise<void> {
    const cleaners = [...this.selected];
    if (cleaners.length === 0) {
      this.showNotice(this.l("Выберите очистители.", "Select cleaners."), "warn");
      return;
    }
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/clean/preview", { cleaners });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.previewResult = asRecord(result.value);
    this.showNotice(this.l("Предпросмотр готов", "Preview ready"), "info");
    this.render();
  }

  private async clean(): Promise<void> {
    const cleaners = [...this.selected];
    if (cleaners.length === 0) {
      this.showNotice(this.l("Выберите очистители.", "Select cleaners."), "warn");
      return;
    }
    const confirmed = await this.confirm(
      this.l("Очистить выбранное?", "Clean the selected items?"),
      this.l(`${cleaners.length} очистителей`, `${cleaners.length} cleaners`),
      this.l("BleachBit удалит кэши, журналы и временные файлы. Cookies и пароли не входят в рекомендуемый набор.", "BleachBit will delete caches, logs and temporary files. Cookies and passwords are not in the recommended set."),
    );
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/clean", { cleaners });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.beginJob(result, this.l("Очистка BleachBit", "BleachBit cleanup"));
  }

  private async dryCache(): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>("/api/optimizer/cache");
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.cacheInfo = asRecord(result.value);
    this.showNotice(this.l("Проверка кэша завершена", "Cache check completed"), "info");
    this.render();
  }

  private async cleanCache(): Promise<void> {
    const keep = Math.max(0, Math.min(9, Number(this.cacheKeep) || 0));
    const confirmed = await this.confirm(
      this.l("Очистить кэш пакетов?", "Clean the package cache?"),
      this.l(`paccache -r -k${keep}`, `paccache -r -k${keep}`),
      this.l(`Будут удалены старые версии пакетов, последние ${keep} версий останутся.`, `Old package versions will be removed; the last ${keep} versions remain.`),
    );
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/cache/clean", { keep });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.beginJob(result, this.l("Очистка кэша пакетов", "Package cache cleanup"));
  }

  private async scanDisk(): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/disk/scan", { path: this.diskPath });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.beginJob(result, this.l("Анализ диска", "Disk analysis"));
  }

  private async scanDuplicates(): Promise<void> {
    const paths = this.dupPaths.split(/[;,\n]+/).map((path) => path.trim()).filter((path) => path !== "");
    if (paths.length === 0) {
      this.showNotice(this.l("Укажите путь для поиска.", "Enter a search path."), "warn");
      return;
    }
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/duplicates/scan", {
      paths,
      min_size: this.minSize,
      hidden: this.hidden,
      no_ignore: true,
    });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.beginJob(result, this.l("Поиск дубликатов", "Duplicate scan"));
  }

  private async removeDuplicates(reportId: string): Promise<void> {
    if (reportId === "") {
      this.showNotice(this.l("Сначала найдите дубликаты.", "Find duplicates first."), "warn");
      return;
    }
    const confirmed = await this.confirm(
      this.l("Удалить дубликаты?", "Remove duplicates?"),
      this.l("fclones оставит по одной копии в каждой группе", "fclones will keep one copy in each group"),
      this.l("Действие необратимо. Для системных путей потребуется helper. По умолчанию сохраняются самые старые копии.", "This cannot be undone. System paths use the helper. The oldest copies are kept by default."),
    );
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/duplicates/remove", { id: reportId, priority: this.priority });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.beginJob(result, this.l("Удаление дубликатов", "Removing duplicates"));
  }

  private async toggleService(unit: string): Promise<void> {
    const state = this.serviceState(unit);
    const action = state.active ? "stop" : "start";
    const enable = state.active ? "disable" : "enable";
    const first = await this.api.post<Record<string, unknown>>("/api/optimizer/service", { unit, action });
    if (!first.ok) {
      this.showNotice(first.error, "bad");
      return;
    }
    const second = await this.api.post<Record<string, unknown>>("/api/optimizer/service", { unit, action: enable });
    if (!second.ok) {
      this.showNotice(second.error, "bad");
      return;
    }
    this.showNotice(this.l(`${unit} ${state.active ? "выключен" : "включён"}`, `${unit} ${state.active ? "disabled" : "enabled"}`), "good");
    await this.refresh();
  }

  private async toggleScx(): Promise<void> {
    const state = this.serviceState("scx_lavd.service");
    if (!state.active) {
      const yes = await this.confirm(
        this.l("Включить планировщик scx_lavd?", "Enable the scx_lavd scheduler?"),
        this.l(
          "Это экспериментальный sched-ext планировщик. Он может улучшить отзывчивость игр, но способен вызвать фризы. Включай только для проверки.",
          "This is an experimental sched-ext scheduler. It may improve game responsiveness, but can cause stalls. Enable it only for testing.",
        ),
      );
      if (!yes) return;
    }
    await this.toggleService("scx_lavd.service");
  }

  private async fstrimNow(): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/fstrim", {});
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    const payload = asRecord(result.value);
    this.showNotice(
      payload.ok === false
        ? asText(payload.error) || this.l("TRIM не выполнен", "TRIM failed")
        : asText(payload.output) || this.l("TRIM выполнен", "TRIM completed"),
      payload.ok === false ? "bad" : "good",
    );
    await this.refresh(true);
  }

  private async applyZram(): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/zram", { size_mb: this.zramSize, algorithm: this.zramAlgorithm });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.showNotice(this.l("zram обновлён", "zram updated"), "good");
    await this.refresh();
  }

  private async setPower(profile: string): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/power", { profile });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.showNotice(this.l(`Профиль питания: ${profile}`, `Power profile: ${profile}`), "good");
    await this.refresh();
  }

  private async applyProfile(profile: string): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/optimizer/profile", { profile });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.showNotice(this.l(`Профиль ядра: ${profile}`, `Kernel profile: ${profile}`), "good");
    await this.refresh();
  }

  private async applyRecommendations(): Promise<void> {
    const recommendations = asArray(this.status.recommendations).map(asRecord);
    const zram = asRecord(this.status.zram);
    const memory = asRecord(this.status.memory);
    let applied = 0;
    if (!asBool(zram.active)) {
      const size = Math.max(1024, Math.min(8192, Math.round(asNumber(memory.total) / 1024 / 1024 / 2)));
      const result = await this.api.post<Record<string, unknown>>("/api/optimizer/zram", { size_mb: size, algorithm: "zstd" });
      if (result.ok) applied += 1;
    }
    for (const unit of ["ananicy-cpp.service", "systemd-oomd.service"]) {
      const state = this.serviceState(unit);
      if (!state.active) {
        const result = await this.api.post<Record<string, unknown>>("/api/optimizer/service", { unit, action: "start" });
        if (result.ok) {
          await this.api.post<Record<string, unknown>>("/api/optimizer/service", { unit, action: "enable" });
          applied += 1;
        }
      }
    }
    if (asText(this.status.profile) === "") {
      const result = await this.api.post<Record<string, unknown>>("/api/optimizer/profile", { profile: "desktop" });
      if (result.ok) applied += 1;
    }
    if (applied === 0) {
      this.showNotice(this.l("Все рекомендации уже применены.", "All recommendations are already applied."), "info");
    } else {
      this.showNotice(this.l(`Применено: ${applied}`, `Applied: ${applied}`), "good");
    }
    await this.refresh();
  }

  private runRecommendation(action: string): void {
    if (action === "zram" || action === "profile") {
      this.setView("performance");
      return;
    }
    if (action === "cache") {
      this.setView("cleanup");
      return;
    }
    if (action === "disk") {
      this.setView("disk");
      return;
    }
    if (action === "ananicy") {
      void this.toggleService("ananicy-cpp.service");
      return;
    }
    if (action === "oomd") {
      void this.toggleService("systemd-oomd.service");
      return;
    }
    this.setView("overview");
  }

  private kickJobPoll(delay: number): void {
    if (this.closed) return;
    if (this.jobKickTimer !== undefined) window.clearTimeout(this.jobKickTimer);
    this.jobKickTimer = window.setTimeout(() => {
      this.jobKickTimer = undefined;
      void this.pollJob();
    }, delay);
  }

  private beginJob(result: Record<string, unknown>, label: string): void {
    const payload = asRecord(result);
    const job = asRecord(payload.job);
    this.job = job;
    this.jobActive = true;
    this.showNotice(label, "info");
    this.render();
    this.kickJobPoll(400);
  }

  private async pollJob(): Promise<void> {
    if (this.closed) return;
    if (!this.root.isConnected) {
      this.close();
      return;
    }
    if (this.jobPolling || !this.pollingAllowed(this.jobActive)) return;
    this.jobPolling = true;
    const result = await this.api.get<Record<string, unknown>>("/api/optimizer/job");
    this.jobPolling = false;
    if (this.closed) return;
    if (!this.root.isConnected) {
      this.close();
      return;
    }
    if (!result.ok) return;
    const job = asRecord(result.value);
    this.job = job;
    const active = asBool(job.active);
    this.jobActive = active || this.jobActive;
    if (active) {
      this.renderJobOnly();
      return;
    }
    if (this.jobActive) {
      this.jobActive = false;
      const error = asText(job.error);
      const payload = asRecord(job.result);
      const action = asText(job.action);
      if (error !== "") {
        this.showNotice(error, "bad");
      } else if (action === "disk" && payload.ok !== false) {
        this.diskResult = payload;
        this.showNotice(this.l("Анализ диска готов", "Disk analysis ready"), "good");
      } else if (action === "duplicates" && payload.ok !== false) {
        this.duplicatesResult = payload;
        this.showNotice(this.l("Поиск дубликатов готов", "Duplicate scan ready"), "good");
      } else if (action === "clean") {
        this.previewResult = payload;
        this.showNotice(this.l(`Очистка завершена: ${bytes(asNumber(payload.reclaimed))}`, `Cleanup completed: ${bytes(asNumber(payload.reclaimed))}`), "good");
      } else if (action === "cache") {
        this.cacheLoaded = false;
        this.cacheInfo = payload;
        this.showNotice(this.l("Кэш пакетов очищен", "Package cache cleaned"), "good");
      } else if (action === "duplicates-remove") {
        this.duplicatesResult = null;
        this.showNotice(this.l("Дубликаты удалены", "Duplicates removed"), "good");
      } else {
        this.showNotice(this.l("Операция завершена", "Operation finished"), "good");
      }
      await this.refresh();
      this.render();
    }
  }

  private renderJobOnly(): void {
    const phase = this.root.querySelector<HTMLElement>(".opt-job-head span");
    if (phase !== null) phase.textContent = asText(this.job.phase) || this.l("Выполняется…", "Running…");
    const bar = this.root.querySelector<HTMLElement>(".opt-job-track span");
    if (bar !== null) bar.style.width = `${Math.max(3, asNumber(this.job.percent))}%`;
  }

  private async confirm(title: string, message: string, detail?: string): Promise<boolean> {
    if (this.options.confirm === undefined) return window.confirm(`${title}\n\n${message}`);
    return this.options.confirm({
      title,
      message,
      detail,
      confirmText: this.l("Продолжить", "Continue"),
      cancelText: this.l("Отмена", "Cancel"),
      danger: true,
    });
  }
}
