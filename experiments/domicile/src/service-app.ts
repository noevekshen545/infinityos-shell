import { h, icon, replace } from "./dom";
import { ShellApi } from "./shell-api";
import "./service-app.css";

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
  openTools?: (tab: "system" | "network" | "security" | "storage" | "files" | "vault") => void;
};

type View = "overview" | "writer" | "recovery" | "diagnostics" | "services" | "journal" | "vms" | "disks" | "storage" | "network" | "log";
type Mode = "raw" | "windows";

type Part = {
  name: string;
  path: string;
  size: number;
  type: string;
  fstype: string;
  label: string;
  mountpoints: string[];
};

type Disk = {
  name: string;
  path: string;
  size: number;
  model: string;
  serial: string;
  tran: string;
  rm: boolean;
  ro: boolean;
  removable: boolean;
  root: boolean;
  mountpoints: string[];
  parts: Part[];
};

type SmartDisk = {
  path: string;
  name: string;
  model: string;
  serial: string;
  size: number;
  removable: boolean;
  available: boolean;
  health: string;
  temperature: number | null;
  hours: number | null;
  attributes: Record<string, unknown>[];
  nvme: Record<string, unknown>;
  errorCount: number | null;
  selftest: Record<string, unknown>[];
  messages: string[];
};

type StorageItem = {
  name: string;
  path: string;
  bytes: number;
};

type StorageCategory = {
  id: string;
  name: string;
  bytes: number;
  items: StorageItem[];
};

type StorageInfo = {
  total: number;
  used: number;
  free: number;
  percent: number;
  path: string;
  categories: StorageCategory[];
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

const formatDate = (value: number): string => {
  if (!value) return "—";
  return new Date(value < 1e12 ? value * 1000 : value).toLocaleString(undefined, {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });
};

const formatHours = (hours: number): string => {
  if (!hours) return "—";
  if (hours < 24) return `${hours} ч`;
  return `${Math.round(hours / 24)} дн`;
};

const parseDisks = (value: unknown): Disk[] =>
  asArray(value).map((item) => {
    const record = asRecord(item);
    const parts = asArray(record.parts).map((part) => {
      const info = asRecord(part);
      return {
        name: asText(info.name),
        path: asText(info.path),
        size: asNumber(info.size),
        type: asText(info.type),
        fstype: asText(info.fstype),
        label: asText(info.label),
        mountpoints: asArray(info.mountpoints).map(asText),
      };
    });
    return {
      name: asText(record.name),
      path: asText(record.path),
      size: asNumber(record.size),
      model: asText(record.model),
      serial: asText(record.serial),
      tran: asText(record.tran),
      rm: asBool(record.rm),
      ro: asBool(record.ro),
      removable: asBool(record.removable),
      root: asBool(record.root),
      mountpoints: asArray(record.mountpoints).map(asText),
      parts,
    };
  });

const parseSmart = (value: unknown): SmartDisk[] =>
  asArray(value).map((item) => {
    const record = asRecord(item);
    return {
      path: asText(record.path),
      name: asText(record.name),
      model: asText(record.model),
      serial: asText(record.serial),
      size: asNumber(record.size),
      removable: asBool(record.removable),
      available: asBool(record.available),
      health: asText(record.health),
      temperature: record.temperature === null || record.temperature === undefined ? null : asNumber(record.temperature),
      hours: record.hours === null || record.hours === undefined ? null : asNumber(record.hours),
      attributes: asArray(record.attributes).map(asRecord),
      nvme: asRecord(record.nvme),
      errorCount: record.error_count === null || record.error_count === undefined ? null : asNumber(record.error_count),
      selftest: asArray(record.selftest).map(asRecord),
      messages: asArray(record.messages).map(asText),
    };
  });

const parseStorage = (value: unknown): StorageInfo | null => {
  const record = asRecord(value);
  if (!asBool(record.ok)) return null;
  const categories = asArray(record.categories).map((item) => {
    const category = asRecord(item);
    const items = asArray(category.items).map((entry) => {
      const row = asRecord(entry);
      return {
        name: asText(row.name),
        path: asText(row.path),
        bytes: asNumber(row.bytes),
      };
    }).filter((entry) => entry.bytes > 0);
    return {
      id: asText(category.id),
      name: asText(category.name),
      bytes: asNumber(category.bytes),
      items,
    };
  }).filter((category) => category.bytes > 0);
  return {
    total: asNumber(record.total),
    used: asNumber(record.used),
    free: asNumber(record.free),
    percent: asNumber(record.percent),
    path: asText(record.path) || "/",
    categories,
  };
};

export class ServiceApp {
  private readonly options: Options;
  private readonly api: ShellApi;
  private readonly root: HTMLElement;
  private view: View = "overview";
  private status: Record<string, unknown> = {};
  private disks: Disk[] = [];
  private state: Record<string, unknown> = {};
  private job: Record<string, unknown> = {};
  private last: Record<string, unknown> = {};
  private smart: SmartDisk[] = [];
  private storage: StorageInfo | null = null;
  private storageLoading = false;
  private storageOpen = "";
  private vmStatus: Record<string, unknown> = {};
  private vmLogs: string[] = [];
  private vmSelected = "";
  private vmName = "";
  private vmIso = "";
  private vmDiskGb = 32;
  private vmRam = 4096;
  private vmCpus = 2;
  private vmUefi = true;
  private vmTpm = false;
  private vmDisplay = "gtk";
  private fcName = "";
  private fcKernel = "";
  private fcRootfs = "";
  private fcRam = 1024;
  private fcCpus = 1;
  private sdName = "";
  private sdImage = "";
  private vmTimer: number | undefined;
  private diskDevice = "";
  private diskPartition = "";
  private diskTable = "gpt";
  private diskFs = "ext4";
  private diskLabel = "";
  private logLines: string[] = [];
  private systemdUnits: Record<string, unknown>[] = [];
  private systemdFilter = "";
  private systemdSelected = "";
  private systemdStatus = "";
  private systemdLoading = false;
  private journalLines: string[] = [];
  private journalUnit = "";
  private journalPriority = "";
  private journalLimit = 200;
  private journalLoading = false;
  private systemReport = "";
  private systemReportPath = "";
  private systemReportAt = 0;
  private networkInfo = "";
  private networkSpeed: { down: number; up: number; ping: number; at: number; error?: string } | null = null;
  private networkBusy = false;
  private selectedDevice = "";
  private recoveryDevice = "";
  private image = "";
  private destination = "/home/infinity/Recovered";
  private mode: Mode = "raw";
  private notice = "";
  private noticeTone: "info" | "good" | "warn" | "bad" = "info";
  private busy = false;
  private busySince = 0;
  private loading = false;
  private pollTimer: number | undefined;
  private statusTimer: number | undefined;
  private noticeTimer: number | undefined;
  private closed = false;

  constructor(options: Options) {
    this.options = options;
    this.api = new ShellApi({ run: options.run });
    this.root = h("div", { class: "svc-app" });
  }

  element(): HTMLElement { return this.root; }

  open(): void {
    void this.refresh();
    this.pollTimer = window.setInterval(() => void this.poll(), 1200);
    this.vmTimer = window.setInterval(() => {
      if (this.view === "vms" && !this.loading) void this.loadVms(true);
    }, 3000);
    this.statusTimer = window.setInterval(() => {
      if (!this.loading && !this.isBusy()) void this.refresh(true);
    }, 25_000);
  }

  close(): void {
    this.closed = true;
    if (this.pollTimer !== undefined) window.clearInterval(this.pollTimer);
    if (this.vmTimer !== undefined) window.clearInterval(this.vmTimer);
    if (this.statusTimer !== undefined) window.clearInterval(this.statusTimer);
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    this.pollTimer = undefined;
    this.vmTimer = undefined;
    this.statusTimer = undefined;
    this.options.close?.();
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private isBusy(): boolean {
    return this.state.active === true || this.job.active === true;
  }

  private usbDisks(): Disk[] {
    return this.disks.filter((disk) => disk.removable && !disk.root);
  }

  private async refresh(silent = false): Promise<void> {
    if (this.closed || this.loading) return;
    this.loading = true;
    if (!silent) this.statusPillText(this.l("Проверка устройств…", "Reading devices…"));
    const result = await this.api.get<Record<string, unknown>>("/api/service/status");
    if (!result.ok) {
      this.loading = false;
      this.error(this.l("Сервисный helper недоступен", "Service helper is unavailable"));
      return;
    }
    const payload = asRecord(result.value);
    this.status = payload;
    this.disks = parseDisks(asRecord(payload.devices).disks);
    this.state = asRecord(payload.state);
    this.job = asRecord(payload.job);
    this.last = asRecord(payload.last);
    this.busy = this.isBusy();
    if (this.selectedDevice === "" && this.usbDisks().length > 0) {
      this.selectedDevice = this.usbDisks()[0]?.path ?? "";
    }
    if (this.recoveryDevice === "" && this.disks.length > 0) {
      this.recoveryDevice = this.disks[0]?.path ?? "";
    }
    this.loading = false;
    this.render();
  }

  private async poll(): Promise<void> {
    if (this.closed) return;
    const result = await this.api.get<Record<string, unknown>>("/api/service/state");
    if (!result.ok) return;
    const previous = this.isBusy();
    this.state = asRecord(result.value);
    const active = this.state.active === true;
    if (active) {
      this.busy = true;
      this.busySince = 0;
      this.renderProgressOnly();
      return;
    }
    if (previous || this.busy) {
      if (Date.now() / 1000 - this.busySince < 2) return;
      this.busy = false;
      this.busySince = 0;
      const error = asText(this.state.error);
      if (error !== "") {
        this.error(error);
      } else {
        this.notice = this.l("Операция завершена", "Operation finished");
        this.noticeTone = "good";
      }
      await this.refresh(true);
    }
  }

  private statusPillText(text: string): void {
    const node = this.root.querySelector<HTMLElement>("[data-svc-status] span");
    if (node !== null) node.textContent = text;
  }

  private setNotice(message: string, tone: "info" | "good" | "warn" | "bad" = "info"): void {
    this.notice = message;
    this.noticeTone = tone;
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.notice = "";
      this.noticeTimer = undefined;
      this.renderNoticeOnly();
    }, 9000);
    this.renderNoticeOnly();
    this.options.notify?.(message);
  }

  private error(message: string): void {
    this.setNotice(message, "bad");
    this.statusPillText(this.l("Ошибка", "Error"));
  }

  private renderNoticeOnly(): void {
    const node = this.root.querySelector<HTMLElement>(".svc-notice");
    if (node !== null) {
      node.textContent = this.notice;
      node.className = `svc-notice ${this.noticeTone}`;
    }
  }

  private renderProgressOnly(): void {
    const panel = this.root.querySelector<HTMLElement>(".svc-progress-panel");
    if (panel === null) return;
    panel.classList.add("active");
    const phase = panel.querySelector<HTMLElement>("[data-phase]");
    const percentNode = panel.querySelector<HTMLElement>("[data-percent]");
    const bar = panel.querySelector<HTMLElement>("[data-bar]");
    const detail = panel.querySelector<HTMLElement>("[data-detail]");
    if (phase !== null) phase.textContent = asText(this.state.phase) || this.l("Выполняется…", "Running…");
    if (percentNode !== null) percentNode.textContent = `${Math.round(asNumber(this.state.percent))}%`;
    if (bar !== null) bar.style.width = `${Math.max(3, asNumber(this.state.percent))}%`;
    if (detail !== null) {
      const copied = asNumber(this.state.bytes);
      const total = asNumber(this.state.total);
      const recovered = asNumber(this.state.recovered);
      if (recovered > 0) {
        detail.textContent = this.l(`Найдено файлов: ${recovered}`, `Files found: ${recovered}`);
      } else if (total > 0) {
        detail.textContent = `${bytes(copied)} / ${bytes(total)}${asText(this.state.speed) ? ` · ${asText(this.state.speed)}` : ""}`;
      } else {
        detail.textContent = asText(this.state.device) || asText(this.state.destination) || "";
      }
    }
  }

  private setView(view: View): void {
    this.view = view;
    if (view === "log" && this.logLines.length === 0) void this.loadLog();
    if (view === "diagnostics" && this.smart.length === 0) void this.loadSmart();
    if (view === "services" && this.systemdUnits.length === 0) void this.loadServices();
    if (view === "journal") void this.loadJournal();
    if (view === "vms") void this.loadVms();
    if (view === "disks") void this.refresh(true);
    if (view === "storage" && this.storage === null) void this.loadStorage();
    if (view === "network") void this.loadNetwork();
    this.render();
  }

  private render(): void {
    const views: { id: View; ru: string; en: string; icon: string }[] = [
      { id: "overview", ru: "Обзор", en: "Overview", icon: "home" },
      { id: "writer", ru: "Запись флешки", en: "USB writer", icon: "download" },
      { id: "recovery", ru: "Восстановление", en: "Recovery", icon: "search" },
      { id: "diagnostics", ru: "Диагностика", en: "Diagnostics", icon: "monitor" },
      { id: "services", ru: "Службы systemd", en: "systemd services", icon: "settings" },
      { id: "journal", ru: "Журнал systemd", en: "systemd journal", icon: "file" },
      { id: "vms", ru: "Виртуальные машины", en: "Virtual machines", icon: "play" },
      { id: "disks", ru: "Диски и разделы", en: "Disks and partitions", icon: "layers" },
      { id: "storage", ru: "Память", en: "Storage", icon: "grid" },
      { id: "network", ru: "Сеть", en: "Network", icon: "wifi" },
      { id: "log", ru: "Журнал", en: "Log", icon: "file" },
    ];
    const nav = h("nav", { class: "svc-nav" });
    for (const item of views) {
      nav.append(h("button", {
        class: `svc-nav-item ${this.view === item.id ? "active" : ""}`,
        attrs: { type: "button" },
        on: { click: () => this.setView(item.id) },
      }, icon(item.icon, 16), h("span", { class: "svc-nav-label", text: this.l(item.ru, item.en) })));
    }
    const usbCount = this.usbDisks().length;
    const active = this.isBusy();
    const rail = h("aside", { class: "svc-rail" },
      h("div", { class: "svc-brand" },
        h("span", { class: "svc-brand-mark", text: "∞" }),
        h("div", {}, h("b", { text: "InfinityOS" }), h("span", { text: "service" }))),
      h("div", { class: "svc-nav-label", text: this.l("Инструменты", "Tools") }),
      nav,
      h("div", { class: "svc-rail-foot" },
        h("span", { class: "svc-rail-label", text: this.l("Устройства", "Devices") }),
        h("div", { class: "svc-mini-device" },
          h("span", { class: `svc-dot ${usbCount > 0 ? "on" : ""}`.trim() }),
          h("div", {}, h("b", { text: `${usbCount} USB` }), h("span", { text: active ? this.l("идёт операция", "operation running") : this.l("готово к работе", "ready") }))),
        h("span", { class: "svc-rail-backend", text: this.l("helper: infinityos-service", "helper: infinityos-service") })),
    );
    const topbar = h("header", { class: "svc-topbar" },
      h("div", { class: "svc-breadcrumb" }, h("span", { text: "InfinityOS" }), icon("chevronRight", 12), h("b", { text: this.l("Сервисный центр", "Service Center") })),
      h("div", { class: "svc-topbar-actions" },
        h("span", { class: `svc-status-pill ${active ? "warn" : usbCount > 0 ? "good" : "info"}`, attrs: { "data-svc-status": "true" } },
          h("span", { class: `svc-dot ${usbCount > 0 ? "on" : ""}`.trim() }),
          h("span", { text: active ? this.l("Операция", "Busy") : usbCount > 0 ? this.l("USB готов", "USB ready") : this.l("Ожидание", "Idle") })),
        h("button", { class: "svc-icon-button", attrs: { type: "button", title: this.l("Обновить", "Refresh") }, on: { click: () => void this.refresh() } }, icon("refresh", 15)),
      ),
    );
    const title = this.viewTitle();
    const subtitle = this.viewSub();
    const actions = this.viewActions();
    const head = h("header", { class: "svc-view-head" },
      h("div", {}, h("h1", { text: title }), h("p", { text: subtitle })),
      h("div", { class: "svc-view-actions" }, ...actions),
    );
    const notice = h("p", { class: `svc-notice ${this.noticeTone}`, text: this.notice });
    const progress = this.progressPanel();
    const content = h("div", { class: "svc-content" });
    replace(this.root, h("div", { class: "svc-dashboard" }, rail,
      h("main", { class: "svc-main" }, topbar, head, notice, progress, content)));
    switch (this.view) {
      case "overview": this.renderOverview(content); break;
      case "writer": this.renderWriter(content); break;
      case "recovery": this.renderRecovery(content); break;
      case "diagnostics": this.renderDiagnostics(content); break;
      case "services": this.renderServices(content); break;
      case "journal": this.renderJournal(content); break;
      case "vms": this.renderVms(content); break;
      case "disks": this.renderDisks(content); break;
      case "storage": this.renderStorage(content); break;
      case "network": this.renderNetwork(content); break;
      case "log": this.renderLog(content); break;
    }
  }

  private viewTitle(): string {
    const titles: Record<View, [string, string]> = {
      overview: ["Сервисный центр", "Service Center"],
      writer: ["Запись загрузочной флешки", "Bootable USB writer"],
      recovery: ["Восстановление удалённых файлов", "Deleted file recovery"],
      diagnostics: ["Диагностика накопителей", "Drive diagnostics"],
      services: ["Службы systemd", "systemd services"],
      journal: ["Журнал systemd", "systemd journal"],
      vms: ["Виртуальные машины", "Virtual machines"],
      storage: ["Память", "Storage"],
      disks: ["Диски и разделы", "Disks and partitions"],
      network: ["Сеть и скорость интернета", "Network and internet speed"],
      log: ["Журнал сервисных операций", "Service log"],
    };
    return this.l(...titles[this.view]);
  }

  private viewSub(): string {
    const texts: Record<View, [string, string]> = {
      overview: ["Запись ISO, восстановление данных и здоровье диска — в одном месте.", "ISO writing, data recovery and drive health in one place."],
      writer: ["Linux-образ пишется через dd, Windows ISO — в FAT32 с разделением install.wim.", "Linux images use dd; Windows ISOs use FAT32 with install.wim splitting."],
      recovery: ["foremost ищет файлы по сигнатурам и никогда не пишет на исходный диск.", "foremost carves files by signature and never writes to the source disk."],
      diagnostics: ["SMART-статус, температура и наработка часов для физических дисков.", "SMART status, temperature and power-on hours for physical disks."],
      services: ["Список служб, состояние, автозапуск и управление через systemd.", "Unit list, state, autostart and control through systemd."],
      journal: ["Журнал загрузки, фильтры по службе и приоритету, экспорт в файл.", "Boot journal, filters by unit and priority, export to a file."],
      vms: ["QEMU/KVM для Windows и Linux, systemd-vmspawn для образов и Firecracker для Linux-микровиртуалок.", "QEMU/KVM for Windows and Linux, systemd-vmspawn for images and Firecracker for Linux microVMs."],
      disks: ["Разметка, создание и удаление разделов, форматирование в ext4/Btrfs/XFS/FAT32/exFAT/NTFS.", "Partition tables, create/delete partitions and format ext4/Btrfs/XFS/FAT32/exFAT/NTFS."],
      storage: ["Занятое место по категориям: игры, приложения, документы, медиа, кэш и система. Нажмите на категорию, чтобы увидеть объекты и пути.", "Used space by category: games, apps, documents, media, cache and system. Click a category to see items and paths."],
      network: ["Интерфейсы, шлюз, DNS, VPN и встроенный тест скорости через защищённый HTTPS-эндпоинт.", "Interfaces, gateway, DNS, VPN and a built-in speed test over a secure HTTPS endpoint."],
      log: ["История записи, восстановления, проверок и извлечения.", "History of writes, recovery, checks and ejections."],
    };
    return this.l(...texts[this.view]);
  }

  private viewActions(): HTMLElement[] {
    const actions: HTMLElement[] = [];
    if (this.view === "writer") {
      actions.push(this.ghost(this.l("Обновить устройства", "Refresh devices"), () => void this.refresh(), "refresh"));
    } else if (this.view === "recovery") {
      actions.push(this.ghost(this.l("Обновить устройства", "Refresh devices"), () => void this.refresh(), "refresh"));
    } else if (this.view === "diagnostics") {
      actions.push(this.primary(this.l("Проверить SMART", "Check SMART"), () => void this.loadSmart(), "monitor"));
    } else if (this.view === "services") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => void this.loadServices(true), "refresh"));
      actions.push(this.ghost(this.l("daemon-reload", "daemon-reload"), () => void this.systemdAction("", "daemon-reload"), "restart"));
    } else if (this.view === "journal") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => void this.loadJournal(), "refresh"));
      actions.push(this.ghost(this.l("Экспорт", "Export"), () => void this.exportJournal(), "download"));
    } else if (this.view === "vms") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => void this.loadVms(), "refresh"));
    } else if (this.view === "disks") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => void this.refresh(), "refresh"));
    } else if (this.view === "storage") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => void this.loadStorage(true), "refresh"));
    } else if (this.view === "network") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => void this.loadNetwork(), "refresh"));
      actions.push(this.primary(this.l("Тест скорости", "Speed test"), () => void this.runSpeedTest(), "refresh", this.networkBusy));
    } else if (this.view === "log") {
      actions.push(this.ghost(this.l("Обновить", "Refresh"), () => { this.logLines = []; void this.loadLog(); }, "refresh"));
    } else {
      actions.push(this.primary(this.l("Записать флешку", "Write USB"), () => this.setView("writer"), "download"));
      actions.push(this.ghost(this.l("Восстановить файлы", "Recover files"), () => this.setView("recovery"), "search"));
    }
    return actions;
  }

  private primary(label: string, run: () => void, iconName: string, disabled = false): HTMLButtonElement {
    const button = h("button", { class: "svc-primary", attrs: { type: "button" }, on: { click: run } }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
    button.disabled = disabled;
    return button;
  }

  private ghost(label: string, run: () => void, iconName: string, disabled = false): HTMLButtonElement {
    const button = h("button", { class: "svc-ghost", attrs: { type: "button" }, on: { click: run } }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
    button.disabled = disabled;
    return button;
  }

  private danger(label: string, run: () => void, disabled = false): HTMLButtonElement {
    const button = h("button", { class: "svc-danger", attrs: { type: "button" }, on: { click: run } }, icon("trash", 14), h("span", { text: label })) as HTMLButtonElement;
    button.disabled = disabled;
    return button;
  }

  private stat(label: string, value: string, hint: string, tone = ""): HTMLElement {
    return h("article", { class: `svc-stat ${tone}`.trim() },
      h("small", { text: label }), h("b", { text: value }), h("span", { text: hint }));
  }

  private card(title: string, subtitle: string, children: (HTMLElement | null)[], actions: HTMLElement[] = []): HTMLElement {
    return h("section", { class: "svc-card" },
      h("div", { class: "svc-card-head" },
        h("div", {}, h("h3", { text: title }), h("p", { text: subtitle })),
        actions.length ? h("div", { class: "svc-card-actions" }, ...actions) : null),
      ...children);
  }

  private progressPanel(): HTMLElement {
    const panel = h("section", { class: "svc-progress-panel" },
      h("div", { class: "svc-progress-head" },
        h("div", {}, h("b", { text: asText(this.state.phase) || this.l("Операция", "Operation"), attrs: { "data-phase": "true" } }),
          h("span", { text: asText(this.state.device) || asText(this.state.destination) || "", attrs: { "data-detail": "true" } })),
        h("div", { class: "svc-progress-right" },
          h("b", { text: `${Math.round(asNumber(this.state.percent))}%`, attrs: { "data-percent": "true" } }),
          this.ghost(this.l("Отменить", "Cancel"), () => void this.cancel(), "stop"))),
      h("div", { class: "svc-progress-track" }, h("span", { attrs: { "data-bar": "true", style: `width:${Math.max(3, asNumber(this.state.percent))}%` } })),
    );
    if (this.isBusy()) panel.classList.add("active");
    return panel;
  }

  private renderOverview(content: HTMLElement): void {
    const usb = this.usbDisks();
    const lastWrite = asRecord(asRecord(this.last.write).result);
    const lastRecover = asRecord(asRecord(this.last.recover).result);
    const lastTime = asNumber(asRecord(this.last.write).time) || asNumber(asRecord(this.last.recover).time);
    const recovered = asNumber(lastRecover.files);
    const smartHealthy = this.smart.filter((disk) => disk.health === "passed").length;
    const hero = h("section", { class: "svc-hero" },
      h("div", { class: "svc-hero-copy" },
        h("span", { class: "svc-hero-badge" }, icon("shield", 13), h("span", { text: this.l("Безопасные операции", "Safe operations") })),
        h("h2", { text: this.l("Записывайте, восстанавливайте, проверяйте.", "Write, recover, verify.") }),
        h("p", { text: this.l("Один центр для загрузочных флешек, восстановления файлов и здоровья дисков. Все опасные действия подтверждаются и проверяют устройство.", "One place for bootable USB drives, file recovery and drive health. Destructive actions are confirmed and device-checked.") }),
        h("div", { class: "svc-hero-actions" },
          this.primary(this.l("Записать флешку", "Write USB"), () => this.setView("writer"), "download"),
          this.ghost(this.l("Восстановить файлы", "Recover files"), () => this.setView("recovery"), "search"),
          this.ghost(this.l("Проверить диск", "Check drive"), () => this.setView("diagnostics"), "monitor"))),
      h("div", { class: "svc-hero-icon" }, icon("terminal", 38)));
    const stats = h("div", { class: "svc-stats" },
      this.stat(this.l("USB-устройства", "USB devices"), String(usb.length), usb.length ? this.l("готовы к записи", "ready to write") : this.l("не найдены", "none found"), usb.length ? "green" : "warn"),
      this.stat(this.l("Последняя операция", "Last operation"), lastTime ? formatDate(lastTime) : "—", lastWrite.ok === true ? this.l("запись", "write") : lastRecover.ok === true ? this.l("восстановление", "recovery") : this.l("ещё не было", "none yet")),
      this.stat(this.l("Восстановлено", "Recovered"), String(recovered), this.l("файлов за последний запуск", "files in the last run"), recovered > 0 ? "violet" : ""),
      this.stat("SMART", this.smart.length === 0 ? "—" : `${smartHealthy}/${this.smart.length}`, this.smart.length === 0 ? this.l("не проверено", "not checked") : this.l("дисков в норме", "drives healthy"), this.smart.length === 0 ? "" : smartHealthy === this.smart.length ? "green" : "warn"));
    const actions = h("div", { class: "svc-action-grid" },
      this.actionCard("download", this.l("Записать ISO", "Write ISO"), this.l("Linux и Windows, USB целиком", "Linux and Windows, whole USB"), "green", () => this.setView("writer")),
      this.actionCard("search", this.l("Вернуть файлы", "Recover files"), this.l("foremost, 100+ форматов", "foremost, 100+ formats"), "violet", () => this.setView("recovery")),
      this.actionCard("monitor", this.l("Здоровье диска", "Drive health"), this.l("SMART, температура, часы", "SMART, temperature, hours"), "cyan", () => this.setView("diagnostics")),
      this.actionCard("terminal", this.l("Мини-утилиты", "Mini utilities"), this.l("Загрузка, сеть, порты, очистка, OCR", "Boot, network, ports, cleanup, OCR"), "cyan", () => this.options.openTools?.("system")),
      this.actionCard("terminal", this.l("Журнал", "Log"), this.l("что и когда делал сервис", "what the service did"), "amber", () => this.setView("log")));
    const devices = h("section", { class: "svc-card" },
      h("div", { class: "svc-card-head" }, h("div", {}, h("h3", { text: this.l("USB-накопители", "USB drives") }), h("p", { text: this.l("Запись разрешена только на съёмные USB-диски", "Writing is allowed only to removable USB drives") }))),
      usb.length === 0
        ? h("div", { class: "svc-empty" }, icon("download", 24), h("b", { text: this.l("USB-устройства не найдены", "No USB devices found") }), h("span", { text: this.l("Подключите флешку и обновите список.", "Connect a drive and refresh.") }))
        : h("div", { class: "svc-device-list" }, ...usb.map((disk) => this.deviceRow(disk))));
    const lastCard = h("section", { class: "svc-card" },
      h("div", { class: "svc-card-head" }, h("div", {}, h("h3", { text: this.l("Последний результат", "Last result") }), h("p", { text: formatDate(lastTime) }))),
      lastRecover.destination
        ? h("div", { class: "svc-result" }, icon("check", 16), h("div", {}, h("b", { text: this.l(`Восстановлено ${asNumber(lastRecover.files)} файлов`, `${asNumber(lastRecover.files)} files recovered`) }), h("span", { text: asText(lastRecover.destination) })))
        : lastWrite.device
          ? h("div", { class: "svc-result" }, icon("check", 16), h("div", {}, h("b", { text: this.l("Образ записан", "Image written") }), h("span", { text: `${asText(lastWrite.mode)} · ${asText(lastWrite.device)}` })))
          : h("div", { class: "svc-empty small", text: this.l("Здесь появится результат последней операции.", "The last operation result will appear here.") }));
    replace(content, hero, stats, actions, h("div", { class: "svc-overview-grid" }, devices, lastCard));
  }

  private actionCard(iconName: string, title: string, subtitle: string, tone: string, run: () => void): HTMLElement {
    return h("button", { class: `svc-action-card ${tone}`, attrs: { type: "button" }, on: { click: run } },
      h("span", { class: "svc-action-icon" }, icon(iconName, 20)),
      h("div", {}, h("b", { text: title }), h("span", { text: subtitle })),
      icon("chevronRight", 13));
  }

  private deviceRow(disk: Disk): HTMLElement {
    return h("div", { class: "svc-device-row" },
      h("span", { class: "svc-device-icon" }, icon("download", 16)),
      h("div", { class: "svc-device-copy" },
        h("b", { text: disk.model || disk.name }),
        h("span", { text: `${disk.path} · ${bytes(disk.size)}${disk.serial ? ` · ${disk.serial}` : ""}` })),
      h("span", { class: `svc-badge ${disk.rm || disk.tran === "usb" ? "good" : ""}`.trim(), text: disk.tran || (disk.rm ? "USB" : "disk") }),
      h("button", { class: "svc-text-button", attrs: { type: "button" }, on: { click: () => { this.selectedDevice = disk.path; this.setView("writer"); } } }, h("span", { text: this.l("Выбрать", "Select") }), icon("chevronRight", 11)));
  }

  private renderWriter(content: HTMLElement): void {
    const usb = this.usbDisks();
    const deviceSelect = h("select", { class: "svc-input" }) as HTMLSelectElement;
    deviceSelect.append(h("option", { attrs: { value: "" }, text: usb.length ? this.l("Выберите устройство", "Select a device") : this.l("USB не найдены", "No USB found") }));
    for (const disk of usb) {
      deviceSelect.append(h("option", { attrs: { value: disk.path, ...(disk.path === this.selectedDevice ? { selected: "selected" } : {}) }, text: `${disk.model || disk.name} · ${bytes(disk.size)} · ${disk.path}` }));
    }
    deviceSelect.value = this.selectedDevice;
    deviceSelect.addEventListener("change", () => { this.selectedDevice = deviceSelect.value; this.syncWriterButton(); });
    const chosen = usb.find((disk) => disk.path === this.selectedDevice);
    const imageInput = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "/home/infinity/Downloads/linux.iso", value: this.image, spellcheck: "false" } }) as HTMLInputElement;
    imageInput.addEventListener("input", () => { this.image = imageInput.value; this.syncWriterButton(); });
    const modeSelect = h("select", { class: "svc-input" }) as HTMLSelectElement;
    modeSelect.append(
      h("option", { attrs: { value: "raw", ...(this.mode === "raw" ? { selected: "selected" } : {}) }, text: this.l("Linux / образ (raw)", "Linux / image (raw)") }),
      h("option", { attrs: { value: "windows", ...(this.mode === "windows" ? { selected: "selected" } : {}) }, text: this.l("Windows ISO (FAT32, UEFI)", "Windows ISO (FAT32, UEFI)") }),
    );
    modeSelect.addEventListener("change", () => { this.mode = modeSelect.value === "windows" ? "windows" : "raw"; });
    const checksum = asRecord(asRecord(this.last.checksum).result);
    const writeButton = this.primary(this.l("Записать образ", "Write image"), () => void this.write(), "download",
      this.isBusy() || !this.selectedDevice || this.image.trim() === "");
    writeButton.classList.add("svc-write-button");
    const deviceCard = this.card(this.l("Устройство", "Device"), this.l("Будет полностью перезаписано", "It will be fully overwritten"), [
      h("div", { class: "svc-form-row" }, deviceSelect,
        this.ghost(this.l("Обновить", "Refresh"), () => void this.refresh(), "refresh")),
      chosen
        ? h("div", { class: "svc-device-summary" },
            h("span", { class: "svc-device-icon" }, icon("download", 18)),
            h("div", {}, h("b", { text: chosen.model || chosen.name }), h("span", { text: `${chosen.path} · ${bytes(chosen.size)}${chosen.ro ? this.l(" · только чтение", " · read-only") : ""}` })))
        : h("div", { class: "svc-empty small", text: this.l("Подключите USB-накопитель.", "Connect a USB drive.") }),
      h("p", { class: "svc-hint", text: this.l("Будут удалены все разделы и данные на выбранной флешке. Системный диск заблокирован helper-ом.", "All partitions and data on the selected drive will be erased. The live system disk is blocked by the helper.") }),
    ]);
    const checksumButton = this.ghost(this.l("SHA256", "SHA256"), () => void this.checksum(), "check", this.image.trim() === "");
    checksumButton.classList.add("svc-checksum-button");
    const imageCard = this.card(this.l("Образ", "Image"), this.l("ISO, IMG, RAW или DD", "ISO, IMG, RAW or DD"), [
      h("div", { class: "svc-form-row" }, imageInput,
        this.ghost(this.l("Обзор", "Browse"), () => void this.browseImage(), "folder")),
      h("div", { class: "svc-form-row" }, modeSelect, checksumButton),
      checksum.sha256
        ? h("div", { class: "svc-checksum" }, h("b", { text: "SHA256" }), h("code", { text: asText(checksum.sha256) }))
        : null,
      h("div", { class: "svc-warning" }, icon("warning", 15), h("span", { text: this.l("Windows ISO копируется в FAT32: install.wim больше 3,8 ГБ автоматически разделяется на install.swm. Загрузка — UEFI.", "Windows ISO is copied to FAT32: install.wim over 3.8 GB is split into install.swm automatically. Boot mode: UEFI.") })),
      h("div", { class: "svc-actions-row" }, writeButton),
    ]);
    const result = asRecord(asRecord(this.last.write).result);
    const wrote = asText(this.state.action) === "write" && this.state.done === true;
    const resultCard = result.ok === true || wrote
      ? this.card(this.l("Готово", "Done"), this.l("Можно безопасно извлечь устройство", "The drive can be safely ejected"), [
          h("div", { class: "svc-result success" }, icon("check", 16), h("div", {}, h("b", { text: asText(result.mode) === "windows" ? this.l("Windows ISO записан", "Windows ISO written") : this.l("Образ записан", "Image written") }), h("span", { text: asText(result.device) || this.selectedDevice }))),
          h("div", { class: "svc-actions-row" },
            this.ghost(this.l("Извлечь USB", "Eject USB"), () => void this.eject(), "download", !this.selectedDevice),
            this.ghost(this.l("Записать ещё", "Write another"), () => { this.image = ""; this.render(); }, "refresh")),
        ])
      : null;
    replace(content, h("div", { class: "svc-writer-grid" }, deviceCard, imageCard), resultCard);
  }

  private renderRecovery(content: HTMLElement): void {
    const sourceSelect = h("select", { class: "svc-input" }) as HTMLSelectElement;
    sourceSelect.append(h("option", { attrs: { value: "" }, text: this.l("Выберите диск или раздел", "Select a disk or partition") }));
    for (const disk of this.disks) {
      sourceSelect.append(h("option", { attrs: { value: disk.path, ...(disk.path === this.recoveryDevice ? { selected: "selected" } : {}) }, text: `${disk.model || disk.name} · ${bytes(disk.size)} · ${disk.path}${disk.root ? this.l(" · системный", " · system") : ""}` }));
      for (const part of disk.parts) {
        sourceSelect.append(h("option", { attrs: { value: part.path, ...(part.path === this.recoveryDevice ? { selected: "selected" } : {}) }, text: `  ${part.path} · ${bytes(part.size)} · ${part.fstype || part.label || part.type}` }));
      }
    }
    sourceSelect.value = this.recoveryDevice;
    sourceSelect.addEventListener("change", () => { this.recoveryDevice = sourceSelect.value; });
    const destInput = h("input", { class: "svc-input", attrs: { type: "text", value: this.destination, spellcheck: "false" } }) as HTMLInputElement;
    destInput.addEventListener("input", () => { this.destination = destInput.value; });
    const lastRecover = asRecord(asRecord(this.last.recover).result);
    const result = lastRecover.ok === true
      ? this.card(this.l("Найдено", "Found"), asText(lastRecover.destination), [
          h("div", { class: "svc-result success" }, icon("check", 16), h("div", {}, h("b", { text: this.l(`${asNumber(lastRecover.files)} файлов`, `${asNumber(lastRecover.files)} files`) }), h("span", { text: `${bytes(asNumber(lastRecover.bytes))} · ${asText(lastRecover.destination)}` }))),
        ])
      : null;
    replace(content,
      h("div", { class: "svc-recovery-grid" },
        this.card(this.l("Что восстанавливаем", "Source"), this.l("Поиск по сигнатурам, без записи на источник", "Signature search, source is read-only"), [
          h("div", { class: "svc-form-row" }, sourceSelect),
          h("p", { class: "svc-hint", text: this.l("Можно выбрать раздел или весь диск. Не выбирайте системный диск, если он активно используется.", "You can choose a partition or a whole disk. Avoid the live system disk.") }),
          h("div", { class: "svc-actions-row" },
            this.primary(this.l("Начать восстановление", "Start recovery"), () => void this.recover(), "search",
              this.isBusy() || !this.recoveryDevice || this.destination.trim() === "")),
        ]),
        this.card(this.l("Куда сохранять", "Destination"), this.l("Файлы появятся в подпапке recovered-*", "Files go into a recovered-* subfolder"), [
          h("div", { class: "svc-form-row" }, destInput,
            this.ghost(this.l("Обзор", "Browse"), () => void this.browseFolder(), "folder")),
          h("div", { class: "svc-warning" }, icon("info", 15), h("span", { text: this.l("Не сохраняйте восстановленные файлы на тот же диск, с которого идёт восстановление. Нужно свободное место.", "Do not save recovered files to the same drive you are recovering from. Free space is required.") })),
          h("div", { class: "svc-actions-row" },
            this.ghost(this.l("Открыть папку", "Open folder"), () => void this.openFolder(), "folder", !lastRecover.destination)),
        ]),
      ),
      result,
    );
  }

  private async loadVms(silent = false): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>("/api/vm/status");
    if (!result.ok) {
      if (!silent) this.setNotice(result.error, "bad");
      return;
    }
    this.vmStatus = asRecord(result.value);
    const vms = asArray(this.vmStatus.vms).map(asRecord);
    if (this.vmSelected === "" && vms.length > 0) this.vmSelected = asText(vms[0]?.name ?? "");
    if (this.view === "vms") this.render();
  }

  private async pickFile(filter: string): Promise<string> {
    try {
      const output = await this.options.run([
        "zenity", "--file-selection", `--file-filter=${filter}`,
        "--title=InfinityOS: выберите файл",
      ]);
      const path = output.trim().split("\n").pop() || "";
      return path.startsWith("/") ? path : "";
    } catch {
      return "";
    }
  }

  private renderVms(content: HTMLElement): void {
    const payload = this.vmStatus;
    const vms = asArray(payload.vms).map(asRecord);
    const tools = asRecord(payload.tools);
    const kvm = payload.kvm === true;
    const qemuName = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "windows-11 или linux-test" } }) as HTMLInputElement;
    const qemuIso = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "/home/infinity/Downloads/windows.iso" } }) as HTMLInputElement;
    const qemuDisk = h("input", { class: "svc-input", attrs: { type: "number", min: "0", value: "32" } }) as HTMLInputElement;
    const qemuRam = h("input", { class: "svc-input", attrs: { type: "number", min: "512", value: "4096" } }) as HTMLInputElement;
    const qemuCpus = h("input", { class: "svc-input", attrs: { type: "number", min: "1", value: "2" } }) as HTMLInputElement;
    const qemuUefi = h("input", { attrs: { type: "checkbox", ...(this.vmUefi ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    const qemuTpm = h("input", { attrs: { type: "checkbox", ...(this.vmTpm ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    const qemuDisplay = h("select", { class: "svc-input" }) as HTMLSelectElement;
    for (const value of ["gtk", "none"]) qemuDisplay.append(h("option", { attrs: { value }, text: value === "gtk" ? this.l("Окно QEMU", "QEMU window") : this.l("Только журнал", "Log only") }));
    const createQemu = (start: boolean): void => void this.createVm({
      type: "qemu", name: qemuName.value, iso: qemuIso.value,
      disk_gb: Number(qemuDisk.value), ram_mb: Number(qemuRam.value),
      cpus: Number(qemuCpus.value), uefi: qemuUefi.checked,
      tpm: qemuTpm.checked, display: qemuDisplay.value,
    }, start);
    const qemuCard = this.card("QEMU / KVM", this.l("Windows, Linux, BSD; UEFI, TPM, ISO-установка", "Windows, Linux, BSD; UEFI, TPM, ISO install"), [
      h("div", { class: "svc-form-row" }, qemuName, this.ghost(this.l("ISO", "ISO"), () => void this.pickFile("ISO | *.iso *.img").then((p) => { if (p !== "") qemuIso.value = p; }), "folder")),
      h("div", { class: "svc-form-row" }, qemuIso),
      h("div", { class: "svc-form-row" }, qemuDisk, qemuRam, qemuCpus),
      h("div", { class: "svc-check-row" }, qemuUefi, h("span", { text: "UEFI" }), qemuTpm, h("span", { text: "TPM" }), qemuDisplay),
      h("div", { class: "svc-actions-row" },
        this.primary(this.l("Создать", "Create"), () => createQemu(false), "plus"),
        this.primary(this.l("Создать и запустить", "Create and start"), () => createQemu(true), "play")),
      h("p", { class: "svc-hint", text: this.l("Для Windows 11 включите UEFI и TPM. Диск создаётся в ~/VMs/<имя>/.", "For Windows 11 enable UEFI and TPM. The disk is created in ~/VMs/<name>/.") }),
    ]);
    const fcName = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "linux-micro" } }) as HTMLInputElement;
    const fcKernel = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "/path/vmlinux" } }) as HTMLInputElement;
    const fcRootfs = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "/path/rootfs.ext4" } }) as HTMLInputElement;
    const fcRam = h("input", { class: "svc-input", attrs: { type: "number", min: "128", value: "1024" } }) as HTMLInputElement;
    const fcCpus = h("input", { class: "svc-input", attrs: { type: "number", min: "1", value: "1" } }) as HTMLInputElement;
    const createFc = (start: boolean): void => void this.createVm({
      type: "firecracker", name: fcName.value, kernel: fcKernel.value,
      rootfs: fcRootfs.value, ram_mb: Number(fcRam.value), cpus: Number(fcCpus.value),
    }, start);
    const fcCard = this.card("Firecracker", this.l("Лёгкие Linux-микровиртуалки, serial-консоль", "Lightweight Linux microVMs, serial console"), [
      h("div", { class: "svc-form-row" }, fcName),
      h("div", { class: "svc-form-row" }, fcKernel, this.ghost(this.l("vmlinux", "vmlinux"), () => void this.pickFile("vmlinux | *").then((p) => { if (p !== "") fcKernel.value = p; }), "folder")),
      h("div", { class: "svc-form-row" }, fcRootfs, this.ghost(this.l("rootfs", "rootfs"), () => void this.pickFile("rootfs | *.ext4 *.img").then((p) => { if (p !== "") fcRootfs.value = p; }), "folder")),
      h("div", { class: "svc-form-row" }, fcRam, fcCpus,
        this.primary(this.l("Создать", "Create"), () => createFc(false), "plus"),
        this.primary(this.l("Создать и запустить", "Create and start"), () => createFc(true), "play")),
      h("p", { class: "svc-hint", text: this.l("Нужен несжатый vmlinux и ext4 rootfs. Firecracker не поддерживает Windows и обычный PCI.", "Requires an uncompressed vmlinux and ext4 rootfs. Firecracker does not support Windows or general PCI.") }),
    ]);
    const sdName = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "linux-image" } }) as HTMLInputElement;
    const sdImage = h("input", { class: "svc-input", attrs: { type: "text", placeholder: "/path/disk.raw" } }) as HTMLInputElement;
    const sdRam = h("input", { class: "svc-input", attrs: { type: "number", min: "512", value: "2048" } }) as HTMLInputElement;
    const sdCpus = h("input", { class: "svc-input", attrs: { type: "number", min: "1", value: "2" } }) as HTMLInputElement;
    const sdCard = this.card("systemd-vmspawn", this.l("Существующий Linux-образ, журнал/консоль", "Existing Linux image, log/console"), [
      h("div", { class: "svc-form-row" }, sdName),
      h("div", { class: "svc-form-row" }, sdImage, this.ghost(this.l("Образ", "Image"), () => void this.pickFile("image | *.raw *.img *.qcow2").then((p) => { if (p !== "") sdImage.value = p; }), "folder")),
      h("div", { class: "svc-form-row" }, sdRam, sdCpus,
        this.primary(this.l("Создать", "Create"), () => void this.createVm({ type: "systemd", name: sdName.value, image: sdImage.value, ram_mb: Number(sdRam.value), cpus: Number(sdCpus.value) }, false), "plus"),
        this.primary(this.l("Создать и запустить", "Create and start"), () => void this.createVm({ type: "systemd", name: sdName.value, image: sdImage.value, ram_mb: Number(sdRam.value), cpus: Number(sdCpus.value) }, true), "play")),
    ]);
    const vmRows = vms.map((vm) => {
      const name = asText(vm.name);
      const running = vm.running === true;
      return h("div", { class: `svc-vm-card ${running ? "on" : ""}`.trim() },
        h("div", { class: "svc-vm-head" },
          h("span", { class: "svc-service-icon" }, icon(vm.type === "firecracker" ? "play" : "monitor", 16)),
          h("div", { class: "svc-vm-copy" }, h("b", { text: name }), h("span", { text: `${asText(vm.type)} · ${asNumber(vm.ram_mb)} МБ · ${asNumber(vm.cpus)} CPU` })),
          h("span", { class: `svc-badge ${running ? "good" : ""}`.trim(), text: running ? this.l("работает", "running") : this.l("остановлена", "stopped") })),
        h("div", { class: "svc-actions-row" },
          running
            ? this.ghost(this.l("Остановить", "Stop"), () => void this.vmAction("stop", name), "pause")
            : this.primary(this.l("Запустить", "Start"), () => void this.vmAction("start", name), "play"),
          this.ghost(this.l("Журнал", "Log"), () => void this.loadVmLog(name), "file"),
          this.ghost(this.l("Клон", "Clone"), () => void this.vmClone(name), "clipboard"),
          this.ghost(this.l("Снимок", "Snapshot"), () => void this.vmSnapshot(name), "layers"),
          this.ghost(this.l("Восстановить", "Restore"), () => void this.vmRestore(name), "restart"),
          this.ghost(this.l("Порты", "Ports"), () => void this.vmPorts(name, vm), "globe"),
          this.ghost(this.l("Изменить", "Edit"), () => void this.vmEdit(name, vm), "settings"),
          this.ghost(this.l("Общие папки", "Shared folders"), () => void this.vmShared(name, vm), "folder"),
          this.ghost(this.l("Удалить", "Delete"), () => void this.vmDelete(name), "trash")),
        this.vmSelected === name && this.vmLogs.length > 0
          ? h("pre", { class: "svc-vm-log", text: this.vmLogs.join("\n") })
          : null);
    });
    replace(content,
      h("div", { class: "svc-writer-grid" }, qemuCard, h("div", { class: "svc-stack" }, fcCard, sdCard)),
      h("div", { class: "svc-section-head" },
        h("div", {}, h("h2", { text: this.l("Виртуальные машины", "Virtual machines") }), h("p", { text: `${vms.length} ${this.l("всего", "total")} · KVM ${kvm ? "ON" : "OFF"} · QEMU ${tools.qemu === true ? "✓" : "—"} · Firecracker ${tools.firecracker === true ? "✓" : "—"}` })),
        this.ghost(this.l("Обновить", "Refresh"), () => void this.loadVms(), "refresh")),
      vmRows.length === 0 ? h("div", { class: "svc-empty" }, icon("monitor", 24), h("b", { text: this.l("ВМ пока нет", "No VMs yet") })) : h("div", { class: "svc-vm-grid" }, ...vmRows));
  }

  private async createVm(payload: Record<string, unknown>, start: boolean): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/vm/create", payload);
    if (!result.ok) { this.setNotice(result.error, "bad"); return; }
    const name = asText(asRecord(asRecord(result.value).vm).name) || asText(payload.name);
    this.setNotice(this.l(`ВМ ${name} создана`, `VM ${name} created`), "good");
    await this.loadVms();
    if (start && name !== "") await this.vmAction("start", name);
  }

  private async vmAction(action: string, name: string): Promise<void> {
    if (action === "delete") { await this.vmDelete(name); return; }
    const result = await this.api.post<Record<string, unknown>>(`/api/vm/${action}`, { name });
    if (!result.ok) { this.setNotice(result.error, "bad"); return; }
    this.setNotice(this.l(`ВМ ${name}: ${action}`, `VM ${name}: ${action}`), "good");
    await this.loadVms();
    if (action === "start") await this.loadVmLog(name);
  }

  private async vmDelete(name: string): Promise<void> {
    const confirmed = await this.confirm(this.l("Удалить ВМ?", "Delete VM?"), name);
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/vm/delete", { name });
    if (!result.ok) { this.setNotice(result.error, "bad"); return; }
    this.vmSelected = "";
    this.vmLogs = [];
    await this.loadVms();
  }

  private async loadVmLog(name: string): Promise<void> {
    this.vmSelected = name;
    const result = await this.api.get<Record<string, unknown>>(`/api/vm/log?name=${encodeURIComponent(name)}`);
    if (result.ok) this.vmLogs = asArray(asRecord(result.value).lines).map(asText);
    else this.vmLogs = [result.error];
    if (this.view === "vms") this.render();
  }

  private async vmClone(name: string): Promise<void> {
    const newName = window.prompt(this.l("Имя клона", "Clone name"), `${name}-copy`);
    if (newName === null || newName.trim() === "") return;
    const result = await this.api.post<Record<string, unknown>>("/api/vm/clone", { name, new_name: newName.trim() });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    this.setNotice(this.l("Клон создан", "Clone created"), "good");
    await this.loadVms();
  }

  private async vmSnapshot(name: string): Promise<void> {
    const tag = window.prompt(this.l("Имя снимка", "Snapshot name"), `snap-${new Date().toISOString().slice(0, 10)}`);
    if (tag === null || tag.trim() === "") return;
    const result = await this.api.post<Record<string, unknown>>("/api/vm/snapshot", { name, action: "create", snapshot: tag.trim() });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || this.l("Снимок не создан", "Snapshot failed"));
      return;
    }
    this.setNotice(`${this.l("Снимок создан", "Snapshot created")}: ${tag.trim()}`, "good");
    this.vmSelected = name;
    this.vmLogs = asText(payload.output).split(/\r?\n/).filter(Boolean);
    this.render();
  }

  private async vmRestore(name: string): Promise<void> {
    const tag = window.prompt(this.l("Какой снимок восстановить?", "Which snapshot should be restored?"));
    if (tag === null || tag.trim() === "") return;
    const confirmed = await this.confirm(
      this.l("Восстановить снимок?", "Restore snapshot?"),
      `${name} → ${tag.trim()}. ${this.l("Несохранённые данные в ВМ будут потеряны.", "Unsaved data in the VM will be lost.")}`,
    );
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/vm/snapshot", { name, action: "apply", snapshot: tag.trim() });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || this.l("Снимок не восстановлен", "Snapshot restore failed"));
      return;
    }
    this.setNotice(this.l("Снимок восстановлен. Запустите ВМ.", "Snapshot restored. Start the VM."), "good");
    await this.loadVms();
  }

  private async vmPorts(name: string, vm: Record<string, unknown>): Promise<void> {
    const current = asArray(vm.port_forwards).map((row) => {
      const item = asRecord(row);
      return `${asNumber(item.host)}:${asNumber(item.guest)}:${asText(item.protocol) || "tcp"}`;
    }).join(", ");
    const value = window.prompt(
      this.l("Проброс портов: host:guest[:tcp]", "Port forwards: host:guest[:tcp]"),
      current,
    );
    if (value === null) return;
    const forwards = value.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
      const [host, guest, protocol] = part.split(":");
      return { host: Number(host), guest: Number(guest), protocol: protocol || "tcp" };
    });
    const result = await this.api.post<Record<string, unknown>>("/api/vm/forwards", { name, forwards });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || this.l("Порты не сохранены", "Port forwards were not saved"));
      return;
    }
    this.setNotice(
      asBool(payload.restart_required)
        ? this.l("Сохранено. Перезапустите ВМ, чтобы применить.", "Saved. Restart the VM to apply.")
        : this.l("Порт-форвардинг сохранён", "Port forwarding saved"),
      "good",
    );
    await this.loadVms();
  }

  private async vmEdit(name: string, vm: Record<string, unknown>): Promise<void> {
    const ram = window.prompt(this.l("RAM, МБ", "RAM, MB"), String(asNumber(vm.ram_mb) || 2048));
    if (ram === null) return;
    const cpus = window.prompt(this.l("Количество CPU", "CPU count"), String(asNumber(vm.cpus) || 2));
    if (cpus === null) return;
    const display = window.prompt(
      this.l("Дисплей: gtk или none", "Display: gtk or none"),
      asText(vm.display) || "gtk",
    );
    if (display === null) return;
    const result = await this.api.post<Record<string, unknown>>("/api/vm/update", {
      name,
      ram_mb: Number(ram),
      cpus: Number(cpus),
      display: display.trim(),
    });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || this.l("ВМ не изменена", "VM was not updated"));
      return;
    }
    this.setNotice(
      asBool(payload.restart_required)
        ? this.l("Сохранено. Перезапустите ВМ.", "Saved. Restart the VM.")
        : this.l("ВМ изменена", "VM updated"),
      "good",
    );
    await this.loadVms();
  }

  private async vmShared(name: string, vm: Record<string, unknown>): Promise<void> {
    const current = asArray(vm.shared_folders).map((row) => {
      const item = asRecord(row);
      return `${asText(item.path)}:${asText(item.tag)}${item.readonly === false ? ":rw" : ""}`;
    }).join(", ");
    const value = window.prompt(
      this.l(
        "Общие папки: path:tag[:rw], через запятую. Linux: mount -t 9p -o trans=virtio TAG /mnt",
        "Shared folders: path:tag[:rw], comma-separated. Linux: mount -t 9p -o trans=virtio TAG /mnt",
      ),
      current,
    );
    if (value === null) return;
    const shared = value.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
      const pieces = part.split(":");
      const readonly = pieces[2] !== "rw";
      return {
        path: pieces[0] ?? "",
        tag: pieces[1] ?? "",
        readonly,
      };
    });
    const result = await this.api.post<Record<string, unknown>>("/api/vm/update", {
      name,
      shared_folders: shared,
    });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || this.l("Общие папки не сохранены", "Shared folders were not saved"));
      return;
    }
    this.setNotice(
      asBool(payload.restart_required)
        ? this.l("Сохранено. Перезапустите ВМ для 9p.", "Saved. Restart the VM for 9p.")
        : this.l("Общие папки сохранены", "Shared folders saved"),
      "good",
    );
    await this.loadVms();
  }

  private renderDisks(content: HTMLElement): void {
    const disks = this.disks.filter((disk) => !disk.root && !disk.name.startsWith("loop"));
    if (this.diskDevice === "" && disks.length > 0) {
      this.diskDevice = disks[0]?.path ?? "";
      this.diskPartition = disks[0]?.parts[0]?.path ?? "";
    }
    const selected = disks.find((disk) => disk.path === this.diskDevice) || null;
    const diskSelect = h("select", { class: "svc-input" }) as HTMLSelectElement;
    diskSelect.append(h("option", { attrs: { value: "" }, text: this.l("Выберите диск", "Select a disk") }));
    for (const disk of disks) diskSelect.append(h("option", { attrs: { value: disk.path, ...(disk.path === this.diskDevice ? { selected: "selected" } : {}) }, text: `${disk.model || disk.name} · ${bytes(disk.size)} · ${disk.path}` }));
    diskSelect.value = this.diskDevice;
    diskSelect.addEventListener("change", () => { this.diskDevice = diskSelect.value; this.diskPartition = ""; this.render(); });
    const partSelect = h("select", { class: "svc-input" }) as HTMLSelectElement;
    partSelect.append(h("option", { attrs: { value: "" }, text: this.l("Выберите раздел", "Select a partition") }));
    for (const part of selected?.parts || []) partSelect.append(h("option", { attrs: { value: part.path, ...(part.path === this.diskPartition ? { selected: "selected" } : {}) }, text: `${part.path} · ${bytes(part.size)} · ${part.fstype || "—"}` }));
    partSelect.value = this.diskPartition;
    partSelect.addEventListener("change", () => { this.diskPartition = partSelect.value; });
    const table = h("select", { class: "svc-input" }) as HTMLSelectElement;
    for (const value of ["gpt", "msdos"]) table.append(h("option", { attrs: { value, ...(this.diskTable === value ? { selected: "selected" } : {}) }, text: value.toUpperCase() }));
    table.addEventListener("change", () => { this.diskTable = table.value; });
    const fs = h("select", { class: "svc-input" }) as HTMLSelectElement;
    for (const value of ["ext4", "btrfs", "xfs", "vfat", "exfat", "ntfs"]) fs.append(h("option", { attrs: { value, ...(this.diskFs === value ? { selected: "selected" } : {}) }, text: value }));
    fs.addEventListener("change", () => { this.diskFs = fs.value; });
    const label = h("input", { class: "svc-input", attrs: { type: "text", placeholder: this.l("Метка", "Label"), value: this.diskLabel } }) as HTMLInputElement;
    label.addEventListener("input", () => { this.diskLabel = label.value; });
    const parts = selected ? h("div", { class: "svc-disk-parts" }, ...selected.parts.map((part) =>
      h("div", { class: "svc-disk-row" },
        h("span", { class: "svc-disk-name", text: part.path }),
        h("span", { text: `${bytes(part.size)} · ${part.fstype || this.l("без ФС", "no FS")}` }),
        h("span", { class: "svc-badge", text: part.mountpoints.length ? this.l("смонтирован", "mounted") : this.l("свободен", "free") })))) : null;
    const diskCard = this.card(this.l("Диск", "Disk"), this.l("Изменения затронут только выбранный диск", "Changes apply only to the selected disk"), [
      h("div", { class: "svc-form-row" }, diskSelect),
      selected ? h("div", { class: "svc-device-summary" }, h("span", { class: "svc-device-icon" }, icon("layers", 18)), h("div", {}, h("b", { text: selected.model || selected.name }), h("span", { text: `${selected.path} · ${bytes(selected.size)} · ${selected.parts.length} разделов` }))) : h("div", { class: "svc-empty small", text: this.l("Диски не найдены", "No disks found") }),
      parts,
      h("div", { class: "svc-form-row" }, table, this.ghost(this.l("Стереть и разметить", "Wipe and label"), () => void this.diskWipe(), "warning", !selected)),
      h("div", { class: "svc-form-row" }, this.primary(this.l("Создать раздел", "Create partition"), () => void this.diskCreate(this.diskTable, fs.value, label.value), "plus", !selected || selected.parts.length > 0)),
      h("p", { class: "svc-warning" }, icon("warning", 15), h("span", { text: this.l("Создание раздела доступно только для пустого диска без разделов. Для изменения существующих разделов используйте GParted — встроенный экран больше не стирает таблицу автоматически.", "Creating a partition is only available on an empty disk without partitions. Use GParted for existing partitions — the built-in screen no longer wipes the table automatically.") })),
    ]);
    const formatCard = this.card(this.l("Раздел и файловая система", "Partition and filesystem"), this.l("Форматирование уничтожает данные раздела", "Formatting destroys partition data"), [
      h("div", { class: "svc-form-row" }, partSelect),
      h("div", { class: "svc-form-row" }, fs, label),
      h("div", { class: "svc-actions-row" },
        this.primary(this.l("Форматировать", "Format"), () => void this.diskFormat(fs.value, label.value), "check", !selected || this.diskPartition === ""),
        this.ghost(this.l("Проверить ФС", "Check FS"), () => void this.diskFsck("check"), "shield", !selected || this.diskPartition === ""),
        this.ghost(this.l("Исправить ФС", "Repair FS"), () => void this.diskFsck("repair"), "settings", !selected || this.diskPartition === ""),
        this.ghost(this.l("Удалить раздел", "Delete partition"), () => void this.diskDelete(), "trash", !selected || this.diskPartition === "")),
      h("p", { class: "svc-warning" }, icon("warning", 15), h("span", { text: this.l("Системный диск и live-носитель защищены helper-ом и не отображаются здесь.", "The live system disk and boot medium are protected by the helper and are hidden here.") })),
    ]);
    replace(content, h("div", { class: "svc-writer-grid" }, diskCard, formatCard));
  }

  private async diskWipe(): Promise<void> {
    if (this.diskDevice === "") return;
    const confirmed = await this.confirm(this.l("Стереть диск и создать таблицу?", "Wipe the disk and create a table?"), this.diskDevice);
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/disk/wipe", { device: this.diskDevice, table: this.diskTable }, { timeoutSeconds: 600 });
    await this.diskResult(result);
  }

  private async diskCreate(table: string, fstype: string, label: string): Promise<void> {
    if (this.diskDevice === "") return;
    const confirmed = await this.confirm(this.l("Создать раздел на весь диск?", "Create a partition using the whole disk?"), `${this.diskDevice} · ${fstype}`);
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/disk/partition", { device: this.diskDevice, table, fstype, label }, { timeoutSeconds: 600 });
    await this.diskResult(result);
  }

  private async diskFormat(fstype: string, label: string): Promise<void> {
    if (this.diskPartition === "") return;
    const confirmed = await this.confirm(this.l("Форматировать раздел?", "Format the partition?"), `${this.diskPartition} → ${fstype}`);
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/disk/format", { partition: this.diskPartition, fstype, label }, { timeoutSeconds: 1800 });
    await this.diskResult(result);
  }

  private async diskFsck(mode: "check" | "repair"): Promise<void> {
    if (this.diskPartition === "") return;
    const confirmed = await this.confirm(
      mode === "check"
        ? this.l("Проверить файловую систему?", "Check the filesystem?")
        : this.l("Исправить файловую систему?", "Repair the filesystem?"),
      `${this.diskPartition} · ${mode === "check" ? "read-only" : this.l("запись", "write")}`,
      mode === "repair"
        ? this.l("Исправление может изменить данные. Раздел будет отмонтирован.", "Repair can change data. The partition will be unmounted.")
        : undefined,
    );
    if (!confirmed) return;
    this.setNotice(this.l("Проверка ФС…", "Checking filesystem…"), "info");
    const result = await this.api.post<Record<string, unknown>>(
      "/api/service/disk/fsck",
      { partition: this.diskPartition, mode },
      { timeoutSeconds: 7200 },
    );
    if (!result.ok) {
      this.error(result.error ?? "");
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || this.l("Проверка не удалась", "Filesystem check failed"));
      return;
    }
    this.setNotice(this.l("Проверка ФС завершена", "Filesystem check finished"), "good");
    await this.refresh(true);
    if (this.view === "disks") this.render();
  }

  private async diskDelete(): Promise<void> {
    if (this.diskPartition === "") return;
    const confirmed = await this.confirm(this.l("Удалить раздел?", "Delete the partition?"), this.diskPartition);
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/disk/delete", { partition: this.diskPartition }, { timeoutSeconds: 600 });
    this.diskPartition = "";
    await this.diskResult(result);
  }

  private async diskResult(result: { ok: boolean; value?: unknown; error?: string }): Promise<void> {
    if (!result.ok) { this.setNotice(result.error ?? "", "bad"); return; }
    this.diskLabel = "";
    this.setNotice(this.l("Операция с диском завершена", "Disk operation finished"), "good");
    await this.refresh(true);
    if (this.view === "disks") this.render();
  }

  private renderDiagnostics(content: HTMLElement): void {
    const smart = this.smart;
    const list = smart.length === 0
      ? h("div", { class: "svc-empty" }, icon("monitor", 24), h("b", { text: this.l("SMART ещё не считан", "SMART not read yet") }), h("span", { text: this.l("Нажмите «Проверить SMART».", "Press “Check SMART”.") }))
      : h("div", { class: "svc-smart-grid" }, ...smart.map((disk) => this.smartCard(disk)));
    const report = this.systemReport
      ? h("pre", { class: "svc-log", text: this.systemReport })
      : h("div", { class: "svc-empty" }, icon("terminal", 24), h("b", { text: this.l("Отчёт ещё не собран", "Report not collected yet") }), h("span", { text: this.l("Проверит ядро, GPU, DRM, память, systemd и логи сессии.", "Checks kernel, GPU, DRM, memory, systemd and session logs.") }));
    const reportMeta = [this.systemReportAt ? formatDate(this.systemReportAt) : "", this.systemReportPath]
      .filter(Boolean).join(" · ");
    const reportCard = this.card(
      this.l("Системная диагностика", "System diagnostics"),
      `${this.l("infinityos-diagnose: ядро, GPU, DRM, память, systemd, логи Domicile", "infinityos-diagnose: kernel, GPU, DRM, memory, systemd, Domicile logs")}${reportMeta ? ` · ${reportMeta}` : ""}`,
      [report],
      [
        this.primary(this.l("Собрать отчёт", "Run diagnostics"), () => void this.loadSystemReport(), "terminal"),
        ...(this.systemReport ? [this.ghost(this.l("Скопировать", "Copy"), () => void this.copyReport(), "clipboard")] : []),
      ],
    );
    const maintenance = this.card(
      this.l("Обслуживание", "Maintenance"),
      this.l("Журнал systemd и кэш пакетов: безопасная очистка через helper", "systemd journal and package cache: safe cleanup through the helper"),
      [
        h("div", { class: "svc-maintenance-row" },
          h("div", {}, h("b", { text: this.l("Журнал systemd", "systemd journal") }), h("span", { text: this.l("Оставить 200 МБ, остальное удалить", "Keep 200 MB, remove the rest") })),
          this.ghost(this.l("Очистить", "Vacuum"), () => void this.cleanup("journal"), "trash")),
        h("div", { class: "svc-maintenance-row" },
          h("div", {}, h("b", { text: this.l("Кэш pacman", "pacman cache") }), h("span", { text: this.l("Удалить неиспользуемые пакеты", "Remove unused packages") })),
          this.ghost(this.l("Очистить", "Clean"), () => void this.cleanup("pacman"), "trash")),
      ],
    );
    replace(content,
      this.card(this.l("Физические диски", "Physical drives"), this.l("smartctl: здоровье, температура, наработка", "smartctl: health, temperature, power-on time"), [list],
        [this.primary(this.l("Проверить SMART", "Check SMART"), () => void this.loadSmart(), "monitor")]),
      maintenance,
      reportCard,
    );
  }

  private async cleanup(action: "journal" | "pacman"): Promise<void> {
    const confirmed = await this.confirm(
      this.l("Очистить данные?", "Clean up data?"),
      action === "journal"
        ? this.l("Журнал будет уменьшен до 200 МБ.", "The journal will be reduced to 200 MB.")
        : this.l("Неиспользуемые пакеты будут удалены из кэша.", "Unused packages will be removed from the cache."),
    );
    if (!confirmed) return;
    this.setNotice(this.l("Очищаем…", "Cleaning…"), "info");
    const result = await this.api.post<Record<string, unknown>>("/api/service/cleanup", { action });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    this.setNotice(asText(payload.output) || asText(payload.error) || this.l("Готово", "Done"), payload.ok === false ? "bad" : "good");
  }

  private async copyReport(): Promise<void> {
    if (!this.systemReport) return;
    try {
      await navigator.clipboard.writeText(this.systemReport);
      this.setNotice(this.l("Отчёт скопирован", "Report copied"), "good");
    } catch {
      this.error(this.l("Буфер обмена недоступен", "Clipboard unavailable"));
    }
  }

  private async loadSystemReport(): Promise<void> {
    this.setNotice(this.l("Собираю системную диагностику…", "Running system diagnostics…"), "info");
    const result = await this.api.get<Record<string, unknown>>("/api/service/system-report");
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok !== true) {
      this.error(asText(payload.error) || this.l("Диагностика не удалась", "Diagnostics failed"));
      return;
    }
    this.systemReport = asText(payload.report);
    this.systemReportPath = asText(payload.path);
    this.systemReportAt = Date.now();
    this.setNotice(this.l("Системная диагностика готова", "System diagnostics ready"), "good");
    if (this.view === "diagnostics") this.render();
  }

  private smartCard(disk: SmartDisk): HTMLElement {
    const health = disk.health === "passed" ? "good" : disk.health === "failed" ? "bad" : "warn";
    const healthText = disk.health === "passed" ? this.l("В норме", "Healthy") : disk.health === "failed" ? this.l("Ошибка", "Failing") : this.l("Нет данных", "No data");
    const attributes = disk.attributes.length === 0
      ? null
      : h("details", { class: "svc-smart-details" },
          h("summary", { text: `${this.l("Атрибуты SMART", "SMART attributes")} · ${disk.attributes.length}` }),
          h("div", { class: "svc-smart-table" },
            h("div", { class: "svc-smart-table-head" },
              h("span", { text: "ID" }), h("span", { text: this.l("Имя", "Name") }),
              h("span", { text: "Val" }), h("span", { text: "Worst" }),
              h("span", { text: "Thr" }), h("span", { text: this.l("Raw", "Raw") })),
            ...disk.attributes.map((attribute) => h("div", { class: "svc-smart-table-row" },
              h("span", { text: asText(attribute.id) }),
              h("span", { text: asText(attribute.name) }),
              h("span", { text: asText(attribute.value) }),
              h("span", { text: asText(attribute.worst) }),
              h("span", { text: asText(attribute.threshold) }),
              h("span", { text: asText(attribute.raw) })))));
    const nvme = Object.keys(disk.nvme).length === 0
      ? null
      : h("details", { class: "svc-smart-details" },
          h("summary", { text: "NVMe" }),
          h("div", { class: "svc-smart-kv" },
            ...Object.entries(disk.nvme).slice(0, 20).map(([key, value]) =>
              h("div", {}, h("span", { text: key }), h("b", { text: asText(value) })))));
    const messages = disk.messages.length === 0 ? null : h("p", { class: "svc-hint", text: disk.messages.join(" · ") });
    return h("div", { class: "svc-smart-card" },
      h("div", { class: "svc-smart-head" },
        h("span", { class: "svc-smart-icon" }, icon("monitor", 16)),
        h("div", {}, h("b", { text: disk.model || disk.name }), h("span", { text: `${disk.path} · ${bytes(disk.size)}` })),
        h("span", { class: `svc-badge ${health}`, text: healthText })),
      h("div", { class: "svc-smart-stats" },
        h("div", {}, h("small", { text: "TEMP" }), h("b", { text: disk.temperature === null ? "—" : `${disk.temperature}°C` })),
        h("div", {}, h("small", { text: this.l("Часы", "Hours") }), h("b", { text: disk.hours === null ? "—" : formatHours(disk.hours) })),
        h("div", {}, h("small", { text: this.l("Ошибки", "Errors") }), h("b", { text: disk.errorCount === null ? "—" : String(disk.errorCount) })),
        h("div", {}, h("small", { text: "Serial" }), h("b", { text: disk.serial || "—" }))),
      h("div", { class: "svc-smart-actions" },
        this.ghost(this.l("Короткий тест", "Short test"), () => void this.smartTest(disk.path), "play"),
        h("span", { class: "svc-hint", text: this.l("smartctl -t short", "smartctl -t short") })),
      attributes, nvme, messages,
    );
  }

  private async smartTest(device: string): Promise<void> {
    if (device === "") return;
    this.setNotice(`${this.l("Запускаю короткий SMART-тест", "Starting a short SMART test")}: ${device}`, "info");
    const result = await this.api.post<Record<string, unknown>>("/api/service/smart-test", { device });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || asText(payload.output) || this.l("Тест не запустился", "The test did not start"));
      return;
    }
    this.setNotice(asText(payload.output) || this.l("Короткий тест запущен", "Short test started"), "good");
  }

  private async loadServices(force = false): Promise<void> {
    if (this.systemdLoading) return;
    this.systemdLoading = true;
    this.render();
    const result = await this.api.get<Record<string, unknown>>("/api/service/systemd?type=service");
    this.systemdLoading = false;
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    this.systemdUnits = asArray(asRecord(result.value).units).map(asRecord);
    if (this.view === "services") this.render();
    if (force && this.systemdSelected !== "") await this.loadUnitStatus(this.systemdSelected);
  }

  private async loadUnitStatus(unit: string): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>(
      `/api/service/systemd/status?unit=${encodeURIComponent(unit)}`);
    this.systemdSelected = unit;
    if (result.ok) {
      const payload = asRecord(result.value);
      const properties = asRecord(payload.properties);
      const lines = [
        `${this.l("Служба", "Unit")}: ${unit}`,
        `${this.l("Состояние", "State")}: ${asText(properties.ActiveState) || "—"} / ${asText(properties.SubState) || "—"}`,
        `${this.l("Автозапуск", "Unit file")}: ${asText(properties.UnitFileState) || "—"}`,
        `${this.l("Описание", "Description")}: ${asText(properties.Description) || "—"}`,
        `${this.l("PID", "Main PID")}: ${asText(properties.MainPID) || "—"}`,
        `${this.l("Память", "Memory")}: ${asText(properties.MemoryCurrent) || "—"}`,
        "",
        asText(payload.output),
      ];
      this.systemdStatus = lines.join("\n");
    } else {
      this.systemdStatus = result.error;
    }
    if (this.view === "services") this.render();
  }

  private async systemdAction(unit: string, action: string): Promise<void> {
    if (this.busy) return;
    const destructive = ["stop", "disable", "mask", "kill"].includes(action);
    if (destructive && unit !== "") {
      const confirmed = await this.confirm(
        this.l("Изменить службу?", "Change the service?"),
        `systemctl ${action} ${unit}`,
      );
      if (!confirmed) return;
    }
    this.busy = true;
    this.busySince = Date.now();
    this.render();
    const result = await this.api.post<Record<string, unknown>>("/api/service/systemd", { unit, action });
    this.busy = false;
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || asText(payload.output) || "systemctl failed");
      return;
    }
    this.setNotice(`${action}${unit ? ` ${unit}` : ""}: ${this.l("готово", "done")}`, "good");
    await this.loadServices(true);
    if (unit !== "") await this.loadUnitStatus(unit);
  }

  private renderServices(content: HTMLElement): void {
    const query = this.systemdFilter.trim().toLowerCase();
    const rows = this.systemdUnits.filter((unit) => {
      if (query === "") return true;
      return `${asText(unit.unit)} ${asText(unit.description)}`.toLowerCase().includes(query);
    });
    const input = h("input", {
      class: "svc-input",
      attrs: { type: "search", placeholder: this.l("Фильтр по имени или описанию", "Filter by name or description"), value: this.systemdFilter },
    }) as HTMLInputElement;
    input.addEventListener("input", () => {
      this.systemdFilter = input.value;
      const cursor = input.selectionStart ?? input.value.length;
      this.render();
      const next = this.root.querySelector<HTMLInputElement>(".svc-service-filter");
      if (next !== null) {
        next.focus();
        next.setSelectionRange(cursor, cursor);
      }
    });
    input.classList.add("svc-service-filter");
    const list = rows.length === 0
      ? h("div", { class: "svc-empty" }, icon("settings", 24), h("b", { text: this.systemdLoading ? this.l("Читаем systemd…", "Reading systemd…") : this.l("Службы не найдены", "No services found") }))
      : h("div", { class: "svc-service-list" }, ...rows.map((unit) => {
        const name = asText(unit.unit);
        const active = asText(unit.active);
        const enabled = asText(unit.enabled);
        const isActive = active === "active";
        return h("div", { class: `svc-service-row ${isActive ? "on" : ""}`.trim() },
          h("span", { class: `svc-service-dot ${isActive ? "on" : ""}`.trim() }),
          h("button", {
            class: "svc-service-name",
            attrs: { type: "button", title: this.l("Показать статус", "Show status") },
            on: { click: () => void this.loadUnitStatus(name) },
          }, h("b", { text: name }), h("span", { text: asText(unit.description) || "—" })),
          h("span", { class: `svc-badge ${isActive ? "good" : ""}`.trim(), text: `${active}${enabled ? ` · ${enabled}` : ""}` }),
          h("div", { class: "svc-service-actions" },
            isActive
              ? h("button", { class: "svc-icon-button", attrs: { type: "button", title: this.l("Остановить", "Stop") }, on: { click: () => void this.systemdAction(name, "stop") } }, icon("pause", 13))
              : h("button", { class: "svc-icon-button", attrs: { type: "button", title: this.l("Запустить", "Start") }, on: { click: () => void this.systemdAction(name, "start") } }, icon("play", 13)),
            h("button", { class: "svc-icon-button", attrs: { type: "button", title: this.l("Перезапустить", "Restart") }, on: { click: () => void this.systemdAction(name, "restart") } }, icon("restart", 13)),
            h("button", { class: "svc-icon-button", attrs: { type: "button", title: enabled === "enabled" ? this.l("Выключить автозапуск", "Disable at boot") : this.l("Включить автозапуск", "Enable at boot") }, on: { click: () => void this.systemdAction(name, enabled === "enabled" ? "disable" : "enable") } }, icon(enabled === "enabled" ? "check" : "power", 13))));
      }));
    const status = this.systemdStatus === ""
      ? null
      : h("pre", { class: "svc-log", text: this.systemdStatus });
    replace(content,
      this.card(this.l("Службы systemd", "systemd services"), this.l("Запуск, остановка, перезапуск и автозапуск служб. Изменения выполняются через polkit.", "Start, stop, restart and enable services. Changes go through polkit."), [
        h("div", { class: "svc-form-row" }, input),
        list,
        status,
      ], [this.ghost(this.l("Обновить", "Refresh"), () => void this.loadServices(true), "refresh")]),
    );
  }

  private async loadJournal(): Promise<void> {
    if (this.journalLoading) return;
    this.journalLoading = true;
    this.render();
    const params = new URLSearchParams({ lines: String(this.journalLimit) });
    if (this.journalUnit.trim() !== "") params.set("unit", this.journalUnit.trim());
    if (this.journalPriority !== "") params.set("priority", this.journalPriority);
    const result = await this.api.get<Record<string, unknown>>(`/api/service/journal?${params.toString()}`);
    this.journalLoading = false;
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    this.journalLines = asArray(payload.lines).map(asText);
    if (this.view === "journal") this.render();
  }

  private async exportJournal(): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/service/journal/export", {
      unit: this.journalUnit.trim(),
      priority: this.journalPriority,
      lines: Math.max(this.journalLimit, 2000),
    });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.error(asText(payload.error) || this.l("Не удалось сохранить журнал", "Could not save the journal"));
      return;
    }
    this.setNotice(`${this.l("Журнал сохранён", "Journal saved")}: ${asText(payload.path)}`, "good");
  }

  private renderJournal(content: HTMLElement): void {
    const unit = h("input", {
      class: "svc-input",
      attrs: { type: "text", placeholder: this.l("служба, пусто — весь журнал", "unit, empty for everything"), value: this.journalUnit },
    }) as HTMLInputElement;
    unit.addEventListener("input", () => { this.journalUnit = unit.value; });
    const lines = h("select", { class: "svc-input" },
      ...[100, 200, 500, 1000, 2000].map((value) => h("option", {
        attrs: { value: String(value), ...(this.journalLimit === value ? { selected: "selected" } : {}) },
        text: String(value),
      }))) as HTMLSelectElement;
    lines.addEventListener("change", () => { this.journalLimit = Number(lines.value) || 200; });
    const priority = h("select", { class: "svc-input" },
      ...[["", this.l("Все уровни", "All levels")], ["err", "err"], ["warning", "warning"], ["notice", "notice"], ["info", "info"], ["debug", "debug"]].map(([value, label]) =>
        h("option", { attrs: { value, ...(this.journalPriority === value ? { selected: "selected" } : {}) }, text: label }))) as HTMLSelectElement;
    priority.addEventListener("change", () => { this.journalPriority = priority.value; });
    const pre = this.journalLines.length === 0
      ? h("div", { class: "svc-empty" }, icon("file", 24), h("b", { text: this.journalLoading ? this.l("Читаем журнал…", "Reading the journal…") : this.l("Журнал пуст", "The journal is empty") }))
      : h("pre", { class: "svc-log svc-journal", text: this.journalLines.join("\n") });
    replace(content,
      this.card(this.l("Журнал systemd", "systemd journal"), this.l("Текущая загрузка, фильтр по службе и уровню. Экспорт сохраняет файл в домашнюю папку.", "Current boot, filtered by unit and priority. Export saves a file in your home directory."), [
        h("div", { class: "svc-form-row" }, unit, lines, priority,
          this.primary(this.l("Показать", "Show"), () => void this.loadJournal(), "search")),
        pre,
      ], [
        this.ghost(this.l("Обновить", "Refresh"), () => void this.loadJournal(), "refresh"),
        this.ghost(this.l("Экспорт", "Export"), () => void this.exportJournal(), "download"),
      ]),
    );
  }

  private async loadStorage(force = false): Promise<void> {
    if (this.storageLoading) return;
    this.storageLoading = true;
    this.render();
    const result = await this.api.get<Record<string, unknown>>(
      `/api/service/storage${force ? "?force=1" : ""}`,
      { timeoutSeconds: 180 },
    );
    if (this.closed) return;
    if (!result.ok) {
      this.error(this.l("Не удалось прочитать занятое место", "Could not read storage usage"));
      this.storageLoading = false;
      this.render();
      return;
    }
    this.storage = parseStorage(result.value);
    if (this.storage === null) {
      this.error(this.l("Служба памяти вернула пустой ответ", "Storage service returned no data"));
    }
    this.storageLoading = false;
    this.render();
  }

  private storageCategoryLabel(id: string, fallback: string): string {
    const labels: Record<string, [string, string]> = {
      games: ["Игры", "Games"],
      apps: ["Приложения", "Apps"],
      documents: ["Документы", "Documents"],
      pictures: ["Изображения", "Pictures"],
      videos: ["Видео", "Videos"],
      music: ["Музыка", "Music"],
      downloads: ["Загрузки", "Downloads"],
      desktop: ["Рабочий стол", "Desktop"],
      cache: ["Кэш и корзина", "Cache and trash"],
      models: ["Модели ИИ", "AI models"],
      system: ["Система", "System"],
    };
    const pair = labels[id];
    return pair === undefined ? fallback : this.l(...pair);
  }

  private storageCategoryIcon(id: string): string {
    switch (id) {
      case "games": return "play";
      case "apps": return "apps";
      case "documents": return "file";
      case "pictures": return "camera";
      case "videos": return "play";
      case "music": return "volume";
      case "downloads": return "download";
      case "desktop": return "monitor";
      case "cache": return "refresh";
      case "models": return "infinity";
      default: return "settings";
    }
  }

  private renderStorage(content: HTMLElement): void {
    if (this.storageLoading && this.storage === null) {
      content.append(
        h("section", { class: "svc-card svc-storage-loading" },
          h("span", { class: "svc-spinner" }),
          h("b", { text: this.l("Считаю занятое место…", "Measuring storage usage…") }),
          h("p", { class: "svc-hint", text: this.l("Игры, приложения и пользовательские папки могут сканироваться несколько секунд.", "Games, apps and user folders may take a few seconds to scan.") })),
      );
      return;
    }
    if (this.storage === null) {
      content.append(
        h("section", { class: "svc-card svc-storage-loading" },
          h("b", { text: this.l("Данные о памяти ещё не загружены", "Storage data is not loaded yet") }),
          h("button", {
            class: "svc-primary",
            attrs: { type: "button" },
            on: { click: () => void this.loadStorage(true) },
          },
            icon("refresh", 14),
            h("span", { text: this.l("Загрузить", "Load") }),
          ),
        ),
      );
      return;
    }

    const storage = this.storage;
    const percent = Math.min(100, Math.max(0, storage.percent));
    const usedPercent = storage.total > 0
      ? Math.min(100, Math.round(storage.used * 100 / storage.total))
      : percent;
    const hero = h(
      "section",
      { class: "svc-card svc-storage-hero" },
      h("div", { class: "svc-storage-head" },
        h("div", {},
          h("h2", { text: this.l("Память", "Storage") }),
          h("p", { class: "svc-hint", text: this.l("Занятое место по категориям. Нажмите на категорию, чтобы увидеть объекты и пути.", "Used space by category. Click a category to see items and paths.") })),
        h("b", { class: "svc-storage-percent", text: `${usedPercent}%` })),
      h("div", { class: "svc-storage-bar" }, h("span", { style: { width: `${percent}%` } })),
      h("div", { class: "svc-storage-legend" },
        h("span", {}, h("i", { class: "used" }), this.l("Занято", "Used"), h("b", { text: bytes(storage.used) })),
        h("span", {}, h("i", { class: "free" }), this.l("Свободно", "Free"), h("b", { text: bytes(storage.free) })),
        h("span", {}, h("i", { class: "total" }), this.l("Всего", "Total"), h("b", { text: bytes(storage.total) }))),
    );

    const list = h("div", { class: "svc-storage-list" });
    for (const category of storage.categories) {
      const open = this.storageOpen === category.id;
      const share = storage.used > 0
        ? Math.min(100, Math.round(category.bytes * 100 / storage.used))
        : 0;
      const row = h(
        "button",
        {
          class: `svc-storage-category ${open ? "open" : ""}`.trim(),
          attrs: { type: "button" },
          on: {
            click: () => {
              this.storageOpen = open ? "" : category.id;
              this.render();
            },
          },
        },
        h("span", { class: "svc-storage-icon" }, icon(this.storageCategoryIcon(category.id), 18)),
        h("span", { class: "svc-storage-copy" },
          h("b", { text: this.storageCategoryLabel(category.id, category.name) }),
          h("span", { text: this.l(`${category.items.length} объектов`, `${category.items.length} items`) })),
        h("span", { class: "svc-storage-amount" },
          h("b", { text: bytes(category.bytes) }),
          h("span", { text: `${share}%` })),
        icon(open ? "chevronDown" : "chevronRight", 14),
      );
      list.append(row);
      if (!open) continue;
      const items = h("div", { class: "svc-storage-items" });
      for (const item of category.items) {
        items.append(
          h("div", { class: "svc-storage-item" },
            h("span", { class: "svc-storage-item-copy" },
              h("b", { text: item.name || item.path }),
              h("code", { text: item.path })),
            h("span", { text: bytes(item.bytes) })),
        );
      }
      if (category.items.length === 0) {
        items.append(h("p", { class: "svc-hint", text: this.l("В этой категории нет данных.", "No data in this category.") }));
      }
      list.append(items);
    }
    content.append(hero, list);
  }

  private async loadNetwork(): Promise<void> {
    const details: string[] = [];
    try {
      const extra = await this.api.get<Record<string, unknown>>("/api/system/network/extra");
      const data = asRecord(extra.value);
      if (data.connectivity) details.push(`${this.l("Связность", "Connectivity")}: ${asText(data.connectivity)}`);
      if (data.state) details.push(`${this.l("Состояние", "State")}: ${asText(data.state)}`);
      const vpn = asArray(data.vpn);
      if (vpn.length > 0) {
        details.push(`${this.l("VPN", "VPN")}: ${vpn.map((item) => asText(asRecord(item).name)).filter(Boolean).join(", ")}`);
      }
    } catch {
      // The shell API may be restarting; the CLI snapshot below still works.
    }
    try {
      const text = await this.options.run([
        "sh",
        "-c",
        "ip -brief address show 2>/dev/null | sed -n '1,24p'; echo; ip route show default 2>/dev/null | sed -n '1,4p'",
      ]);
      if (text.trim() !== "") details.push(text.trim());
    } catch {
      details.push(this.l("Не удалось прочитать сетевые интерфейсы", "Could not read network interfaces"));
    }
    this.networkInfo = details.join("\n");
    if (!this.closed && this.view === "network") this.render();
  }

  private async runSpeedTest(): Promise<void> {
    if (this.networkBusy) return;
    this.networkBusy = true;
    this.notice = this.l("Замеряю скорость…", "Measuring speed…");
    this.noticeTone = "info";
    this.networkSpeed = null;
    this.render();
    let down = 0;
    let up = 0;
    let ping = 0;
    let error = "";
    try {
      const download = await this.options.run([
        "sh",
        "-c",
        "curl -sS -L --max-time 25 -o /dev/null -w '%{speed_download} %{time_connect} %{http_code}' 'https://speed.cloudflare.com/__down?bytes=25000000'",
      ]);
      const [downRaw = "", pingRaw = "", code = ""] = download.trim().split(/\s+/);
      down = Number(downRaw);
      ping = Number(pingRaw) * 1000;
      if (!Number.isFinite(down) || Number.isFinite(Number(code)) && Number(code) >= 400) {
        error = this.l("Сервер скорости недоступен", "Speed server is unavailable");
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
    if (error === "") {
      try {
        const upload = await this.options.run([
          "sh",
          "-c",
          "f=/tmp/infinity-speedtest.bin; dd if=/dev/zero of=$f bs=1M count=5 status=none && curl -sS --max-time 25 -o /dev/null -w '%{speed_upload} %{time_total} %{http_code}' --data-binary @$f 'https://speed.cloudflare.com/__up'; rm -f $f",
        ]);
        const [upRaw = ""] = upload.trim().split(/\s+/);
        up = Number(upRaw);
        if (!Number.isFinite(up)) error = this.l("Не удалось замерить отдачу", "Could not measure upload");
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
    }
    if (!this.closed) {
      this.networkSpeed = {
        down: Number.isFinite(down) ? down * 8 / 1_000_000 : 0,
        up: Number.isFinite(up) ? up * 8 / 1_000_000 : 0,
        ping: Number.isFinite(ping) ? ping : 0,
        at: Date.now(),
        ...(error === "" ? {} : { error }),
      };
      this.networkBusy = false;
      this.notice = error === "" ? this.l("Тест завершён", "Test complete") : error;
      this.noticeTone = error === "" ? "good" : "bad";
      this.render();
    }
  }

  private renderNetwork(content: HTMLElement): void {
    const info = h("pre", {
      class: "svc-network-pre",
      text: this.networkInfo || this.l("Читаю сетевые интерфейсы…", "Reading network interfaces…"),
    });
    const speed = this.networkSpeed;
    const stats = h(
      "div",
      { class: "svc-network-stats" },
      h("div", { class: "svc-stat" }, h("small", { text: "Download" }), h("b", { text: speed ? `${speed.down.toFixed(1)} Mbps` : "—" }), h("span", { text: this.l("входящий поток", "incoming") })),
      h("div", { class: "svc-stat green" }, h("small", { text: "Upload" }), h("b", { text: speed ? `${speed.up.toFixed(1)} Mbps` : "—" }), h("span", { text: this.l("исходящий поток", "outgoing") })),
      h("div", { class: "svc-stat violet" }, h("small", { text: "Ping" }), h("b", { text: speed ? `${Math.round(speed.ping)} ms` : "—" }), h("span", { text: this.l("задержка", "latency") })),
    );
    content.append(
      this.card(
        this.l("Подключение", "Connection"),
        this.l("Интерфейсы, маршрут, VPN и прокси", "Interfaces, route, VPN and proxy"),
        [info],
        [this.ghost(this.l("Обновить", "Refresh"), () => void this.loadNetwork(), "refresh")],
      ),
      this.card(
        this.l("Скорость интернета", "Internet speed"),
        this.l("HTTPS-тест Cloudflare: 25 МБ загрузка и 5 МБ отдача", "Cloudflare HTTPS test: 25 MB down and 5 MB up"),
        [
          stats,
          h("p", { class: "svc-note", text: this.l("Тест использует интернет-трафик. Результат зависит от сервера и Wi-Fi/Ethernet.", "The test uses internet traffic. Results depend on the server and Wi-Fi/Ethernet.") }),
          speed?.error ? h("p", { class: "svc-error", text: speed.error }) : null,
          h("div", { class: "svc-form-row" }, this.primary(this.l("Запустить тест", "Run speed test"), () => void this.runSpeedTest(), "refresh", this.networkBusy)),
        ],
      ),
    );
  }

  private renderLog(content: HTMLElement): void {
    replace(content,
      this.card(this.l("Журнал", "Log"), this.l("Действия сервисного центра", "Service Center actions"), [
        h("pre", { class: "svc-log", text: this.logLines.length === 0 ? this.l("Журнал пуст.", "The log is empty.") : this.logLines.join("\n") }),
      ]),
    );
  }

  private async loadLog(): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>("/api/service/log?limit=300");
    if (result.ok) this.logLines = asArray(asRecord(result.value).lines).map(asText);
    else this.logLines = [`[error] ${result.error}`];
    if (this.view === "log") this.render();
  }

  private async loadSmart(): Promise<void> {
    this.setNotice(this.l("Чтение SMART…", "Reading SMART…"), "info");
    const result = await this.api.get<Record<string, unknown>>("/api/service/smart", { timeoutSeconds: 180 });
    if (!result.ok) {
      this.error(result.error);
      return;
    }
    this.smart = parseSmart(asRecord(result.value).disks);
    this.setNotice(this.l(`SMART: ${this.smart.length} дисков`, `SMART: ${this.smart.length} drives`), "good");
    this.render();
  }

  private syncWriterButton(): void {
    const button = this.root.querySelector<HTMLButtonElement>(".svc-write-button");
    if (button !== null) {
      button.disabled = this.isBusy() || !this.selectedDevice || this.image.trim() === "";
    }
    const checksum = this.root.querySelector<HTMLButtonElement>(".svc-checksum-button");
    if (checksum !== null) {
      checksum.disabled = this.image.trim() === "";
    }
  }

  private async write(): Promise<void> {    if (!this.selectedDevice || this.image.trim() === "") {
      this.setNotice(this.l("Выберите устройство и образ.", "Select a device and an image."), "warn");
      return;
    }
    const disk = this.usbDisks().find((item) => item.path === this.selectedDevice);
    const confirmed = await this.confirm(
      this.l("Записать образ на флешку?", "Write the image to the USB drive?"),
      `${disk?.model || this.selectedDevice} · ${bytes(disk?.size || 0)}`,
      this.l("Все данные на устройстве будут удалены. Это действие необратимо.", "All data on the device will be erased. This cannot be undone."),
    );
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/write", {
      image: this.image.trim(), device: this.selectedDevice, mode: this.mode,
    }, { timeoutSeconds: 1800 });
    this.begin(result, this.l("Запись образа", "Writing image"));
  }

  private async recover(): Promise<void> {
    if (!this.recoveryDevice || this.destination.trim() === "") {
      this.setNotice(this.l("Выберите источник и папку.", "Select a source and a folder."), "warn");
      return;
    }
    const confirmed = await this.confirm(
      this.l("Начать восстановление?", "Start recovery?"),
      this.recoveryDevice,
      this.l("Процесс может занять много времени. Файлы сохраняются в отдельную папку, исходный диск только читается.", "This may take a long time. Files are saved into a separate folder; the source is read-only."),
    );
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/recover", {
      device: this.recoveryDevice, destination: this.destination.trim(),
    }, { timeoutSeconds: 1800 });
    this.begin(result, this.l("Восстановление файлов", "Recovering files"));
  }

  private async checksum(): Promise<void> {
    if (this.image.trim() === "") return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/checksum", { image: this.image.trim() }, { timeoutSeconds: 600 });
    this.begin(result, this.l("Проверка SHA256", "SHA256 check"));
  }

  private async cancel(): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/service/cancel", {});
    if (!result.ok) this.error(result.error);
    else this.setNotice(this.l("Операция отменена", "Operation cancelled"), "warn");
  }

  private async eject(): Promise<void> {
    if (!this.selectedDevice) return;
    const result = await this.api.post<Record<string, unknown>>("/api/service/eject", { device: this.selectedDevice }, { timeoutSeconds: 90 });
    if (!result.ok) this.error(result.error);
    else this.setNotice(this.l("Устройство извлечено", "Drive ejected"), "good");
    await this.refresh(true);
  }

  private begin(result: { ok: boolean; value?: unknown; error?: string }, label: string): void {
    if (!result.ok) {
      this.error(result.error || label);
      return;
    }
    this.busy = true;
    this.busySince = Date.now() / 1000;
    this.state = { active: true, action: label, phase: label, percent: 2, started: this.busySince };
    this.setNotice(label, "info");
    this.render();
    window.setTimeout(() => void this.poll(), 500);
  }

  private async browseImage(): Promise<void> {
    const selected = await this.pick(["--file-selection", "--title=InfinityOS: выберите образ", "--file-filter=Образы | *.iso *.img *.raw *.dd"]);
    if (selected !== "") this.image = selected;
    this.render();
  }

  private async browseFolder(): Promise<void> {
    const selected = await this.pick(["--file-selection", "--directory", "--title=InfinityOS: папка для восстановления"]);
    if (selected !== "") this.destination = selected;
    this.render();
  }

  private async pick(args: string[]): Promise<string> {
    try {
      const output = await this.options.run(["zenity", ...args]);
      const path = output.trim().split("\n").pop() || "";
      return path.startsWith("/") ? path : "";
    } catch {
      return "";
    }
  }

  private async openFolder(): Promise<void> {
    const path = asText(asRecord(asRecord(this.last.recover).result).destination);
    if (path === "") return;
    try { await this.options.run(["xdg-open", path]); } catch { /* ignore */ }
  }

  private async confirm(title: string, message: string, detail = ""): Promise<boolean> {
    if (this.options.confirm === undefined) return window.confirm(`${title}\n\n${message}\n\n${detail}`);
    return this.options.confirm({
      title, message, detail,
      confirmText: this.l("Продолжить", "Continue"),
      cancelText: this.l("Отмена", "Cancel"),
      danger: true,
    });
  }
}
