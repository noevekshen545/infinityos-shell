import { copyText } from "./clipboard";
import { h, icon, replace } from "./dom";
import { SnapshotsClient } from "./snapshots-client";
import "./snapshots-app.css";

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
};

type View = "overview" | "snapshots" | "create" | "settings" | "log";
type Filter = "all" | "manual" | "scheduled" | "boot" | "local";
type SnapshotTag = "O" | "B" | "H" | "D" | "W" | "M";

type Snapshot = {
  id: string;
  name: string;
  comment: string;
  tags: string;
  created: number;
  backend: string;
  size: number;
  file: string;
};

type Device = {
  path: string;
  uuid: string;
  label: string;
  fstype: string;
  size: number;
  free: number | null;
  mountpoint: string;
  model: string;
  tran: string;
  rota: boolean;
  pkname: string;
  isRoot: boolean;
  sameDisk: boolean;
  eligible: boolean;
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

const asBoolean = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "true";

const bytes = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return "—";
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  let index = 0;
  let amount = value;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 100 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
};

const formatDate = (value: number): string => {
  if (!value) return "—";
  const date = new Date(value < 1e12 ? value * 1000 : value);
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const relative = (value: number): string => {
  if (!value) return "—";
  const stamp = value < 1e12 ? value * 1000 : value;
  const diff = Math.max(0, Date.now() - stamp) / 1000;
  if (diff < 60) return "только что";
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} дн назад`;
  return formatDate(value);
};

const tagLabels: Record<string, string> = {
  O: "Вручную",
  B: "Загрузка",
  H: "Час",
  D: "День",
  W: "Неделя",
  M: "Месяц",
};

const tagLabel = (tag: string): string => tagLabels[tag] ?? tag;

const scheduleText = (config: Record<string, unknown>): string => {
  const labels: string[] = [];
  if (asBoolean(config.schedule_boot)) labels.push("При загрузке");
  if (asBoolean(config.schedule_hourly)) labels.push("Каждый час");
  if (asBoolean(config.schedule_daily)) labels.push("Ежедневно");
  if (asBoolean(config.schedule_weekly)) labels.push("Еженедельно");
  if (asBoolean(config.schedule_monthly)) labels.push("Ежемесячно");
  return labels.length === 0 ? "Выключено" : labels.join(" · ");
};

const snapshotOf = (value: unknown): Snapshot => {
  const item = asRecord(value);
  const id = asText(item.id) || asText(item.name);
  return {
    id,
    name: asText(item.name) || id,
    comment: asText(item.comment),
    tags: asText(item.tags),
    created: asNumber(item.created),
    backend: asText(item.backend) || "timeshift",
    size: asNumber(item.size),
    file: asText(item.file),
  };
};

const deviceOf = (value: unknown): Device => {
  const item = asRecord(value);
  const freeValue = item.free;
  return {
    path: asText(item.path),
    uuid: asText(item.uuid),
    label: asText(item.label),
    fstype: asText(item.fstype).toLowerCase(),
    size: asNumber(item.size),
    free: freeValue === null || freeValue === undefined ? null : asNumber(freeValue),
    mountpoint: asText(item.mountpoint),
    model: asText(item.model),
    tran: asText(item.tran),
    rota: asBoolean(item.rota),
    pkname: asText(item.pkname),
    isRoot: asBoolean(item.is_root),
    sameDisk: asBoolean(item.same_disk),
    eligible: asBoolean(item.eligible),
  };
};

const snapshotTags = (snapshot: Snapshot): string[] =>
  snapshot.tags
    .split(/[,+\s]+/)
    .map((tag) => tag.trim().toUpperCase())
    .filter((tag) => tag !== "");

export class SnapshotsApp {
  private readonly options: Options;
  private readonly client: SnapshotsClient;
  private readonly root: HTMLElement;
  private readonly content: HTMLElement;
  private readonly viewTitle: HTMLElement;
  private readonly viewSub: HTMLElement;
  private readonly viewActions: HTMLElement;
  private readonly statusPill: HTMLElement;
  private readonly noticeEl: HTMLElement;
  private readonly jobPanel: HTMLElement;
  private readonly jobBar: HTMLElement;
  private readonly jobPhase: HTMLElement;
  private readonly jobTrack: HTMLElement;
  private readonly storageBox: HTMLElement;
  private readonly navButtons = new Map<View, HTMLButtonElement>();
  private readonly countBadge: HTMLElement;
  private view: View = "overview";
  private filter: Filter = "all";
  private query = "";
  private snapshots: Snapshot[] = [];
  private localSnapshots: Snapshot[] = [];
  private totalSize = 0;
  private devices: Device[] = [];
  private status: Record<string, unknown> = {};
  private config: Record<string, unknown> = {};
  private store: Record<string, unknown> = {};
  private listError = "";
  private setupRequired = false;
  private selected = "";
  private deviceUuid = "";
  private mode: "RSYNC" | "BTRFS" = "RSYNC";
  private notice = "";
  private logLines: string[] = [];
  private logLoading = false;
  private timer: number | undefined;
  private refreshTimer: number | undefined;
  private noticeTimer: number | undefined;
  private loading = false;
  private jobActive = false;
  private lastJobFinished = 0;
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

  constructor(options: Options) {
    this.options = options;
    this.client = new SnapshotsClient({ run: options.run });
    this.root = h("div", { class: "snapshots-app" });
    this.content = h("div", { class: "snapshots-content" });
    this.viewTitle = h("h1");
    this.viewSub = h("p");
    this.viewActions = h("div", { class: "snapshots-view-actions" });
    this.statusPill = h("span", { class: "snapshots-status-pill" });
    this.noticeEl = h("p", { class: "snapshots-notice", attrs: { role: "status", "aria-live": "polite" } });
    this.jobPhase = h("span", { class: "snapshots-job-phase" });
    this.jobTrack = h("div", { class: "snapshots-job-track" });
    this.jobBar = h("span", { class: "snapshots-job-fill" });
    this.jobTrack.append(this.jobBar);
    this.jobPanel = h(
      "section",
      { class: "snapshots-job" },
      h("div", { class: "snapshots-job-head" }, h("b", { text: this.l("Операция", "Operation") }), this.jobPhase),
      this.jobTrack,
    );
    this.storageBox = h("div", { class: "snapshots-rail-storage" });
    this.countBadge = h("span", { class: "snapshots-nav-count" });
    this.build();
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
    if (this.refreshTimer === undefined) {
      this.refreshTimer = window.setInterval(() => {
        if (!this.pollingAllowed(false)) return;
        if (this.view !== "settings" && !this.loading && !this.jobActive) void this.refresh(true);
      }, 45_000);
    }
    void this.refresh();
  }

  close(): void {
    this.closed = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    if (this.timer !== undefined) window.clearInterval(this.timer);
    if (this.refreshTimer !== undefined) window.clearInterval(this.refreshTimer);
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    if (this.jobKickTimer !== undefined) window.clearTimeout(this.jobKickTimer);
    this.timer = undefined;
    this.refreshTimer = undefined;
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

  private build(): void {
    const views: { id: View; ru: string; en: string; icon: string }[] = [
      { id: "overview", ru: "Обзор", en: "Overview", icon: "home" },
      { id: "snapshots", ru: "Снимки", en: "Snapshots", icon: "layers" },
      { id: "create", ru: "Создать", en: "Create", icon: "plus" },
      { id: "settings", ru: "Расписание", en: "Schedule", icon: "settings" },
      { id: "log", ru: "Журнал", en: "Log", icon: "file" },
    ];
    const nav = h("nav", { class: "snapshots-nav" });
    for (const item of views) {
      const badge = item.id === "snapshots" ? this.countBadge : null;
      const button = h(
        "button",
        {
          class: `snapshots-nav-item ${this.view === item.id ? "active" : ""}`,
          attrs: { type: "button", "data-view": item.id },
          on: { click: () => this.setView(item.id) },
        },
        icon(item.icon, 16),
        h("span", { class: "snapshots-nav-label", text: this.l(item.ru, item.en) }),
        badge,
      ) as HTMLButtonElement;
      this.navButtons.set(item.id, button);
      nav.append(button);
    }
    const rail = h(
      "aside",
      { class: "snapshots-rail" },
      h(
        "div",
        { class: "snapshots-brand" },
        h("span", { class: "snapshots-brand-mark", text: "∞" }),
        h(
          "div",
          {},
          h("b", { text: "InfinityOS" }),
          h("span", { text: "system snapshots" }),
        ),
      ),
      h("div", { class: "snapshots-nav-label rail-label", text: this.l("Система", "System") }),
      nav,
      h(
        "div",
        { class: "snapshots-rail-foot" },
        this.storageBox,
        h("div", { class: "snapshots-rail-note", text: this.l("Timeshift · RSYNC/BTRFS", "Timeshift · RSYNC/BTRFS") }),
      ),
    );
    const topbar = h(
      "header",
      { class: "snapshots-topbar" },
      h(
        "div",
        { class: "snapshots-breadcrumb" },
        h("span", { text: "InfinityOS" }),
        icon("chevronRight", 12),
        h("b", { text: this.l("Снимки системы", "System snapshots") }),
      ),
      h(
        "div",
        { class: "snapshots-topbar-actions" },
        this.statusPill,
        h(
          "button",
          {
            class: "snapshots-icon-button",
            attrs: { type: "button", title: this.l("Обновить", "Refresh") },
            on: { click: () => void this.refresh() },
          },
          icon("refresh", 15),
        ),
      ),
    );
    const viewHead = h("header", { class: "snapshots-view-head" }, h("div", {}, this.viewTitle, this.viewSub), this.viewActions);
    const main = h("main", { class: "snapshots-main" }, topbar, viewHead, this.noticeEl, this.jobPanel, this.content);
    replace(this.root, rail, main);
    this.render();
  }

  private setView(view: View): void {
    this.view = view;
    if (view === "log") {
      this.logLines = [];
      void this.loadLog();
    }
    this.render();
  }

  private showNotice(message: string, kind: "info" | "good" | "warn" | "bad" = "info"): void {
    this.notice = message;
    this.noticeEl.textContent = message;
    this.noticeEl.className = `snapshots-notice ${kind}`;
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.noticeEl.textContent = "";
      this.noticeEl.className = "snapshots-notice";
      this.notice = "";
      this.noticeTimer = undefined;
    }, 9000);
  }

  private async refresh(silent = false): Promise<void> {
    if (this.loading || this.closed) return;
    this.loading = true;
    if (!silent) {
      this.statusPill.textContent = this.l("Проверка…", "Checking…");
      this.statusPill.className = "snapshots-status-pill";
    }
    const [status, list, devices] = await Promise.all([
      this.client.status(),
      this.client.list(),
      this.client.devices(),
    ]);
    this.loading = false;
    if (this.closed || !this.root.isConnected) return;
    if (!status.ok && !list.ok) {
      this.listError = status.error || list.error || "Snapshot service is not reachable.";
      this.showNotice(this.listError, "bad");
      this.render();
      return;
    }
    if (status.ok) {
      this.status = asRecord(status.value);
      this.config = asRecord(this.status.config);
    }
    if (list.ok) {
      const payload = asRecord(list.value);
      if (Object.keys(this.config).length === 0) this.config = asRecord(payload.config);
      this.store = asRecord(payload.store);
      this.snapshots = asArray(payload.snapshots).map(snapshotOf).filter((item) => item.id !== "");
      this.localSnapshots = asArray(payload.local_snapshots).map(snapshotOf).filter((item) => item.id !== "");
      this.totalSize = asNumber(payload.total_size);
      this.listError = asText(payload.error);
      this.setupRequired = asBoolean(payload.setup_required);
    } else {
      this.listError = list.error;
      this.snapshots = [];
      this.localSnapshots = [];
      this.totalSize = 0;
    }
    if (devices.ok) {
      this.devices = asArray(asRecord(devices.value).devices).map(deviceOf);
    } else if (this.devices.length === 0) {
      this.devices = [];
    }
    const configured = this.isConfigured();
    const configUuid = asText(this.config.backup_device_uuid);
    if (this.deviceUuid === "" || !this.devices.some((device) => device.uuid === this.deviceUuid)) {
      const preferred = this.devices.find((device) => device.uuid === configUuid) ??
        this.devices.find((device) => device.eligible) ??
        this.devices[0];
      this.deviceUuid = preferred?.uuid ?? "";
    }
    const selectedDevice = this.devices.find((device) => device.uuid === this.deviceUuid);
    this.mode = asBoolean(this.config.btrfs_mode) ? "BTRFS" : "RSYNC";
    if (selectedDevice !== undefined && selectedDevice.fstype !== "btrfs" && this.mode === "BTRFS") {
      this.mode = "RSYNC";
    }
    if (!this.selected || !this.allSnapshots().some((item) => item.id === this.selected)) {
      this.selected = this.snapshots[0]?.id ?? this.localSnapshots[0]?.id ?? "";
    }
    if (!silent && this.listError !== "" && this.snapshots.length === 0 && configured) {
      this.showNotice(this.listError, "warn");
    }
    this.render();
  }

  private isConfigured(): boolean {
    return asBoolean(this.status.configured) || asText(this.config.backup_device_uuid) !== "";
  }

  private timeshiftAvailable(): boolean {
    return asBoolean(this.status.timeshift) || this.devices.length > 0;
  }

  private isLive(): boolean {
    return asBoolean(this.status.live);
  }

  private modeOf(config: Record<string, unknown> = this.config): string {
    return asBoolean(config.btrfs_mode) ? "BTRFS" : "RSYNC";
  }

  private device(): Device | undefined {
    const configured = asText(this.config.backup_device_uuid);
    return this.devices.find((item) => item.uuid === configured) ?? (asRecord(this.status.device).path ? deviceOf(this.status.device) : undefined);
  }

  private allSnapshots(): Snapshot[] {
    return [...this.snapshots, ...this.localSnapshots];
  }

  private render(): void {
    for (const [id, button] of this.navButtons) button.classList.toggle("active", id === this.view);
    this.countBadge.textContent = String(this.snapshots.length);
    this.countBadge.classList.toggle("empty", this.snapshots.length === 0);
    this.renderStatusPill();
    this.renderStorageRail();
    this.renderViewHead();
    this.renderJob();
    switch (this.view) {
      case "overview": this.renderOverview(); break;
      case "snapshots": this.renderSnapshots(); break;
      case "create": this.renderCreate(); break;
      case "settings": this.renderSettings(); break;
      case "log": this.renderLog(); break;
    }
  }

  private renderStatusPill(): void {
    const timeshift = asBoolean(this.status.timeshift);
    const configured = this.isConfigured();
    const live = this.isLive();
    this.statusPill.className = "snapshots-status-pill";
    if (!timeshift) {
      this.statusPill.classList.add("local");
      replace(this.statusPill, icon("layers", 12), h("span", { text: this.l("Локальный режим", "Local mode") }));
      return;
    }
    if (this.listError !== "" && (this.setupRequired || !configured)) {
      this.statusPill.classList.add("warn");
      replace(this.statusPill, icon("warning", 12), h("span", { text: this.l("Нужна настройка", "Setup needed") }));
      return;
    }
    if (this.listError !== "") {
      this.statusPill.classList.add("bad");
      replace(this.statusPill, icon("warning", 12), h("span", { text: this.l("Ошибка Timeshift", "Timeshift error") }));
      return;
    }
    this.statusPill.classList.add("good");
    replace(
      this.statusPill,
      icon("shield", 12),
      h("span", {
        text: live
          ? this.l("Live-сессия", "Live session")
          : configured
            ? this.l("Timeshift активен", "Timeshift active")
            : this.l("Timeshift готов", "Timeshift ready"),
      }),
    );
  }

  private renderStorageRail(): void {
    const device = this.device();
    const store = this.store;
    const free = device?.free ?? (store.free === undefined ? null : asNumber(store.free));
    const total = device?.size ?? asNumber(store.total);
    const used = free !== null && total > 0 ? Math.max(0, Math.min(100, 100 - (free / total) * 100)) : 0;
    replace(
      this.storageBox,
      h("span", { class: "snapshots-rail-label", text: this.l("Хранилище", "Storage") }),
      h("b", { text: device?.label || device?.path || (this.isConfigured() ? this.l("Timeshift", "Timeshift") : this.l("Не выбрано", "Not selected")) }),
      free === null
        ? h("span", { class: "snapshots-rail-hint", text: this.l("Выберите диск в расписании", "Choose a disk in Schedule") })
        : h(
            "div",
            { class: "snapshots-storage" },
            h("div", { class: "snapshots-storage-bar" }, h("span", { style: { width: `${Math.max(4, used)}%` } })),
            h("div", { class: "snapshots-storage-meta" }, h("span", { text: `${bytes(free)} ${this.l("свободно", "free")}` }), total > 0 ? h("span", { text: bytes(total) }) : null),
          ),
      h("span", { class: "snapshots-rail-mode", text: `${this.l("Режим", "Mode")} ${this.modeOf()}` }),
    );
  }

  private renderViewHead(): void {
    const heads: Record<View, { ru: string; en: string; dru: string; den: string }> = {
      overview: {
        ru: "Снимки системы",
        en: "System snapshots",
        dru: "Timeshift защищает систему: точки восстановления, расписание и состояние хранилища.",
        den: "Timeshift protects the system: restore points, schedules and storage state.",
      },
      snapshots: {
        ru: "Точки восстановления",
        en: "Restore points",
        dru: "Все снимки Timeshift и локальные архивы конфигурации в одном списке.",
        den: "Every Timeshift snapshot and local configuration archive in one list.",
      },
      create: {
        ru: "Новый снимок",
        en: "New snapshot",
        dru: "Создайте полный системный снимок Timeshift или локальный архив настроек.",
        den: "Create a full Timeshift system snapshot or a local settings archive.",
      },
      settings: {
        ru: "Хранилище и расписание",
        en: "Storage and schedule",
        dru: "Выберите диск, режим RSYNC/BTRFS и автоматические точки восстановления.",
        den: "Choose a disk, RSYNC/BTRFS mode and automatic restore points.",
      },
      log: {
        ru: "Журнал снимков",
        en: "Snapshot log",
        dru: "Операции InfinityOS и вывод Timeshift за последнее время.",
        den: "Recent InfinityOS operations and Timeshift output.",
      },
    };
    const info = heads[this.view];
    this.viewTitle.textContent = this.l(info.ru, info.en);
    this.viewSub.textContent = this.l(info.dru, info.den);
    const actions: HTMLElement[] = [];
    if (this.view === "overview" || this.view === "snapshots") {
      actions.push(this.primary(this.l("Создать снимок", "Create snapshot"), () => this.setView("create"), "plus"));
      if (this.view === "overview") actions.push(this.ghost(this.l("Настроить", "Configure"), () => this.setView("settings"), "settings"));
    } else if (this.view === "create") {
      actions.push(this.ghost(this.l("Настройки", "Settings"), () => this.setView("settings"), "settings"));
    } else if (this.view === "settings") {
      actions.push(this.ghost(this.l("Обновить устройства", "Refresh devices"), () => void this.refresh(), "refresh"));
    } else if (this.view === "log") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => { this.logLines = []; void this.loadLog(); }, "refresh"));
    }
    replace(this.viewActions, ...actions);
  }

  private primary(label: string, run: () => void, iconName: string): HTMLButtonElement {
    return h(
      "button",
      { class: "snapshots-primary", attrs: { type: "button" }, on: { click: run } },
      icon(iconName, 14),
      h("span", { text: label }),
    ) as HTMLButtonElement;
  }

  private ghost(label: string, run: () => void, iconName: string): HTMLButtonElement {
    return h(
      "button",
      { class: "snapshots-ghost", attrs: { type: "button" }, on: { click: run } },
      icon(iconName, 14),
      h("span", { text: label }),
    ) as HTMLButtonElement;
  }

  private renderJob(): void {
    const active = this.jobActive;
    this.jobPanel.classList.toggle("active", active);
    this.jobPanel.classList.toggle("done", !active && this.jobBar.style.width === "100%");
    this.jobPhase.textContent = this.jobPhase.textContent || "";
  }

  private renderOverview(): void {
    const timeshift = asBoolean(this.status.timeshift);
    const configured = this.isConfigured();
    const live = this.isLive();
    const latest = this.snapshots[0];
    const total = this.totalSize || this.snapshots.reduce((sum, item) => sum + item.size, 0);
    const schedule = scheduleText(this.config);
    const hero = h(
      "section",
      { class: `snapshots-hero ${configured ? "good" : "warn"}` },
      h(
        "div",
        { class: "snapshots-hero-row" },
        h(
          "div",
          { class: "snapshots-hero-copy" },
          h(
            "span",
            { class: `snapshots-hero-badge ${configured ? "good" : "warn"}` },
            icon(configured ? "shield" : "warning", 13),
            h("span", {
              text: configured
                ? this.l("Timeshift под защитой", "Timeshift protection")
                : this.l("Настройте Timeshift", "Set up Timeshift"),
            }),
          ),
          h("h2", {
            text: configured
              ? this.l("Система под защитой", "The system is protected")
              : timeshift
                ? this.l("Выберите диск для снимков", "Choose a snapshot disk")
                : this.l("Timeshift не установлен", "Timeshift is not installed"),
          }),
          h("p", {
            text: configured
              ? latest
                ? this.l(
                    `Последний снимок ${relative(latest.created)} · ${bytes(latest.size)} · ${schedule}.`,
                    `Latest snapshot ${relative(latest.created)} · ${bytes(latest.size)} · ${schedule}.`,
                  )
                : this.l(
                    `Хранилище готово (${this.modeOf()}), но снимков ещё нет. Создайте первую точку восстановления.`,
                    `Storage is ready (${this.modeOf()}), but there are no snapshots yet. Create the first restore point.`,
                  )
              : timeshift
                ? this.l(
                    "Выберите раздел ext4/btrfs и режим RSYNC или BTRFS. После настройки снимки будут создаваться через Timeshift.",
                    "Choose an ext4/btrfs partition and RSYNC or BTRFS mode. After setup, snapshots run through Timeshift.",
                  )
                : this.l(
                    "Доступен локальный архив конфигурации InfinityOS. Установите Timeshift для полных системных снимков.",
                    "The local InfinityOS configuration archive is available. Install Timeshift for full system snapshots.",
                  ),
          }),
          h(
            "div",
            { class: "snapshots-hero-actions" },
            this.primary(
              configured
                ? this.l("Создать снимок", "Create snapshot")
                : this.l("Настроить Timeshift", "Configure Timeshift"),
              () => this.setView(configured ? "create" : "settings"),
              configured ? "plus" : "settings",
            ),
            configured ? this.ghost(this.l("Все снимки", "All snapshots"), () => this.setView("snapshots"), "layers") : null,
            configured && !live ? this.ghost(this.l("Расписание", "Schedule"), () => this.setView("settings"), "calendar") : null,
          ),
          live
            ? h(
                "p",
                { class: "snapshots-live-note" },
                icon("info", 13),
                h("span", {
                  text: this.l(
                    "Live-сессия: Timeshift не создаёт системные снимки из live-режима. Используйте локальный архив или установите систему для полной работы.",
                    "Live session: Timeshift cannot create system snapshots from a live session. Use the local archive or install the system for full functionality.",
                  ),
                }),
              )
            : null,
        ),
        h(
          "div",
          { class: "snapshots-hero-icon" },
          icon(configured ? "shield" : timeshift ? "settings" : "layers", 30),
        ),
      ),
    );
    const stats = h(
      "div",
      { class: "snapshots-stats" },
      this.stat(this.l("Снимков", "Snapshots"), String(this.snapshots.length), this.l("Timeshift", "Timeshift"), "accent"),
      this.stat(this.l("Объём", "Size"), bytes(total), this.modeOf(), "green"),
      this.stat(this.l("Последний", "Latest"), latest ? relative(latest.created) : "—", latest ? formatDate(latest.created) : this.l("ещё нет", "none yet"), "blue"),
      this.stat(this.l("Расписание", "Schedule"), schedule === "Выключено" ? this.l("Выкл.", "Off") : schedule, this.l("автоснимки", "automatic"), "violet"),
    );
    const recent = h(
      "section",
      { class: "snapshots-card snapshots-recent" },
      h(
        "div",
        { class: "snapshots-card-head" },
        h("div", {}, h("h3", { text: this.l("Последние снимки", "Recent snapshots") }), h("p", { text: this.l("Быстрый доступ к точкам восстановления", "Quick access to restore points") })),
        h("button", { class: "snapshots-text-button", text: this.l("Все", "All"), attrs: { type: "button" }, on: { click: () => this.setView("snapshots") } }),
      ),
      ...(this.snapshots.length === 0
        ? [
            h(
              "div",
              { class: "snapshots-empty compact" },
              icon("clock", 24),
              h("b", { text: this.l("Снимков пока нет", "No snapshots yet") }),
              h("span", { text: this.l("Создайте первый снимок, чтобы сохранить систему.", "Create the first snapshot to protect the system.") }),
              this.primary(this.l("Создать снимок", "Create snapshot"), () => this.setView(configured ? "create" : "settings"), "plus"),
            ),
          ]
        : this.snapshots.slice(0, 4).map((snapshot) => this.snapshotRow(snapshot, true))),
    );
    const storage = this.storageCard();
    const local = this.localSnapshots.length > 0
      ? h(
          "section",
          { class: "snapshots-card" },
          h(
            "div",
            { class: "snapshots-card-head" },
            h("div", {}, h("h3", { text: this.l("Локальные архивы", "Local archives") }), h("p", { text: this.l("Снимки конфигурации InfinityOS", "InfinityOS configuration snapshots") })),
            h("button", { class: "snapshots-text-button", text: this.l("Открыть", "Open"), attrs: { type: "button" }, on: { click: () => { this.filter = "local"; this.setView("snapshots"); } } }),
          ),
          ...this.localSnapshots.slice(0, 2).map((snapshot) => this.snapshotRow(snapshot, true)),
        )
      : null;
    replace(
      this.content,
      hero,
      stats,
      h("div", { class: "snapshots-overview-grid" }, recent, storage),
      local,
    );
  }

  private stat(label: string, value: string, hint: string, tone: string): HTMLElement {
    return h(
      "article",
      { class: `snapshots-stat ${tone}` },
      h("small", { text: label }),
      h("b", { text: value }),
      h("span", { text: hint }),
    );
  }

  private storageCard(): HTMLElement {
    const device = this.device();
    const store = this.store;
    const free = device?.free ?? (store.free === undefined ? null : asNumber(store.free));
    const total = device?.size ?? asNumber(store.total);
    const used = free !== null && total > 0 ? Math.max(0, Math.min(100, 100 - (free / total) * 100)) : 0;
    return h(
      "section",
      { class: "snapshots-card snapshots-storage-card" },
      h(
        "div",
        { class: "snapshots-card-head" },
        h("div", {}, h("h3", { text: this.l("Хранилище", "Storage") }), h("p", { text: this.isLive() ? this.l("live-сессия", "live session") : this.l("Timeshift", "Timeshift") })),
        h("button", { class: "snapshots-text-button", text: this.l("Настроить", "Configure"), attrs: { type: "button" }, on: { click: () => this.setView("settings") } }),
      ),
      h(
        "div",
        { class: "snapshots-storage-big" },
        h("span", { class: "snapshots-storage-icon" }, icon("layers", 20)),
        h(
          "div",
          { class: "snapshots-storage-copy" },
          h("b", { text: device?.label || device?.path || this.l("Устройство не выбрано", "No device selected") }),
          h("span", {
            text: device
              ? `${device.path} · ${device.fstype.toUpperCase()}${device.mountpoint ? ` · ${device.mountpoint}` : ""}`
              : this.l("Выберите раздел в настройках", "Choose a partition in settings"),
          }),
        ),
      ),
      free === null
        ? null
        : h(
            "div",
            { class: "snapshots-storage-usage" },
            h("div", { class: "snapshots-storage-bar big" }, h("span", { style: { width: `${Math.max(4, used)}%` } })),
            h(
              "div",
              { class: "snapshots-storage-meta" },
              h("span", { text: `${this.l("свободно", "free")} ${bytes(free)}` }),
              total > 0 ? h("span", { text: `${this.l("из", "of")} ${bytes(total)}` }) : null,
            ),
          ),
      h(
        "dl",
        { class: "snapshots-facts" },
        this.fact(this.l("Режим", "Mode"), this.modeOf()),
        this.fact(this.l("Расписание", "Schedule"), scheduleText(this.config)),
        this.fact(this.l("Версия", "Version"), asText(this.status.timeshift_version) || "—"),
        this.fact(this.l("Cron", "Cron"), asBoolean(this.status.cron_enabled) ? this.l("включён", "enabled") : this.l("выключен", "disabled")),
      ),
    );
  }

  private fact(label: string, value: string): HTMLElement {
    return h("div", { class: "snapshots-fact" }, h("dt", { text: label }), h("dd", { text: value }));
  }

  private filteredSnapshots(): Snapshot[] {
    let items = this.filter === "local" ? this.localSnapshots : this.snapshots;
    if (this.filter === "manual") items = items.filter((item) => snapshotTags(item).includes("O"));
    if (this.filter === "scheduled") items = items.filter((item) => snapshotTags(item).some((tag) => ["H", "D", "W", "M"].includes(tag)));
    if (this.filter === "boot") items = items.filter((item) => snapshotTags(item).includes("B"));
    if (this.query !== "") {
      const query = this.query.toLowerCase();
      items = items.filter((item) => `${item.comment} ${item.name} ${item.tags}`.toLowerCase().includes(query));
    }
    return items;
  }

  private snapshotRow(snapshot: Snapshot, compact = false): HTMLElement {
    const active = snapshot.id === this.selected;
    const tags = snapshotTags(snapshot);
    const local = snapshot.backend === "local";
    return h(
      "article",
      {
        class: `snapshots-row ${active ? "active" : ""} ${compact ? "compact" : ""}`.trim(),
        on: { click: () => { this.selected = snapshot.id; if (this.view === "snapshots") this.renderSnapshots(); } },
      },
      h("span", { class: `snapshots-row-icon ${local ? "local" : ""}`.trim() }, icon(local ? "folder" : "clock", compact ? 15 : 17)),
      h(
        "div",
        { class: "snapshots-row-main" },
        h("b", { text: snapshot.comment || snapshot.name }),
        h(
          "small",
          {},
          h("span", { text: formatDate(snapshot.created) }),
          snapshot.size > 0 ? h("span", { text: bytes(snapshot.size) }) : null,
          h("span", { class: "snapshots-row-backend", text: local ? this.l("Локальный", "Local") : "Timeshift" }),
        ),
      ),
      h(
        "div",
        { class: "snapshots-row-tags" },
        ...tags.slice(0, 3).map((tag) => h("span", { class: `snapshots-chip ${tag === "B" ? "boot" : tag === "O" ? "manual" : "scheduled"}`.trim(), text: tagLabel(tag) })),
        tags.length === 0 ? h("span", { class: "snapshots-chip", text: "—" }) : null,
      ),
      compact
        ? null
        : h(
            "div",
            { class: "snapshots-row-actions" },
            this.rowAction("restore", this.l("Восстановить", "Restore"), () => void this.restore(snapshot)),
            this.rowAction("check", this.l("Проверить", "Check"), () => void this.check(snapshot)),
            this.rowAction("trash", this.l("Удалить", "Delete"), () => void this.remove(snapshot), true),
          ),
    );
  }

  private rowAction(name: string, title: string, run: () => void, danger = false): HTMLButtonElement {
    return h(
      "button",
      {
        class: `snapshots-row-action ${danger ? "danger" : ""}`.trim(),
        attrs: { type: "button", title },
        on: { click: (event) => { event.stopPropagation(); run(); } },
      },
      icon(name, 13),
    ) as HTMLButtonElement;
  }

  private renderSnapshots(): void {
    const count = this.snapshots.length;
    const toolbar = h(
      "div",
      { class: "snapshots-toolbar" },
      h(
        "label",
        { class: "snapshots-search" },
        icon("search", 14),
        h("input", {
          attrs: { type: "search", placeholder: this.l("Поиск по снимкам…", "Search snapshots…"), value: this.query },
          on: { input: (event) => { this.query = (event.target as HTMLInputElement).value; this.renderSnapshots(); } },
        }),
      ),
      h(
        "div",
        { class: "snapshots-filters" },
        this.chip("all", this.l("Все", "All"), count),
        this.chip("manual", this.l("Вручную", "Manual")),
        this.chip("scheduled", this.l("Авто", "Auto")),
        this.chip("boot", this.l("Загрузка", "Boot")),
        this.chip("local", this.l("Локальные", "Local"), this.localSnapshots.length),
      ),
    );
    const items = this.filteredSnapshots();
    const list = h(
      "section",
      { class: "snapshots-list-panel" },
      h(
        "div",
        { class: "snapshots-list-head" },
        h("div", {}, h("h3", { text: this.l("Снимки", "Snapshots") }), h("p", { text: this.listError !== "" ? this.listError : this.l(`${items.length} из ${this.filter === "local" ? this.localSnapshots.length : this.snapshots.length}`, `${items.length} of ${this.filter === "local" ? this.localSnapshots.length : this.snapshots.length}`) })),
        this.ghost(this.l("Обновить", "Refresh"), () => void this.refresh(), "refresh"),
      ),
      ...(items.length === 0
        ? [
            h(
              "div",
              { class: "snapshots-empty" },
              icon(this.listError ? "warning" : "clock", 26),
              h("b", { text: this.listError ? this.l("Timeshift пока не настроен", "Timeshift is not configured") : this.l("Ничего не найдено", "Nothing found") }),
              h("span", {
                text: this.listError
                  ? this.l("Откройте «Расписание», выберите диск и сохраните настройки.", "Open Schedule, choose a disk and save the settings.")
                  : this.l("Измените фильтр или создайте новый снимок.", "Change the filter or create a new snapshot."),
              }),
              this.primary(this.listError ? this.l("Настроить", "Configure") : this.l("Создать снимок", "Create snapshot"), () => this.setView(this.listError ? "settings" : "create"), this.listError ? "settings" : "plus"),
            ),
          ]
        : items.map((snapshot) => this.snapshotRow(snapshot))),
    );
    replace(this.content, toolbar, h("div", { class: "snapshots-split" }, list, this.detailPanel()));
  }

  private chip(filter: Filter, label: string, count?: number): HTMLButtonElement {
    return h(
      "button",
      {
        class: `snapshots-filter ${this.filter === filter ? "active" : ""}`,
        attrs: { type: "button" },
        on: { click: () => { this.filter = filter; this.renderSnapshots(); } },
      },
      h("span", { text: label }),
      count === undefined ? null : h("em", { text: String(count) }),
    ) as HTMLButtonElement;
  }

  private detailPanel(): HTMLElement {
    const snapshot = this.allSnapshots().find((item) => item.id === this.selected);
    if (snapshot === undefined) {
      return h(
        "aside",
        { class: "snapshots-detail" },
        h(
          "div",
          { class: "snapshots-empty detail" },
          icon("info", 26),
          h("b", { text: this.l("Выберите снимок", "Select a snapshot") }),
          h("span", { text: this.l("Здесь появятся дата, размер, теги и действия.", "Date, size, tags and actions appear here.") }),
        ),
      );
    }
    const local = snapshot.backend === "local";
    const device = this.device();
    const store = this.store;
    const mode = local ? this.l("Локальный архив", "Local archive") : asText(store.mode) || this.modeOf();
    const path = local
      ? `${asText(this.status.local_dir)}/${snapshot.file || snapshot.id + ".tar.gz"}`
      : asText(store.path) || "—";
    return h(
      "aside",
      { class: "snapshots-detail" },
      h(
        "div",
        { class: `snapshots-detail-cover ${local ? "local" : ""}`.trim() },
        h("span", { class: "snapshots-detail-mark" }, icon(local ? "folder" : "clock", 24)),
        h("b", { text: snapshot.comment || snapshot.name }),
        h("span", { text: snapshotTags(snapshot).map(tagLabel).join(" · ") || this.l("Снимок", "Snapshot") }),
      ),
      h(
        "div",
        { class: "snapshots-detail-tags" },
        ...snapshotTags(snapshot).map((tag) => h("span", { class: `snapshots-chip ${tag === "B" ? "boot" : tag === "O" ? "manual" : "scheduled"}`.trim(), text: tagLabel(tag) })),
      ),
      h(
        "dl",
        { class: "snapshots-facts detail-facts" },
        this.fact(this.l("Создан", "Created"), formatDate(snapshot.created)),
        this.fact(this.l("Возраст", "Age"), relative(snapshot.created)),
        this.fact(this.l("Размер", "Size"), snapshot.size > 0 ? bytes(snapshot.size) : "—"),
        this.fact(this.l("Режим", "Mode"), mode),
        this.fact(this.l("Устройство", "Device"), local ? this.l("Локально", "Local") : device?.path || "—"),
        this.fact(this.l("Путь", "Path"), path),
        this.fact("ID", snapshot.id),
      ),
      h(
        "div",
        { class: "snapshots-detail-actions" },
        this.primary(
          this.l("Восстановить", "Restore"),
          () => void this.restore(snapshot),
          "restore",
        ),
        this.ghost(this.l("Проверить", "Check"), () => void this.check(snapshot), "check"),
        this.ghost(this.l("Удалить", "Delete"), () => void this.remove(snapshot), "trash"),
      ),
      !local && this.isLive()
        ? h(
            "p",
            { class: "snapshots-detail-note" },
            icon("warning", 13),
            h("span", { text: this.l("Восстановление Timeshift из live-сессии отключено. Установите систему.", "Timeshift restore is disabled in a live session. Install the system first.") }),
          )
        : null,
      !local && !this.isLive()
        ? h(
            "p",
            { class: "snapshots-detail-note" },
            icon("info", 13),
            h("span", { text: this.l("После восстановления перезагрузите компьютер.", "Reboot the computer after restoring.") }),
          )
        : null,
    );
  }

  private renderCreate(): void {
    const timeshift = asBoolean(this.status.timeshift);
    const configured = this.isConfigured();
    const live = this.isLive();
    const devices = this.devices.filter((item) => item.eligible);
    const backend = timeshift && configured && !live ? "timeshift" : "local";
    const comment = h("input", {
      class: "snapshots-input",
      attrs: { type: "text", placeholder: this.l("Комментарий к снимку", "Snapshot comment"), maxlength: "160" },
    }) as HTMLInputElement;
    const tag = h("select", { class: "snapshots-input" }, h("option", { text: this.l("По запросу", "On demand"), attrs: { value: "O" } }), h("option", { text: this.l("Загрузочный", "Boot"), attrs: { value: "B" } })) as HTMLSelectElement;
    const backendSelect = h(
      "select",
      { class: "snapshots-input" },
      h("option", { text: "Timeshift", attrs: { value: "timeshift", ...(timeshift && !live ? {} : { disabled: "disabled" }) } }),
      h("option", { text: this.l("Локальный архив", "Local archive"), attrs: { value: "local" } }),
    ) as HTMLSelectElement;
    backendSelect.value = backend;
    const submit = this.primary(this.l("Создать снимок", "Create snapshot"), () => {
      const chosen = backendSelect.value === "timeshift" ? "timeshift" : "local";
      void this.create(comment.value.trim(), chosen, tag.value);
    }, "plus");
    submit.disabled = this.jobActive || (backendSelect.value === "timeshift" && (!configured || live));
    backendSelect.addEventListener("change", () => {
      submit.disabled = this.jobActive || (backendSelect.value === "timeshift" && (!configured || live));
    });
    const device = this.device();
    const form = h(
      "section",
      { class: "snapshots-card snapshots-create-card" },
      h(
        "div",
        { class: "snapshots-card-head" },
        h("div", {}, h("h3", { text: this.l("Новый снимок", "New snapshot") }), h("p", { text: this.l("Снимок сохранит состояние системы", "The snapshot will save the system state") })),
        h("span", { class: "snapshots-mode-pill", text: backend === "timeshift" ? "Timeshift" : this.l("Локальный", "Local") }),
      ),
      h(
        "div",
        { class: "snapshots-form-grid" },
        h("label", { class: "snapshots-field" }, h("span", { text: this.l("Комментарий", "Comment") }), comment),
        h("label", { class: "snapshots-field" }, h("span", { text: this.l("Тип", "Type") }), tag),
        h("label", { class: "snapshots-field" }, h("span", { text: this.l("Backend", "Backend") }), backendSelect),
      ),
      h(
        "div",
        { class: "snapshots-create-summary" },
        h("div", { class: "snapshots-create-info" },
          h("b", { text: backend === "timeshift" ? this.l("Полный системный снимок Timeshift", "Full Timeshift system snapshot") : this.l("Локальный архив конфигурации", "Local configuration archive") }),
          h("p", {
            text: backend === "timeshift"
              ? configured
                ? this.l(`Устройство: ${device?.label || device?.path || "—"} · режим ${this.modeOf()}. Снимок займёт место на выбранном разделе.`, `Device: ${device?.label || device?.path || "—"} · ${this.modeOf()} mode. The snapshot will use space on the selected partition.`)
                : this.l("Timeshift ещё не настроен — выберите диск в разделе «Расписание».", "Timeshift is not configured yet — choose a disk in Schedule.")
              : this.l("Сохраняются только каталоги конфигурации InfinityOS. Это быстро и безопасно для live-сессии.", "Only InfinityOS configuration folders are saved. Fast and safe for a live session."),
          }),
        ),
        h("div", { class: "snapshots-create-actions" }, submit),
      ),
      backend === "local"
        ? h(
            "div",
            { class: "snapshots-sources" },
            h("b", { text: this.l("Что попадёт в локальный снимок", "What the local snapshot includes") }),
            ...asArray(this.status.sources).map((value) => {
              const source = asRecord(value);
              return h("div", { class: "snapshots-source" }, h("span", { text: asText(source.label) }), h("code", { text: asText(source.path) }));
            }),
          )
        : null,
      live
        ? h(
            "p",
            { class: "snapshots-live-note" },
            icon("info", 13),
            h("span", { text: this.l("Live-сессия: Timeshift не создаёт системные снимки из live-режима. Выбран локальный архив; полный Timeshift доступен после установки.", "Live session: Timeshift cannot create system snapshots from a live session. The local archive is selected; full Timeshift is available after installation.") }),
          )
        : null,
      !timeshift
        ? h("p", { class: "snapshots-hint" }, this.l("Timeshift не установлен — доступен только локальный архив.", "Timeshift is not installed — only the local archive is available."))
        : null,
    );
    const devicesCard = h(
      "section",
      { class: "snapshots-card" },
      h("div", { class: "snapshots-card-head" }, h("div", {}, h("h3", { text: this.l("Устройство хранения", "Storage device") }), h("p", { text: this.l("Куда Timeshift будет писать снимки", "Where Timeshift will store snapshots") }))),
      devices.length === 0
        ? h("p", { class: "snapshots-hint" }, this.l("Нет подходящих разделов. Подключите диск ext4/btrfs.", "No suitable partitions. Connect an ext4/btrfs disk."))
        : h(
            "div",
            { class: "snapshots-device-mini-list" },
            ...devices.slice(0, 4).map((item) =>
              h(
                "button",
                {
                  class: `snapshots-device-mini ${item.uuid === this.deviceUuid ? "selected" : ""}`.trim(),
                  attrs: { type: "button" },
                  on: { click: () => { this.deviceUuid = item.uuid; this.mode = item.fstype === "btrfs" ? this.mode : "RSYNC"; this.renderCreate(); } },
                },
                h("b", { text: item.label || item.path }),
                h("span", { text: `${item.path} · ${bytes(item.size)} · ${item.fstype.toUpperCase()}` }),
              ),
            ),
          ),
    );
    replace(this.content, form, devicesCard);
  }

  private renderSettings(): void {
    const timeshift = asBoolean(this.status.timeshift);
    const config = this.config;
    const selected = this.devices.find((item) => item.uuid === this.deviceUuid) ?? this.devices[0];
    if (selected !== undefined) {
      this.deviceUuid = selected.uuid;
      if (selected.fstype !== "btrfs" && this.mode === "BTRFS") this.mode = "RSYNC";
    }
    const schedule = {
      boot: asBoolean(config.schedule_boot),
      hourly: asBoolean(config.schedule_hourly),
      daily: asBoolean(config.schedule_daily),
      weekly: asBoolean(config.schedule_weekly),
      monthly: asBoolean(config.schedule_monthly),
    };
    const counts = {
      boot: asNumber(config.count_boot) || 5,
      hourly: asNumber(config.count_hourly) || 6,
      daily: asNumber(config.count_daily) || 5,
      weekly: asNumber(config.count_weekly) || 3,
      monthly: asNumber(config.count_monthly) || 2,
    };
    const includeHome = asBoolean(config.include_btrfs_home);
    const deviceCards = h(
      "div",
      { class: "snapshots-device-grid" },
      ...(this.devices.length === 0
        ? [h("div", { class: "snapshots-empty compact" }, icon("warning", 24), h("b", { text: this.l("Диски не найдены", "No disks found") }), h("span", { text: this.l("Подключите раздел ext4 или btrfs и обновите список.", "Connect an ext4 or btrfs partition and refresh.") }))]
        : this.devices.map((device) => this.deviceCard(device))),
    );
    const modeButtons = h(
      "div",
      { class: "snapshots-segment" },
      ...(["RSYNC", "BTRFS"] as const).map((mode) => {
        const disabled = mode === "BTRFS" && selected?.fstype !== "btrfs";
        return h(
          "button",
          {
            class: `snapshots-segment-item ${this.mode === mode ? "active" : ""}`.trim(),
            attrs: { type: "button", "data-mode": mode, ...(disabled ? { disabled: "disabled" } : {}) },
            on: { click: () => {
              if (this.mode === mode) return;
              this.mode = mode;
              this.updateSegmentState();
            } },
          },
          h("b", { text: mode }),
          h("span", { text: mode === "RSYNC" ? this.l("гибко · ext4/btrfs", "flexible · ext4/btrfs") : this.l("мгновенно · btrfs", "instant · btrfs") }),
        );
      }),
    );
    const save = this.primary(this.l("Сохранить настройки", "Save settings"), () => {
      void this.saveSettings();
    }, "check");
    save.disabled = this.jobActive || this.deviceUuid === "";
    const settings = h(
      "section",
      { class: "snapshots-card snapshots-settings" },
      h(
        "div",
        { class: "snapshots-card-head" },
        h("div", {}, h("h3", { text: "Timeshift" }), h("p", { text: asText(this.status.timeshift_version) || this.l("backend системных снимков", "system snapshot backend") })),
        h("span", { class: `snapshots-mode-pill ${timeshift ? "good" : "warn"}`.trim(), text: timeshift ? this.l("Установлен", "Installed") : this.l("Не установлен", "Missing") }),
      ),
      h(
        "div",
        { class: "snapshots-settings-status" },
        this.fact(this.l("Конфиг", "Config"), "/etc/timeshift/timeshift.json"),
        this.fact(this.l("Режим", "Mode"), this.mode),
        this.fact(this.l("Live", "Live"), this.isLive() ? this.l("да", "yes") : this.l("нет", "no")),
        this.fact(this.l("Cron", "Cron"), asBoolean(this.status.cron_enabled) ? this.l("включён", "enabled") : this.l("выключен", "disabled")),
      ),
      h("div", { class: "snapshots-section-title" }, h("b", { text: this.l("Устройство хранения", "Storage device") }), h("span", { text: this.l("Timeshift будет писать снимки на выбранный раздел", "Timeshift will write snapshots to the selected partition") })),
      deviceCards,
      h("div", { class: "snapshots-section-title" }, h("b", { text: this.l("Режим снимков", "Snapshot mode") }), h("span", { text: this.l("RSYNC работает везде, BTRFS — только на btrfs", "RSYNC works everywhere, BTRFS only on btrfs") })),
      modeButtons,
      h("div", { class: "snapshots-section-title" }, h("b", { text: this.l("Расписание", "Schedule") }), h("span", { text: this.l("Автоматические точки восстановления", "Automatic restore points") })),
      h(
        "div",
        { class: "snapshots-schedule-grid" },
        this.scheduleRow("boot", this.l("При загрузке", "On boot"), schedule.boot, counts.boot),
        this.scheduleRow("hourly", this.l("Каждый час", "Hourly"), schedule.hourly, counts.hourly),
        this.scheduleRow("daily", this.l("Ежедневно", "Daily"), schedule.daily, counts.daily),
        this.scheduleRow("weekly", this.l("Еженедельно", "Weekly"), schedule.weekly, counts.weekly),
        this.scheduleRow("monthly", this.l("Ежемесячно", "Monthly"), schedule.monthly, counts.monthly),
      ),
      h(
        "label",
        { class: "snapshots-switch" },
        h("input", { attrs: { type: "checkbox", ...(includeHome ? { checked: "checked" } : {}) } }),
        h("span", { class: "snapshots-switch-track" }),
        h("span", { class: "snapshots-switch-copy" }, h("b", { text: this.l("Включать домашние каталоги", "Include home directories") }), h("small", { text: this.l("По умолчанию /home исключён из системного снимка", "By default /home is excluded from the system snapshot") })),
      ),
      h(
        "details",
        { class: "snapshots-advanced" },
        h("summary", { text: this.l("Дополнительные исключения", "Additional excludes") }),
        h("textarea", {
          class: "snapshots-textarea",
          attrs: { rows: "4", placeholder: "/var/cache/**\n/var/tmp/**" },
          text: asArray(config.exclude).map((item) => asText(item)).filter((item) => item !== "" && item !== "/home/*/**" && item !== "/root/**").join("\n"),
        }),
      ),
      h(
        "div",
        { class: "snapshots-settings-actions" },
        save,
        this.ghost(this.l("Проверить", "Check"), () => { const first = this.snapshots[0]; if (first) void this.check(first); }, "check"),
      ),
    );
    replace(
      this.content,
      settings,
      h(
        "section",
        { class: "snapshots-card snapshots-local-card" },
        h("div", { class: "snapshots-card-head" }, h("div", {}, h("h3", { text: this.l("Локальные архивы", "Local archives") }), h("p", { text: this.l("Резервный backend конфигурации InfinityOS", "Fallback InfinityOS configuration backend") })), h("span", { class: "snapshots-mode-pill", text: String(this.localSnapshots.length) })),
        h("p", { class: "snapshots-hint", text: this.l(`Каталог: ${asText(this.status.local_dir) || "~/.local/share/infinityos/snapshots"}`, `Directory: ${asText(this.status.local_dir) || "~/.local/share/infinityos/snapshots"}`) }),
        h("div", { class: "snapshots-source-list" }, ...asArray(this.status.sources).map((value) => {
          const source = asRecord(value);
          return h("div", { class: "snapshots-source" }, h("span", { text: asText(source.label) }), h("code", { text: asText(source.path) }));
        })),
        h("button", { class: "snapshots-text-button", text: this.l("Создать локальный архив", "Create local archive"), attrs: { type: "button" }, on: { click: () => this.setView("create") } }),
      ),
    );
  }

  private deviceCard(device: Device): HTMLElement {
    const active = device.uuid === this.deviceUuid;
    const free = device.free;
    const used = free !== null && device.size > 0 ? Math.max(0, Math.min(100, 100 - (free / device.size) * 100)) : 0;
    return h(
      "button",
      {
        class: `snapshots-device ${active ? "selected" : ""} ${device.eligible ? "" : "disabled"}`.trim(),
        attrs: { type: "button", "data-uuid": device.uuid, ...(device.eligible ? {} : { disabled: "disabled" }) },
        on: { click: () => {
          if (!device.eligible) return;
          this.deviceUuid = device.uuid;
          if (device.fstype !== "btrfs" && this.mode === "BTRFS") this.mode = "RSYNC";
          this.updateDeviceSelection();
        } },
      },
      h("span", { class: "snapshots-device-radio" }, active ? h("i") : null),
      h(
        "div",
        { class: "snapshots-device-copy" },
        h("b", { text: device.label || device.path }),
        h("span", { text: `${device.path} · ${device.fstype.toUpperCase()} · ${bytes(device.size)}` }),
        device.sameDisk ? h("small", { class: "snapshots-device-warn" }, icon("warning", 11), h("span", { text: this.l("тот же диск, что и система", "same disk as the system") })) : null,
      ),
      free === null
        ? null
        : h("span", { class: "snapshots-device-free" }, h("b", { text: bytes(free) }), h("small", { text: this.l("свободно", "free") })),
      h("span", { class: "snapshots-device-bar" }, h("i", { style: { width: `${Math.max(4, used)}%` } })),
    );
  }

  private scheduleRow(key: string, label: string, checked: boolean, count: number): HTMLElement {
    const input = h("input", { attrs: { type: "checkbox", "data-schedule": key, ...(checked ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    return h(
      "label",
      { class: "snapshots-schedule-row" },
      input,
      h("span", { class: "snapshots-switch-track" }),
      h("span", { class: "snapshots-schedule-copy" }, h("b", { text: label })),
      h("input", {
        class: "snapshots-count",
        attrs: { type: "number", min: "0", max: "99", value: String(count), "data-count": key },
      }),
      h("span", { class: "snapshots-schedule-keep", text: this.l("хранить", "keep") }),
    );
  }

  private updateDeviceSelection(): void {
    for (const card of this.content.querySelectorAll<HTMLElement>(".snapshots-device")) {
      const selected = card.dataset.uuid === this.deviceUuid;
      card.classList.toggle("selected", selected);
      const radio = card.querySelector(".snapshots-device-radio");
      if (radio !== null) replace(radio, ...(selected ? [h("i")] : []));
    }
    this.updateSegmentState();
    const save = this.content.querySelector<HTMLButtonElement>(".snapshots-settings-actions .snapshots-primary");
    if (save !== null) save.disabled = this.jobActive || this.deviceUuid === "";
  }

  private updateSegmentState(): void {
    const device = this.devices.find((item) => item.uuid === this.deviceUuid);
    for (const item of this.content.querySelectorAll<HTMLElement>(".snapshots-segment-item")) {
      const mode = item.dataset.mode ?? "";
      const disabled = mode === "BTRFS" && device?.fstype !== "btrfs";
      item.classList.toggle("active", mode === this.mode);
      item.toggleAttribute("disabled", disabled);
    }
  }

  private renderLog(): void {
    if (this.logLines.length === 0 && !this.logLoading) void this.loadLog();
    const body = h(
      "section",
      { class: "snapshots-card snapshots-log-card" },
      h(
        "div",
        { class: "snapshots-card-head" },
        h("div", {}, h("h3", { text: this.l("Журнал", "Log") }), h("p", { text: this.l("Последние операции снимков", "Recent snapshot operations") })),
        h(
          "div",
          { class: "snapshots-log-actions" },
          this.ghost(this.l("Обновить", "Refresh"), () => { this.logLines = []; void this.loadLog(); }, "refresh"),
          this.ghost(this.l("Копировать", "Copy"), () => { void copyText(this.logLines.join("\n")); this.showNotice(this.l("Журнал скопирован", "Log copied"), "good"); }, "clipboard"),
        ),
      ),
      h("pre", { class: "snapshots-log", text: this.logLines.length === 0 ? (this.logLoading ? this.l("Читаем журнал…", "Reading the log…") : this.l("Журнал пуст.", "The log is empty.")) : this.logLines.join("\n") }),
    );
    replace(this.content, body);
  }

  private async loadLog(): Promise<void> {
    if (this.logLoading) return;
    this.logLoading = true;
    const result = await this.client.log(400);
    this.logLoading = false;
    if (result.ok) {
      this.logLines = asArray(asRecord(result.value).lines).map((line) => asText(line));
    } else {
      this.logLines = [`[error] ${result.error}`];
    }
    if (this.view === "log") this.renderLog();
  }

  private async create(comment: string, backend: string, tag: string): Promise<void> {
    if (backend === "timeshift" && !this.isConfigured()) {
      this.showNotice(this.l("Сначала настройте Timeshift: выберите диск хранения.", "Configure Timeshift first: choose a storage disk."), "warn");
      this.setView("settings");
      return;
    }
    const result = await this.client.create(comment, backend, tag);
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.jobActive = true;
    this.jobPanel.classList.add("active");
    const job = asRecord(asRecord(result.value).job);
    this.jobPhase.textContent = asText(job.phase) || this.l("Создание снимка", "Creating snapshot");
    this.jobBar.style.width = "8%";
    this.showNotice(this.l("Создание снимка запущено…", "Snapshot creation started…"), "info");
    this.renderJob();
    this.kickJobPoll(500);
  }

  private async restore(snapshot: Snapshot): Promise<void> {
    if (snapshot.backend !== "local" && this.isLive()) {
      this.showNotice(this.l("В live-сессии восстановление Timeshift отключено.", "Timeshift restore is disabled in a live session."), "warn");
      return;
    }
    const title = this.l("Восстановить снимок?", "Restore the snapshot?");
    const message = snapshot.comment || snapshot.name;
    const detail = snapshot.backend === "local"
      ? this.l("Файлы конфигурации будут заменены данными из снимка.", "Configuration files will be replaced with the data from the snapshot.")
      : this.l("Системные файлы будут заменены. После восстановления перезагрузите компьютер.", "System files will be replaced. Reboot the computer after restoring.");
    const confirmed = await this.confirm(title, message, detail);
    if (!confirmed) return;
    const result = await this.client.restore(snapshot.id);
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.beginJob(this.l("Восстановление снимка", "Restoring snapshot"));
    this.showNotice(this.l("Восстановление запущено…", "Restore started…"), "info");
  }

  private async check(snapshot: Snapshot): Promise<void> {
    const result = await this.client.check(snapshot.id);
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    const payload = asRecord(result.value);
    if (snapshot.backend === "local") {
      const restored = asArray(payload.restored).map((value) => asText(asRecord(value).label)).filter((value) => value !== "");
      this.showNotice(this.l(`Проверка пройдена: ${restored.length} источник(ов).`, `Check passed: ${restored.length} source(s).`), "good");
      return;
    }
    const found = asRecord(payload.snapshot);
    this.showNotice(this.l(`Снимок найден на устройстве: ${formatDate(asNumber(found.created))}.`, `Snapshot found on the device: ${formatDate(asNumber(found.created))}.`), "good");
  }

  private async remove(snapshot: Snapshot): Promise<void> {
    const confirmed = await this.confirm(
      this.l("Удалить снимок?", "Delete the snapshot?"),
      snapshot.comment || snapshot.name,
      this.l("Снимок будет удалён без возможности восстановления.", "The snapshot will be permanently deleted."),
    );
    if (!confirmed) return;
    const result = await this.client.delete(snapshot.id);
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.showNotice(this.l("Снимок удалён", "Snapshot deleted"), "good");
    await this.refresh();
  }

  private kickJobPoll(delay: number): void {
    if (this.closed) return;
    if (this.jobKickTimer !== undefined) window.clearTimeout(this.jobKickTimer);
    this.jobKickTimer = window.setTimeout(() => {
      this.jobKickTimer = undefined;
      void this.pollJob();
    }, delay);
  }

  private beginJob(label: string): void {
    this.jobActive = true;
    this.jobPanel.classList.add("active");
    this.jobPhase.textContent = label;
    this.jobBar.style.width = "8%";
    this.renderJob();
    this.kickJobPoll(500);
  }

  private async pollJob(): Promise<void> {
    if (this.closed) return;
    if (!this.root.isConnected) {
      this.close();
      return;
    }
    if (this.jobPolling || !this.pollingAllowed(this.jobActive)) return;
    this.jobPolling = true;
    const result = await this.client.job();
    this.jobPolling = false;
    if (this.closed) return;
    if (!this.root.isConnected) {
      this.close();
      return;
    }
    if (!result.ok) return;
    const job = asRecord(result.value);
    const active = asBoolean(job.active);
    const percent = Math.max(0, Math.min(100, asNumber(job.percent)));
    this.jobPhase.textContent = asText(job.phase) || (active ? this.l("Выполняется…", "Running…") : "");
    this.jobBar.style.width = `${percent}%`;
    this.jobPanel.classList.toggle("active", active || this.jobActive);
    if (active) {
      this.jobActive = true;
      return;
    }
    if (this.jobActive) {
      this.jobActive = false;
      const error = asText(job.error);
      if (error !== "") {
        this.showNotice(error, "bad");
        this.options.notify?.(error);
      } else {
        this.showNotice(this.l("Операция завершена", "Operation finished"), "good");
        this.options.notify?.(this.l("Операция завершена", "Operation finished"));
        if (this.view === "create") this.view = "snapshots";
      }
      this.lastJobFinished = Date.now();
      await this.refresh();
      this.render();
    }
    if (!active && this.lastJobFinished > 0 && Date.now() - this.lastJobFinished > 9000) {
      this.jobPanel.classList.remove("active");
      this.lastJobFinished = 0;
    }
  }

  private async saveSettings(): Promise<void> {
    if (this.deviceUuid === "") {
      this.showNotice(this.l("Выберите устройство хранения.", "Choose a storage device."), "warn");
      return;
    }
    const device = this.devices.find((item) => item.uuid === this.deviceUuid);
    if (device === undefined || !device.eligible) {
      this.showNotice(this.l("Устройство не подходит для Timeshift.", "The device is not suitable for Timeshift."), "warn");
      return;
    }
    const schedule: Record<string, boolean> = {};
    for (const input of this.content.querySelectorAll<HTMLInputElement>("input[data-schedule]")) {
      if (input.dataset.schedule) schedule[input.dataset.schedule] = input.checked;
    }
    const counts: Record<string, number> = {};
    for (const input of this.content.querySelectorAll<HTMLInputElement>("input[data-count]")) {
      if (input.dataset.count) counts[input.dataset.count] = Math.max(0, Math.min(99, Number(input.value) || 0));
    }
    const includeHome = this.content.querySelector<HTMLInputElement>(".snapshots-switch input")?.checked ?? false;
    const exclude = [...this.content.querySelectorAll<HTMLTextAreaElement>(".snapshots-textarea")]
      .flatMap((area) => area.value.split(/\r?\n/))
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const payload = {
      backup_device_uuid: this.deviceUuid,
      // Timeshift stores the parent block device in its own config; an
      // unrelated settings change must not silently drop it.
      parent_device_uuid: asText(this.config.parent_device_uuid),
      btrfs_mode: this.mode === "BTRFS",
      schedule,
      counts,
      include_home: includeHome,
      exclude,
    };
    const result = await this.client.configure(payload);
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    this.showNotice(this.l("Настройки Timeshift сохранены.", "Timeshift settings saved."), "good");
    this.options.notify?.(this.l("Timeshift настроен", "Timeshift configured"));
    await this.refresh();
    this.renderSettings();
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
