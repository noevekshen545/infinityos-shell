import { h, icon, replace } from "./dom";
import { SecurityClient, type SecurityResult } from "./security-client";
import "./security-app.css";

type Options = {
  lang: "ru" | "en";
  run: (argv: string[]) => Promise<string>;
  write?: (path: string, data: string) => Promise<unknown>;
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

type Tab = "overview" | "antivirus" | "rootkits" | "sandbox" | "integrity" | "audit" | "rules" | "access" | "firewall" | "crypto" | "storage";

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
const formatSize = (bytes: number): string => {
  if (bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};
const formatDate = (value: number): string => {
  if (!value) return "—";
  return new Date(value < 1e12 ? value * 1000 : value).toLocaleString(undefined, {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
};

export class SecurityApp {
  private readonly options: Options;
  private readonly client: SecurityClient;
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly statusLine: HTMLElement;
  private readonly jobPanel: HTMLElement;
  private readonly jobBar: HTMLElement;
  private readonly jobPhase: HTMLElement;
  private readonly jobTrack: HTMLElement;
  private readonly viewTitle: HTMLElement;
  private readonly viewText: HTMLElement;
  private readonly viewActions: HTMLElement;
  private readonly topPill: HTMLElement;
  private readonly topPillText: HTMLElement;
  private tab: Tab = "overview";
  private timer: number | undefined;
  private loading = false;
  private status: Record<string, unknown> = {};
  private jobActive = false;
  private lastScanResult: Record<string, unknown> = {};
  private lastScanLabel = "";
  private onaccessBusy = false;
  private quarantines: Record<string, unknown>[] = [];
  private profiles: Record<string, unknown>[] = [];
  private apps: Record<string, unknown>[] = [];
  private sessions: Record<string, unknown>[] = [];
  private rules: Record<string, unknown> = {};
  private schedules: Record<string, unknown>[] = [];
  private logLines: string[] = [];
  private firewall: Record<string, unknown> = {};
  private crypto: Record<string, unknown> = {};
  private storage: Record<string, unknown> = {};
  private storageInfo: Record<string, unknown> = {};
  private storagePath = "/home/infinity";
  private storageAlgorithm = "zstd";
  private btrfsUsage = 5;
  private btrfsOutput = "";
  private cryptoDetails: Record<string, unknown> = {};
  private cryptoDetailsPath = "";
  private reencryptStatus: Record<string, unknown> = {};
  private reencryptTimer: number | undefined;
  private vaultPasswords: Record<string, string> = {};
  private storageTimer: number | undefined;
  private closed = false;
  private pollingPaused = false;
  private jobPolling = false;
  private storagePolling = false;
  private reencryptBusy = false;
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
  private selectedProfile = "";
  private profileContent = "";
  private ruleContent = "";
  private integrityAlgorithm = "sha256";
  private avOptions = {
    quarantine: true,
    archives: true,
    pua: true,
    symlinks: false,
    maxSize: "",
    excludes: "",
  };

  constructor(options: Options) {
    this.options = options;
    this.client = new SecurityClient({ run: options.run, write: options.write });
    this.root = h("div", { class: "security-app" });
    this.body = h("div", { class: "security-body" });
    this.statusLine = h("p", { class: "security-status", attrs: { role: "status", "aria-live": "polite" } });
    this.viewTitle = h("h1");
    this.viewText = h("p");
    this.viewActions = h("div", { class: "security-view-actions" });
    this.topPill = h("span", { class: "security-top-pill" });
    this.topPillText = h("span", { text: this.l("Мониторинг", "Monitoring") });
    this.jobPhase = h("span", { class: "security-job-phase" });
    this.jobTrack = h("div", { class: "security-job-track" });
    this.jobBar = h("span", { class: "security-job-fill" });
    this.jobTrack.append(this.jobBar);
    this.jobPanel = h("section", { class: "security-job" },
      h("div", { class: "security-job-head" }, h("b", { text: this.l("Операция", "Operation") }), this.jobPhase),
      this.jobTrack,
    );
    this.build();
  }

  element(): HTMLElement { return this.root; }

  open(): void {
    this.closed = false;
    this.pollingPaused = false;
    document.removeEventListener("visibilitychange", this.onVisibility);
    document.addEventListener("visibilitychange", this.onVisibility);
    if (this.timer === undefined) {
      this.timer = window.setInterval(() => void this.pollJob(), 1200);
    }
    if (this.storageTimer === undefined) {
      this.storageTimer = window.setInterval(() => void this.pollStorage(), 2000);
    }
    void this.refresh();
  }

  close(): void {
    this.closed = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.storageTimer !== undefined) {
      window.clearInterval(this.storageTimer);
      this.storageTimer = undefined;
    }
    if (this.jobKickTimer !== undefined) {
      window.clearTimeout(this.jobKickTimer);
      this.jobKickTimer = undefined;
    }
    this.stopReencryptPolling();
    this.options.close?.();
  }

  private l(ru: string, en: string): string { return this.options.lang === "ru" ? ru : en; }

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

  private selectTab(tab: Tab): void {
    this.tab = tab;
    if (tab === "storage") {
      void this.loadStorageStatus();
      void this.loadStorageInfo();
    }
    this.render();
  }

  private async loadStorageStatus(): Promise<void> {
    const result = await this.client.storageStatus();
    if (!result.ok) return;
    this.storage = asRecord(result.value);
    if (this.tab === "storage") this.render();
  }

  private build(): void {
    const tabs: { id: Tab; ru: string; en: string; icon: string }[] = [
      { id: "overview", ru: "Обзор", en: "Overview", icon: "shield" },
      { id: "antivirus", ru: "Антивирус", en: "Antivirus", icon: "shield" },
      { id: "rootkits", ru: "Руткиты", en: "Rootkits", icon: "search" },
      { id: "sandbox", ru: "Песочница", en: "Sandbox", icon: "layers" },
      { id: "integrity", ru: "Целостность", en: "Integrity", icon: "check" },
      { id: "audit", ru: "Аудит", en: "Audit", icon: "info" },
      { id: "rules", ru: "Правила", en: "Rules", icon: "file" },
      { id: "access", ru: "Доступ", en: "Access", icon: "lock" },
      { id: "firewall", ru: "Firewall", en: "Firewall", icon: "wifi" },
      { id: "crypto", ru: "Шифрование", en: "Encryption", icon: "lock" },
      { id: "storage", ru: "Хранилище", en: "Storage", icon: "folder" },
    ];
    const nav = h("nav", { class: "security-tabs" });
    for (const tab of tabs) {
      nav.append(h("button", {
        class: `security-tab ${tab.id === this.tab ? "active" : ""}`,
        attrs: { type: "button", "data-security-tab": tab.id },
        on: { click: () => this.selectTab(tab.id) },
      }, icon(tab.icon, 16), h("span", { text: this.l(tab.ru, tab.en) })));
    }
    const rail = h("aside", { class: "security-rail" },
      h("div", { class: "security-brand" },
        h("span", { class: "security-brand-mark" }, icon("shield", 18)),
        h("div", {}, h("b", { text: "InfinityOS" }), h("span", { text: this.l("центр защиты", "security") }))),
      h("div", { class: "security-nav-label", text: this.l("Защита", "Protection") }),
      nav,
      h("div", { class: "security-rail-foot" },
        h("div", { class: "security-protection-pill" },
          h("span", { class: "security-dot" }),
          h("span", { text: this.l("Модули защиты", "Protection modules") }))),
    );
    const topPill = this.topPill;
    topPill.append(h("span", { class: "security-dot" }), this.topPillText);
    const refreshButton = h(
      "button",
      {
        class: "ghost-button security-top-refresh",
        attrs: { type: "button" },
        on: { click: () => void this.refresh() },
      },
      icon("refresh", 14),
      h("span", { text: this.l("Обновить", "Refresh") }),
    );
    const topbar = h(
      "header",
      { class: "security-topbar" },
      h(
        "div",
        { class: "security-window-dots", attrs: { "aria-hidden": "true" } },
        h("i"),
        h("i"),
        h("i"),
      ),
      h(
        "div",
        { class: "security-topbar-title" },
        h("b", { text: this.l("Центр безопасности", "Security centre") }),
        h("span", { text: this.l("InfinityOS · защита", "InfinityOS · protection") }),
      ),
      h("div", { class: "security-topbar-actions" }, topPill, refreshButton),
    );
    const viewHead = h(
      "header",
      { class: "security-view-head" },
      h("div", {}, this.viewTitle, this.viewText),
      this.viewActions,
    );
    const views = h(
      "div",
      { class: "security-views" },
      viewHead,
      this.statusLine,
      this.jobPanel,
      this.body,
    );
    const main = h("main", { class: "security-main" }, topbar, views);
    replace(this.root, rail, main);
    this.render();
  }

  private async refresh(): Promise<void> {
    if (this.closed) return;
    if (!this.root.isConnected) { this.close(); return; }
    if (this.loading) return;
    this.loading = true;
    this.statusLine.textContent = this.l("Читаем состояние защиты…", "Reading security state…");
    const [status, quarantine, profiles, sessions, rules, schedules, log, firewall, crypto, storage] = await Promise.all([
      this.client.status(), this.client.quarantine(), this.client.profiles(),
      this.client.sessions(), this.client.rules(), this.client.schedules(),
      this.client.log(120), this.client.firewall(), this.client.crypto(),
      this.client.storageStatus(),
    ]);
    this.loading = false;
    if (this.closed || !this.root.isConnected) return;
    if (!status.ok) {
      this.statusLine.textContent = status.error;
      return;
    }
    this.status = asRecord(status.value);
    if (quarantine.ok) this.quarantines = asArray(asRecord(quarantine.value).items).map(asRecord);
    if (profiles.ok) {
      const payload = asRecord(profiles.value);
      this.profiles = asArray(payload.profiles).map(asRecord);
      this.apps = asArray(payload.apps).map(asRecord);
    }
    if (sessions.ok) this.sessions = asArray(asRecord(sessions.value).sessions).map(asRecord);
    if (rules.ok) this.rules = asRecord(rules.value);
    if (schedules.ok) this.schedules = asArray(asRecord(schedules.value).schedules).map(asRecord);
    if (log.ok) this.logLines = asArray(asRecord(log.value).lines).map(asText);
    if (firewall.ok) this.firewall = asRecord(firewall.value);
    if (crypto.ok) this.crypto = asRecord(crypto.value);
    if (storage.ok) this.storage = asRecord(storage.value);
    const job = asRecord(this.status.job);
    this.jobActive = job.active === true;
    this.statusLine.textContent = this.l(
      `Индекс защиты: ${asNumber(this.status.score)} / 100 · операций: ${this.jobActive ? 1 : 0}`,
      `Security score: ${asNumber(this.status.score)} / 100 · jobs: ${this.jobActive ? 1 : 0}`,
    );
    this.render();
  }

  private render(): void {
    const meta: Record<Tab, { ru: string; en: string; dru: string; den: string }> = {
      overview: {
        ru: "Состояние системы",
        en: "System status",
        dru: "Проверка по всем модулям защиты, оценка риска и последние события.",
        den: "All protection modules, the risk score and recent events.",
      },
      antivirus: {
        ru: "Антивирус",
        en: "Antivirus",
        dru: "Проверка файлов, карантин, обновление сигнатур и расписание.",
        den: "File scans, quarantine, signature updates and schedules.",
      },
      rootkits: {
        ru: "Руткиты",
        en: "Rootkits",
        dru: "rkhunter: сигнатуры руткитов, подмена бинарников, скрытые процессы и порты.",
        den: "rkhunter: rootkit signatures, binary replacement, hidden processes and ports.",
      },
      sandbox: {
        ru: "Песочница",
        en: "Sandbox",
        dru: "Изоляция приложений: профили, запуск и активные сессии.",
        den: "Application isolation: profiles, launches and live sessions.",
      },
      integrity: {
        ru: "Целостность",
        en: "Integrity",
        dru: "Эталонные суммы файлов, поиск изменений и восстановление.",
        den: "File checksums, change detection and restoration.",
      },
      audit: {
        ru: "Аудит",
        en: "Audit",
        dru: "Проверка hardening-конфигурации и рекомендации по усилению.",
        den: "Hardening checks and recommendations for the system.",
      },
      rules: {
        ru: "Правила",
        en: "Rules",
        dru: "Сигнатуры malware, собственные YARA-правила и проверки.",
        den: "Malware signatures, custom YARA rules and scans.",
      },
      access: {
        ru: "Контроль доступа",
        en: "Access control",
        dru: "Профили приложений, режимы enforce/complain и ограничения.",
        den: "Application profiles, enforce/complain modes and restrictions.",
      },
      firewall: {
        ru: "Firewall",
        en: "Firewall",
        dru: "Правила сетевого доступа, пресеты и активные соединения.",
        den: "Network access rules, presets and live connections.",
      },
      crypto: {
        ru: "Шифрование",
        en: "Encryption",
        dru: "Шифрование дисков, контейнеры и управление ключами.",
        den: "Disk encryption, containers and key management.",
      },
      storage: {
        ru: "Хранилище",
        en: "Storage",
        dru: "Прозрачное сжатие Btrfs/zstd и зашифрованные папки gocryptfs.",
        den: "Transparent Btrfs/zstd compression and gocryptfs encrypted folders.",
      },
    };
    const info = meta[this.tab];
    this.viewTitle.textContent = this.l(info.ru, info.en);
    this.viewText.textContent = this.l(info.dru, info.den);
    const viewActions: HTMLElement[] = [];
    if (this.tab === "antivirus") {
      viewActions.push(
        this.action(this.l("Обновить базы", "Update signatures"), () => void this.updateSignatures()),
        this.action(this.l("Быстрая проверка", "Quick scan"), () => void this.scan(["~"]), true),
      );
    } else if (this.tab === "rootkits") {
      viewActions.push(
        this.action(this.l("Обновить базы", "Update database"), () => void this.updateRootkits()),
        this.action(this.l("Проверить сейчас", "Scan now"), () => void this.scanRootkits(), true),
      );
    } else if (this.tab === "integrity") {
      viewActions.push(
        this.action(this.l("Проверить", "Check now"), () => void this.integrityScan(), true),
        this.action(this.l("Новый эталон", "New baseline"), () => void this.createBaseline()),
      );
    } else if (this.tab === "audit") {
      viewActions.push(
        this.action(this.l("Запустить аудит", "Run audit"), () => void this.runAudit(), true),
      );
    }
    replace(this.viewActions, ...viewActions);
    const score = asNumber(this.status.score);
    const tools = asRecord(this.status.tools);
    const healthy = score >= 80 && tools.antivirus === true && tools.firewall !== false;
    this.topPill.classList.toggle("good", healthy);
    this.topPill.classList.toggle("warn", !healthy && score > 0);
    this.topPill.classList.toggle("bad", score === 0 && Object.keys(this.status).length > 0);
    this.topPillText.textContent = healthy
      ? this.l("Защита активна", "Protection active")
      : score > 0
        ? this.l("Есть замечания", "Needs attention")
        : this.l("Мониторинг", "Monitoring");
    for (const button of this.root.querySelectorAll<HTMLElement>("[data-security-tab]")) {
      button.classList.toggle("active", button.dataset.securityTab === this.tab);
    }
    switch (this.tab) {
      case "overview": this.renderOverview(); break;
      case "antivirus": this.renderAntivirus(); break;
      case "rootkits": this.renderRootkits(); break;
      case "sandbox": this.renderSandbox(); break;
      case "integrity": this.renderIntegrity(); break;
      case "audit": this.renderAudit(); break;
      case "rules": this.renderRules(); break;
      case "access": this.renderAccess(); break;
      case "firewall": this.renderFirewall(); break;
      case "crypto": this.renderCrypto(); break;
      case "storage": this.renderStorage(); break;
    }
    this.renderJob();
  }

  private card(title: string, subtitle: string, content: HTMLElement[], actions: HTMLElement[] = []): HTMLElement {
    return h("article", { class: "security-card" },
      h("div", { class: "security-card-head" },
        h("div", {}, h("div", { class: "security-card-title", text: title }),
          subtitle === "" ? null : h("div", { class: "security-card-subtitle", text: subtitle })),
        actions.length === 0 ? null : h("div", { class: "security-card-actions" }, ...actions),
      ),
      ...content,
    );
  }

  private action(label: string, run: () => void, primary = false, disabled = false): HTMLButtonElement {
    return h("button", {
      class: primary ? "primary-button" : "ghost-button",
      text: label,
      attrs: { type: "button", ...(disabled ? { disabled: "disabled" } : {}) },
      on: { click: run },
    }) as HTMLButtonElement;
  }

  private checkbox(label: string, checked: boolean, onChange: (value: boolean) => void): HTMLElement {
    const input = h("input", {
      attrs: { type: "checkbox", ...(checked ? { checked: "checked" } : {}) },
      on: { change: () => onChange(input.checked) },
    }) as HTMLInputElement;
    return h("label", { class: "security-check" }, input, h("span", { text: label }));
  }

  private numberInput(placeholder: string, value: string, onChange: (value: string) => void): HTMLInputElement {
    const input = h("input", {
      class: "security-input security-time",
      attrs: { type: "number", min: "0", placeholder },
    }) as HTMLInputElement;
    input.value = value;
    input.addEventListener("input", () => onChange(input.value));
    return input;
  }

  private textInput(placeholder: string, value: string, onChange: (value: string) => void): HTMLInputElement {
    const input = h("input", {
      class: "security-input",
      attrs: { type: "text", placeholder },
    }) as HTMLInputElement;
    input.value = value;
    input.addEventListener("input", () => onChange(input.value));
    return input;
  }

  private stat(label: string, value: string, hint: string, color = ""): HTMLElement {
    return h("div", { class: "security-stat" },
      h("span", { class: "security-stat-label", text: label }),
      h("b", { class: color === "" ? "" : color, text: value }),
      h("span", { class: "security-stat-hint", text: hint }),
    );
  }

  private renderOverview(): void {
    const av = asRecord(this.status.antivirus);
    const sandbox = asRecord(this.status.sandbox);
    const integrity = asRecord(this.status.integrity);
    const audit = asRecord(this.status.audit);
    const rules = asRecord(this.status.rules);
    const access = asRecord(this.status.access);
    const tools = asRecord(this.status.tools);
    const rootkits = asRecord(this.status.rootkits);
    const vulnerabilities = asRecord(this.status.vulnerabilities);
    const vulnReport = asRecord(vulnerabilities.report);
    const rootkitWarnings = asNumber(asRecord(rootkits.last).warnings);
    const rootkitLast = asNumber(asRecord(rootkits.last).time);
    const cveTotal = asNumber(vulnReport.total);
    const cveHigh = asNumber(asRecord(vulnReport.counts).high);
    const cveMedium = asNumber(asRecord(vulnReport.counts).medium);
    const score = asNumber(this.status.score);
    const quarantine = asArray(av.quarantine).length || this.quarantines.length;
    const firewallActive = asBool(this.firewall.active) || asBool(this.firewall.enabled);
    const firewallInstalled = this.firewall.installed !== false && Object.keys(this.firewall).length > 0;
    const cryptoContainers = asArray(this.crypto.containers).length;
    const auditScore = asNumber(asRecord(audit.last).score);
    const changes = asNumber(asRecord(integrity.last).changes);
    const recommendations = this.overviewRecommendations({
      score, av, auditScore, changes, sandbox, access, firewallActive, firewallInstalled,
    });
    replace(this.body,
      this.overviewHero(score, quarantine, av, sandbox),
      h("div", { class: "security-module-grid" },
        this.moduleCard("shield", this.l("Антивирус", "Antivirus"), av.installed === true ? this.l("Активен", "Active") : this.l("Нет", "Missing"), av.installed === true ? "good" : "bad", this.l(`${formatSize(asNumber(av.db_size))} баз · карантин ${quarantine}`, `${formatSize(asNumber(av.db_size))} database · ${quarantine} quarantined`), "antivirus"),
        this.moduleCard("wifi", "Firewall", firewallInstalled ? (firewallActive ? this.l("Активен", "Active") : this.l("Выключен", "Off")) : this.l("Нет", "Missing"), !firewallInstalled ? "warn" : firewallActive ? "good" : "bad", this.l(`${asNumber(rules.rules)} правил`, `${asNumber(rules.rules)} rules`), "firewall"),
        this.moduleCard("layers", this.l("Песочница", "Sandbox"), String(asNumber(sandbox.profiles)), asNumber(sandbox.profiles) > 0 ? "good" : "warn", this.l(`${asNumber(sandbox.sessions)} сессий`, `${asNumber(sandbox.sessions)} sessions`), "sandbox"),
        this.moduleCard("check", this.l("Целостность", "Integrity"), changes === 0 ? this.l("Чисто", "Clean") : String(changes), changes === 0 ? "good" : "warn", this.l("изменений в эталоне", "baseline changes"), "integrity"),
        this.moduleCard("clock", this.l("Аудит", "Audit"), auditScore > 0 ? `${auditScore}/100` : "—", auditScore >= 80 ? "good" : auditScore > 0 ? "warn" : "bad", this.l("hardening-конфигурация", "hardening configuration"), "audit"),
        this.moduleCard("lock", this.l("Доступ", "Access"), asBool(access.apparmor) ? this.l("AppArmor", "AppArmor") : this.l("Нет", "Missing"), asBool(access.apparmor) ? "good" : "bad", this.l(`${asNumber(access.loaded)} профилей`, `${asNumber(access.loaded)} profiles`), "access"),
        this.moduleCard("search", this.l("Руткиты", "Rootkits"), rootkits.installed !== true ? this.l("Нет", "Missing") : rootkitLast === 0 ? this.l("Не проверено", "Not scanned") : rootkitWarnings > 0 ? String(rootkitWarnings) : this.l("Чисто", "Clean"), rootkits.installed !== true ? "bad" : rootkitLast === 0 ? "warn" : rootkitWarnings > 0 ? "warn" : "good", this.l("предупреждений rkhunter", "rkhunter warnings"), "rootkits"),
        this.moduleCard("warning", this.l("Уязвимости", "CVEs"), vulnerabilities.installed === true ? String(cveTotal) : this.l("Нет", "Missing"), vulnerabilities.installed !== true ? "warn" : cveHigh > 0 ? "warn" : cveTotal > 0 ? "info" : "good", this.l(`high ${cveHigh} · medium ${cveMedium}`, `high ${cveHigh} · medium ${cveMedium}`), "audit"),
        this.moduleCard("folder", this.l("Хранилище", "Storage"), String(asArray(this.storage.vaults).length), this.l("зашифрованных папок · Btrfs zstd", "encrypted folders · Btrfs zstd"), asArray(this.storage.vaults).length > 0 ? "good" : "info", "storage"),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.recommendationsCard(recommendations),
        this.card(this.l("Быстрые действия", "Quick actions"), this.l("Запуск защиты в один клик", "One-click protection"), [
          h("div", { class: "security-list" },
            this.quickRow(this.l("Быстрая проверка", "Quick scan"), this.l("домашняя папка", "home folder"), () => void this.scan(["~"])),
            this.quickRow(this.l("Обновить базы", "Update signatures"), this.l("ClamAV / freshclam", "ClamAV / freshclam"), () => void this.updateSignatures()),
            this.quickRow(this.l("Проверить целостность", "Check integrity"), this.l("сравнить с эталоном", "compare with baseline"), () => void this.integrityScan()),
            this.quickRow(this.l("Запустить аудит", "Run audit"), this.l("hardening и рекомендации", "hardening and recommendations"), () => void this.runAudit()),
            this.quickRow(this.l("Firewall", "Firewall"), firewallActive ? this.l("правила активны", "rules active") : this.l("включить защиту сети", "enable network protection"), () => { this.tab = "firewall"; this.render(); }),
          ),
        ]),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.jobCard(),
        this.logCard(),
      ),
    );
  }

  private overviewRecommendations(input: {
    score: number;
    av: Record<string, unknown>;
    auditScore: number;
    changes: number;
    sandbox: Record<string, unknown>;
    access: Record<string, unknown>;
    firewallActive: boolean;
    firewallInstalled: boolean;
  }): { title: string; detail: string; tone: string; tab: Tab; action: () => void }[] {
    const items: { title: string; detail: string; tone: string; tab: Tab; action: () => void }[] = [];
    if (input.av.installed !== true) {
      items.push({
        title: this.l("Установить ClamAV", "Install ClamAV"),
        detail: this.l("Антивирус не найден. Установите clamav из репозитория.", "Antivirus is missing. Install clamav from the repository."),
        tone: "bad", tab: "antivirus", action: () => { this.tab = "antivirus"; this.render(); },
      });
    } else if (asArray(input.av.database).length === 0) {
      items.push({
        title: this.l("Обновить базы сигнатур", "Update signature database"),
        detail: this.l("База не загружена. Запустите freshclam или обновление в приложении.", "The database is not loaded. Run freshclam or update from the app."),
        tone: "warn", tab: "antivirus", action: () => void this.updateSignatures(),
      });
    }
    if (input.auditScore > 0 && input.auditScore < 80) {
      items.push({
        title: this.l("Улучшить hardening", "Improve hardening"),
        detail: this.l(`Оценка аудита ${input.auditScore}/100. Откройте рекомендации и примените безопасные исправления.`, `Audit score ${input.auditScore}/100. Review and apply safe hardening fixes.`),
        tone: "warn", tab: "audit", action: () => void this.runAudit(),
      });
    }
    if (input.changes > 0) {
      items.push({
        title: this.l("Проверить изменения целостности", "Review integrity changes"),
        detail: this.l(`${input.changes} файлов отличаются от эталона.`, `${input.changes} files differ from the baseline.`),
        tone: "warn", tab: "integrity", action: () => { this.tab = "integrity"; this.render(); },
      });
    }
    if (asNumber(input.sandbox.profiles) === 0) {
      items.push({
        title: this.l("Создать профиль песочницы", "Create a sandbox profile"),
        detail: this.l("Изолируйте браузер или мессенджер через Firejail.", "Isolate a browser or messenger with Firejail."),
        tone: "info", tab: "sandbox", action: () => { this.tab = "sandbox"; this.render(); },
      });
    }
    if (input.access.apparmor !== true) {
      items.push({
        title: this.l("Включить AppArmor", "Enable AppArmor"),
        detail: this.l("Профили доступа не активны. Проверьте пакет и службу AppArmor.", "Access profiles are inactive. Check the AppArmor package and service."),
        tone: "bad", tab: "access", action: () => { this.tab = "access"; this.render(); },
      });
    }
    if (input.firewallInstalled && !input.firewallActive) {
      items.push({
        title: this.l("Включить Firewall", "Enable the firewall"),
        detail: this.l("Сетевые правила выключены. Примените пресет защиты.", "Network rules are off. Apply a protection preset."),
        tone: "bad", tab: "firewall", action: () => { this.tab = "firewall"; this.render(); },
      });
    }
    return items;
  }

  private recommendationsCard(items: { title: string; detail: string; tone: string; tab: Tab; action: () => void }[]): HTMLElement {
    if (items.length === 0) {
      return this.card(this.l("Рекомендации", "Recommendations"), this.l("Всё важное уже включено", "Everything important is enabled"), [
        h("div", { class: "security-all-good" }, h("span", { class: "security-all-good-icon" }, icon("check", 22)), h("div", {}, h("b", { text: this.l("Замечаний нет", "No findings") }), h("span", { text: this.l("Продолжайте периодические проверки и обновляйте базы.", "Keep running periodic checks and updating signatures.") }))),
      ]);
    }
    return this.card(this.l("Рекомендации", "Recommendations"), this.l("Что стоит сделать дальше", "What to do next"), [
      h("div", { class: "security-recs" },
        ...items.map((item) => h("div", { class: `security-rec ${item.tone}`.trim() },
          h("span", { class: "security-rec-icon" }, icon(item.tone === "bad" ? "warning" : "info", 14)),
          h("div", { class: "security-rec-copy" }, h("b", { text: item.title }), h("span", { text: item.detail })),
          h("button", { class: "security-text-button", attrs: { type: "button" }, on: { click: item.action } }, h("span", { text: this.l("Открыть", "Open") }), icon("chevronRight", 11)),
        )),
      ),
    ]);
  }

  private moduleCard(iconName: string, title: string, value: string, tone: string, detail: string, tab: Tab): HTMLElement {
    return h("button", {
      class: `security-module ${tone}`.trim(),
      attrs: { type: "button" },
      on: { click: () => this.selectTab(tab) },
    },
      h("span", { class: "security-module-icon" }, icon(iconName, 16)),
      h("span", { class: `security-module-dot ${tone}`.trim() }),
      h("div", { class: "security-module-copy" }, h("b", { text: title }), h("strong", { text: value }), h("span", { text: detail })),
      icon("chevronRight", 12),
    );
  }

  private overviewHero(
    score: number,
    quarantine: number,
    av: Record<string, unknown>,
    sandbox: Record<string, unknown>,
  ): HTMLElement {
    const healthy = score >= 80;
    return h(
      "section",
      { class: "security-card security-hero" },
      h(
        "div",
        { class: "security-hero-row" },
        h(
          "div",
          { class: `security-ring ${healthy ? "good" : "warn"}`, attrs: { style: `--score:${Math.max(0, Math.min(100, score))}` } },
          h("div", { class: "security-ring-inner" }, h("b", { text: String(score) }), h("span", { text: "/100" })),
        ),
        h(
          "div",
          { class: "security-hero-copy" },
          h(
            "span",
            { class: `security-hero-badge ${healthy ? "good" : "warn"}` },
            icon(healthy ? "shield" : "warning", 13),
            h("span", {
              text: healthy
                ? this.l("Защита активна", "Protection active")
                : this.l("Нужно внимание", "Needs attention"),
            }),
          ),
          h("h2", {
            text: healthy
              ? this.l("Система под защитой", "The system is protected")
              : this.l("Проверьте модули защиты", "Review the protection modules"),
          }),
          h("p", {
            text: this.l(
              `Индекс защиты ${score} из 100 · антивирус: ${av.installed === true ? "готов" : "не установлен"} · карантин: ${quarantine} · профилей песочницы: ${asNumber(sandbox.profiles)}.`,
              `Security score ${score} of 100 · antivirus: ${av.installed === true ? "ready" : "missing"} · quarantine: ${quarantine} · sandbox profiles: ${asNumber(sandbox.profiles)}.`,
            ),
          }),
          h(
            "div",
            { class: "security-hero-actions" },
            this.action(this.l("Быстрая проверка", "Quick scan"), () => void this.scan(["~"]), true),
            this.action(this.l("Обновить базы", "Update signatures"), () => void this.updateSignatures()),
            this.action(this.l("Проверить всё", "Run full check"), () => {
              void this.integrityScan();
              void this.runAudit();
            }),
          ),
        ),
        h("div", { class: "security-hero-icon" }, icon("shield", 28)),
      ),
    );
  }

  private quickRow(title: string, subtitle: string, run: () => void): HTMLElement {    return h("div", { class: "security-row" },
      h("div", { class: "security-row-main" }, h("b", { text: title }), h("span", { text: subtitle })),
      this.action(this.l("Запустить", "Run"), run),
    );
  }

  private renderAntivirus(): void {
    const av = asRecord(this.status.antivirus);
    const target = h("input", { class: "security-input", attrs: { type: "text", value: "~" } }) as HTMLInputElement;
    const fileTarget = h("input", { class: "security-input", attrs: { type: "text", placeholder: this.l("путь для проверки", "scan path") } }) as HTMLInputElement;
    const row = this.quarantines.map((item) => {
      const id = asText(item.id);
      return h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: asText(item.original) }),
          h("span", { text: `${asText(item.signature)} · ${formatSize(asNumber(item.size))}` }),
        ),
        h("div", { class: "security-row-actions" },
          this.action(this.l("Восстановить", "Restore"), () => void this.restoreQuarantine(id)),
          this.action(this.l("Удалить", "Delete"), () => void this.deleteQuarantine(id)),
        ),
      );
    });
    replace(this.body,
      h("div", { class: "security-grid three" },
        this.stat(this.l("Движок", "Engine"), av.installed === true ? this.l("Готов", "Ready") : this.l("Нет", "Missing"), asText(av.version) || "—", av.installed === true ? "good" : "bad"),
        this.stat(this.l("Базы", "Signatures"), av.database && asArray(av.database).length > 0 ? this.l("Загружены", "Loaded") : this.l("Нет", "Missing"), `${formatSize(asNumber(av.db_size))} · ${formatDate(asNumber(av.db_date))}`),
        this.stat(this.l("Карантин", "Quarantine"), String(this.quarantines.length), this.l("изолированных файлов", "isolated files")),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Проверка", "Scan"), this.l("антивирусный движок работает локально", "local antivirus engine"), [
          h("div", { class: "security-form-row" }, target,
            this.action(this.l("Быстрая", "Quick"), () => void this.scan([target.value || "~"]), true),
            this.action(this.l("Полная", "Full"), () => void this.scan(["/"]))),
          h("div", { class: "security-form-row" }, fileTarget,
            this.action(this.l("Выбрать папку", "Custom folder"), () => { if (fileTarget.value.trim() !== "") void this.scan([fileTarget.value.trim()]); }),
            this.action(this.l("Обновить базы", "Update signatures"), () => void this.updateSignatures())),
          h("div", { class: "security-check-row" },
            this.checkbox(this.l("Карантин", "Quarantine"), this.avOptions.quarantine, (value) => { this.avOptions.quarantine = value; }),
            this.checkbox(this.l("Архивы", "Archives"), this.avOptions.archives, (value) => { this.avOptions.archives = value; }),
            this.checkbox(this.l("PUA", "PUA"), this.avOptions.pua, (value) => { this.avOptions.pua = value; }),
            this.checkbox(this.l("Симлинки", "Symlinks"), this.avOptions.symlinks, (value) => { this.avOptions.symlinks = value; })),
          h("div", { class: "security-form-row" }, this.numberInput(this.l("Макс. размер, МБ", "Max size, MB"), this.avOptions.maxSize, (value) => { this.avOptions.maxSize = value; })),
          h("div", { class: "security-form-row" }, this.textInput(this.l("Исключения через ;", "Excludes separated by ;"), this.avOptions.excludes, (value) => { this.avOptions.excludes = value; })),
          h("div", { class: "security-actions" },
            this.action(this.l("Пауза", "Pause"), () => void this.pauseJob(true)),
            this.action(this.l("Продолжить", "Resume"), () => void this.pauseJob(false)),
            this.action(this.l("Остановить", "Stop"), () => void this.stopJob())),
          h("p", { class: "security-muted", text: this.l(
            "Полная проверка системы может потребовать прав root; домашняя папка проверяется от пользователя.",
            "A full system scan may require root; the home folder runs as the user.",
          ) }),
        ]),
        this.card(this.l("Карантин", "Quarantine"), this.l("файлы не запускаются", "files are not executable"), [
          row.length === 0 ? h("div", { class: "security-empty", text: this.l("Карантин пуст", "Quarantine is empty") }) : h("div", { class: "security-list" }, ...row),
          h("div", { class: "security-actions" }, this.action(this.l("Очистить карантин", "Clear quarantine"), () => void this.clearQuarantine(), false, row.length === 0)),
        ]),
      ),
      h("div", { style: { marginTop: "14px" } }, this.onaccessCard()),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.scanResultCard(),
        this.card(this.l("Расписание", "Schedule"), this.l("проверки и обновления", "scans and updates"), [this.scheduleList("antivirus")]),
      ),
      h("div", { style: { marginTop: "14px" } }, this.logCard()),
    );
  }

  private scanResultCard(): HTMLElement {
    const result = this.lastScanResult;
    const threats = asArray(result.threats).map(asRecord);
    const scanned = asNumber(result.scanned_lines);
    const rows = threats.map((threat) => h("div", { class: "security-row" },
      h("div", { class: "security-row-main" },
        h("b", { text: asText(threat.path) || this.l("Неизвестный файл", "Unknown file") }),
        h("span", { text: asText(threat.signature) || "FOUND" })),
      h("span", { class: "security-badge bad", text: this.l("угроза", "threat") })));
    return this.card(
      this.l("Результаты проверки", "Scan results"),
      this.lastScanLabel === "" ? this.l("Ещё не было проверки", "No scan has run yet") : this.lastScanLabel,
      [
        h("div", { class: "security-grid two" },
          this.stat(this.l("Угрозы", "Threats"), String(threats.length), this.l("найдено в последней проверке", "found in the last scan"), threats.length > 0 ? "bad" : "good"),
          this.stat(this.l("Строк вывода", "Output lines"), scanned > 0 ? String(scanned) : "—", this.l("просканировано", "scanned"), "info")),
        threats.length === 0
          ? h("div", { class: "security-empty", text: this.lastScanLabel === "" ? this.l("Запустите быструю или полную проверку.", "Run a quick or full scan.") : this.l("Угроз не найдено.", "No threats found.") })
          : h("div", { class: "security-list" }, ...rows),
      ],
    );
  }

  private onaccessCard(): HTMLElement {
    const onaccess = asRecord(this.status.onaccess);
    const daemon = asRecord(onaccess.daemon);
    const scanner = asRecord(onaccess.scanner);
    const running = onaccess.running === true;
    const databaseReady = onaccess.database === true;
    const prevention = onaccess.prevention === true;
    const ready = databaseReady && prevention;
    return this.card(
      this.l("Защита в реальном времени", "Real-time protection"),
      "ClamAV clamonacc",
      [
        h("div", { class: "security-grid three" },
          this.stat("clamd", daemon.active === true ? this.l("Активен", "Active") : this.l("Выключен", "Off"), this.l("сканер-демон", "scan daemon"), daemon.active === true ? "good" : "warn"),
          this.stat("clamonacc", scanner.active === true ? this.l("Активен", "Active") : this.l("Выключен", "Off"), this.l("перехват доступа", "on-access hook"), scanner.active === true ? "good" : "warn"),
          this.stat(this.l("Карантин", "Quarantine"), String(asNumber(onaccess.quarantine)), this.l("файлов on-access", "on-access files")),
        ),
        h("p", { class: "security-muted", text: this.l(
          running && prevention
            ? "OnAccessPrevention включён: заражённые файлы блокируются при открытии."
            : running
              ? "clamonacc работает в режиме оповещения: файлы не блокируются. Для блокировки включите OnAccessPrevention в /etc/clamav/clamd.conf."
              : databaseReady
                ? "Базы ClamAV загружены. Включите защиту; для блокировки также нужен OnAccessPrevention."
                : "Базы ClamAV ещё не загружены — обновите сигнатуры, затем включите защиту.",
          running && prevention
            ? "OnAccessPrevention is enabled: infected files are blocked on open."
            : running
              ? "clamonacc is running in alert mode: files are not blocked. Enable OnAccessPrevention in /etc/clamav/clamd.conf."
              : databaseReady
                ? "ClamAV signatures are loaded. Enable protection; blocking also requires OnAccessPrevention."
                : "ClamAV signatures are not loaded yet. Update them, then enable protection.",
        ) }),
        h("div", { class: "security-actions" },
          running
            ? this.action(this.l("Остановить", "Stop"), () => void this.setOnaccess("stop"))
            : this.action(this.l("Включить", "Enable"), () => void this.setOnaccess("start"), true, !databaseReady || onaccess.installed !== true),
        ),
        h("div", { class: "security-check-row" },
          this.checkbox(
            this.l("Блокировать заражённые файлы", "Block infected files"),
            prevention,
            (value) => void this.setOnaccessConfig("prevention", value),
          ),
          this.checkbox(
            this.l("Проверять /home", "Include /home"),
            asBool(onaccess.include_home),
            (value) => void this.setOnaccessConfig("include_home", value),
          )),
        h("p", { class: "security-muted", text: this.l(
          "Блокировка меняет OnAccessPrevention, охват — OnAccessIncludePath в /etc/clamav/clamd.conf. clamd перезапускается после сохранения.",
          "Blocking changes OnAccessPrevention; the scope changes OnAccessIncludePath in /etc/clamav/clamd.conf. clamd restarts after saving.",
        ) }),
      ],
    );
  }

  private async setOnaccessConfig(key: "prevention" | "include_home", enabled: boolean): Promise<void> {
    if (this.onaccessBusy) return;
    this.onaccessBusy = true;
    const result = await this.client.onaccessConfig(key, enabled);
    this.onaccessBusy = false;
    if (!result.ok) {
      this.options.notify?.(result.error);
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.options.notify?.(asText(payload.error) || this.l("Не удалось изменить конфигурацию", "Could not update the configuration"));
      return;
    }
    this.options.notify?.(this.l("Конфигурация обновлена", "Configuration updated"));
    await this.refresh();
  }

  private renderRootkits(): void {
    const rootkits = asRecord(this.status.rootkits);
    const last = asRecord(rootkits.last);
    const scanned = asNumber(last.time) > 0;
    const warnings = asArray(rootkits.warnings).map(asText);
    const log = asArray(rootkits.log).map(asText);
    replace(this.body,
      h("div", { class: "security-grid three" },
        this.stat(this.l("Движок", "Engine"), rootkits.installed === true ? this.l("Готов", "Ready") : this.l("Нет", "Missing"), asText(rootkits.version) || "rkhunter", rootkits.installed === true ? "good" : "bad"),
        this.stat(this.l("Последняя проверка", "Last scan"), scanned ? formatDate(asNumber(last.time)) : "—", this.l("локальный скан", "local scan")),
        this.stat(this.l("Предупреждения", "Warnings"), scanned ? String(asNumber(last.warnings)) : "—", this.l("подозрительные находки", "suspicious findings"), !scanned || asNumber(last.warnings) > 0 ? "warn" : "good"),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Проверка руткитов", "Rootkit scan"), "rkhunter", [
          h("p", { class: "security-muted", text: this.l("Проверяет сигнатуры руткитов, подмену системных бинарников, скрытые процессы, порты и модули ядра. Первый запуск создаёт эталон.", "Checks rootkit signatures, system binary replacement, hidden processes, ports and kernel modules. The first run creates a baseline.") }),
          h("div", { class: "security-actions" },
            this.action(this.l("Проверить сейчас", "Scan now"), () => void this.scanRootkits(), true),
            this.action(this.l("Обновить базы", "Update database"), () => void this.updateRootkits()),
          ),
          warnings.length === 0
            ? h("div", { class: "security-empty", text: scanned ? this.l("Предупреждений нет", "No warnings") : this.l("Проверка ещё не запускалась", "The scan has not run yet") })
            : h("div", { class: "security-list" }, ...warnings.slice(0, 40).map((line) =>
                h("div", { class: "security-row" }, h("div", { class: "security-row-main" }, h("b", { text: line }))))),
        ]),
        this.card(this.l("Журнал rkhunter", "rkhunter log"), this.l("последние строки", "recent lines"), [
          h("div", { class: "security-log", text: log.length === 0 ? this.l("Журнал пуст", "The log is empty") : log.join("\n") }),
        ]),
      ),
    );
  }

  private vulnerabilityCard(): HTMLElement {
    const vulnerabilities = asRecord(this.status.vulnerabilities);
    const report = asRecord(vulnerabilities.report);
    const advisories = asArray(report.advisories).map(asRecord);
    const counts = asRecord(report.counts);
    const installed = vulnerabilities.installed === true;
    return this.card(this.l("CVE в установленных пакетах", "CVEs in installed packages"), "arch-audit · Arch Security Tracker", [
      h("div", { class: "security-chips" },
        h("span", { class: `security-chip ${asNumber(counts.high) > 0 ? "warn" : "good"}`, text: `high ${asNumber(counts.high)}` }),
        h("span", { class: "security-chip", text: `medium ${asNumber(counts.medium)}` }),
        h("span", { class: "security-chip", text: `low ${asNumber(counts.low)}` }),
        h("span", { class: "security-chip", text: this.l(`всего ${asNumber(report.total)}`, `total ${asNumber(report.total)}`) }),
      ),
      installed
        ? h("div", { class: "security-actions" }, this.action(this.l("Проверить CVE", "Check CVEs"), () => void this.scanVulnerabilities(), true))
        : h("div", { class: "security-empty", text: this.l("arch-audit не установлен", "arch-audit is not installed") }),
      advisories.length === 0
        ? h("div", { class: "security-empty", text: this.l("Проверка ещё не запускалась", "The check has not run yet") })
        : h("div", { class: "security-list" }, ...advisories.slice(0, 40).map((item) => h("div", { class: "security-row" },
            h("div", { class: "security-row-main" },
              h("b", { text: `${asText(item.name)} · ${asArray(item.packages).map(asText).join(", ")}` }),
              h("span", { text: `${asText(item.severity)} · ${asText(item.type)} · ${asArray(item.issues).map(asText).join(", ")}` }),
            ),
            h("span", { class: `security-severity ${asText(item.severity)}`, text: asText(item.severity) }),
          ))),
    ]);
  }

  private usbguardCard(): HTMLElement {
    const usb = asRecord(this.status.usbguard);
    const devices = asArray(usb.devices).map(asRecord);
    const installed = usb.installed === true;
    const active = usb.active === true;
    return this.card(this.l("USBGuard — контроль USB", "USBGuard — USB control"), this.l("allowlist устройств против BadUSB", "device allowlist against BadUSB"), [
      h("div", { class: "security-grid three" },
        this.stat("USBGuard", installed ? (active ? this.l("Активен", "Active") : this.l("Выключен", "Off")) : this.l("Нет", "Missing"), this.l("служба", "service"), !installed ? "warn" : active ? "good" : "warn"),
        this.stat(this.l("Политика", "Policy"), usb.policy === true ? this.l("есть", "present") : this.l("нет", "missing"), "/etc/usbguard/rules.conf", usb.policy === true ? "good" : "warn"),
        this.stat(this.l("Устройства", "Devices"), String(asNumber(usb.count)), this.l(`разрешено ${asNumber(usb.allowed)} · блок ${asNumber(usb.blocked)}`, `allowed ${asNumber(usb.allowed)} · blocked ${asNumber(usb.blocked)}`)),
      ),
      h("div", { class: "security-actions" },
        this.action(this.l("Разрешить текущие устройства", "Allow current devices"), () => void this.generateUsbPolicy(), true, !installed),
        active
          ? this.action(this.l("Остановить", "Stop"), () => void this.setUsbguard("stop"))
          : this.action(this.l("Запустить", "Start"), () => void this.setUsbguard("start"), false, !installed || usb.policy !== true),
        usb.enabled === true
          ? null
          : this.action(this.l("В автозапуск", "Enable at boot"), () => void this.setUsbguard("enable"), false, !installed),
      ),
      h("p", { class: "security-muted", text: this.l("Разрешить/заблокировать сохраняет правило в постоянной политике USBGuard. Без «В автозапуск» служба не работает после перезагрузки.", "Allow/Block writes a permanent USBGuard policy rule. Without “Enable at boot” the service is off after reboot.") }),
      h("p", { class: "security-muted", text: this.l("Сначала разрешите текущие устройства: при пустой политике служба может заблокировать клавиатуру и мышь.", "Allow the current devices first: with an empty policy the service could block your keyboard and mouse.") }),
      devices.length === 0 ? h("div", { class: "security-empty", text: this.l("Устройства не найдены", "No devices found") })
        : h("div", { class: "security-list" }, ...devices.slice(0, 24).map((device) => h("div", { class: "security-row" },
            h("div", { class: "security-row-main" },
              h("b", { text: `${asText(device.name) || asText(device.vendor_product)}${asText(device.serial) ? " · " + asText(device.serial) : ""}` }),
              h("span", { text: `${asText(device.vendor_product)} · ${asText(device.state)}` }),
            ),
            h("div", { class: "security-row-actions" },
              this.action(this.l("Разрешить", "Allow"), () => void this.setUsbDevice(asNumber(device.id), "allow"), false, asText(device.state) === "allow"),
              this.action(this.l("Блок", "Block"), () => void this.setUsbDevice(asNumber(device.id), "block"), false, asText(device.state) === "block"),
            ),
          ))),
    ]);
  }

  private async scanRootkits(): Promise<void> {
    await this.report(await this.client.rootkitsScan(), this.l("Проверка руткитов", "Rootkit scan"));
  }

  private async updateRootkits(): Promise<void> {
    await this.report(await this.client.rootkitsUpdate(), this.l("Обновление rkhunter", "Updating rkhunter"));
  }

  private async setOnaccess(action: "start" | "stop"): Promise<void> {
    const result = await this.client.onaccess(action);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(action === "start"
      ? this.l("Защита в реальном времени включена", "Real-time protection enabled")
      : this.l("Защита в реальном времени остановлена", "Real-time protection stopped"));
    await this.refresh();
  }

  private async generateUsbPolicy(): Promise<void> {
    const confirmed = await this.confirm(
      this.l("Разрешить все текущие USB-устройства?", "Allow all currently connected USB devices?"),
      this.l("Это заменит текущую политику USBGuard. Подключите доверенные устройства заранее.", "This replaces the current USBGuard policy. Connect trusted devices first."),
    );
    if (!confirmed) return;
    const result = await this.client.usbguardGenerate();
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Политика USBGuard создана", "USBGuard policy created"));
    await this.refresh();
  }

  private async setUsbguard(action: string): Promise<void> {
    const result = await this.client.usbguardService(action);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async setUsbDevice(id: number, action: "allow" | "block"): Promise<void> {
    const result = await this.client.usbguardDevice(id, action);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(action === "allow"
      ? this.l("Устройство разрешено", "Device allowed")
      : this.l("Устройство заблокировано", "Device blocked"));
    await this.refresh();
  }

  private async scanVulnerabilities(): Promise<void> {
    await this.report(await this.client.vulnerabilities(), this.l("Проверка CVE", "CVE check"));
  }

  private renderSandbox(): void {
    const sandbox = asRecord(this.status.sandbox);
    const appRows = this.apps.slice(0, 12).map((app) => {
      const id = asText(app.id);
      const name = asText(app.name) || id;
      const select = h("select", { class: "security-select" }) as HTMLSelectElement;
      select.append(h("option", { text: this.l("по умолчанию", "default"), attrs: { value: "" } }));
      for (const profile of this.profiles) {
        const profileName = asText(profile.name);
        select.append(h("option", { text: profileName, attrs: { value: profileName } }));
      }
      return h("div", { class: "security-row" },
        h("div", { class: "security-row-main" }, h("b", { text: name }), h("span", { text: asText(app.command) })),
        h("div", { class: "security-row-actions" }, select,
          this.action(this.l("Запустить", "Launch"), () => void this.launchApp(id, select.value))),
      );
    });
    const sessionRows = this.sessions.map((session) =>
      h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: `PID ${asNumber(session.pid)} · ${asText(session.user)}` }),
          h("span", { text: asText(session.command) })),
        this.action(this.l("Остановить", "Stop"), () => void this.stopSession(asNumber(session.pid))),
      ));
    const profileSelect = h("select", { class: "security-select" }) as HTMLSelectElement;
    const defaultSelect = h("select", { class: "security-select" }) as HTMLSelectElement;
    for (const profile of this.profiles) {
      const name = asText(profile.name);
      profileSelect.append(h("option", { text: name, attrs: { value: name } }));
      defaultSelect.append(h("option", { text: name, attrs: { value: name } }));
    }
    const currentDefault = asText(sandbox.default);
    if (currentDefault === "") {
      defaultSelect.append(h("option", { text: this.l("не задан", "not set"), attrs: { value: "" } }));
    } else if (!this.profiles.some((profile) => asText(profile.name) === currentDefault)) {
      defaultSelect.append(h("option", { text: currentDefault, attrs: { value: currentDefault } }));
    }
    defaultSelect.value = currentDefault;
    defaultSelect.addEventListener("change", () => void this.setDefaultProfile(defaultSelect.value));
    if (this.selectedProfile !== "") profileSelect.value = this.selectedProfile;
    profileSelect.addEventListener("change", () => void this.loadProfile(profileSelect.value));
    const profileText = h("textarea", { class: "security-textarea", attrs: { spellcheck: "false" } }) as HTMLTextAreaElement;
    profileText.value = this.profileContent;
    const newName = h("input", { class: "security-input", attrs: { type: "text", placeholder: this.l("имя нового профиля", "new profile name") } }) as HTMLInputElement;
    replace(this.body,
      h("div", { class: "security-grid three" },
        this.stat(this.l("Песочница", "Sandbox"), sandbox.installed === true ? this.l("Готова", "Ready") : this.l("Нет", "Missing"), asText(sandbox.version) || "—", sandbox.installed === true ? "good" : "bad"),
        this.stat(this.l("Профили", "Profiles"), String(this.profiles.length), this.l("пользовательские и системные", "user and system")),
        this.stat(this.l("Сессии", "Sessions"), String(this.sessions.length), this.l("активные изолированные процессы", "active sandboxed processes")),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Приложения", "Applications"), this.l("запуск в изоляции", "launch isolated"), [
          appRows.length === 0 ? h("div", { class: "security-empty", text: this.l("Приложения не найдены", "No applications found") }) : h("div", { class: "security-list" }, ...appRows),
        ]),
        this.card(this.l("Активные сессии", "Active sessions"), this.l("процессы в песочнице", "sandboxed processes"), [
          sessionRows.length === 0 ? h("div", { class: "security-empty", text: this.l("Активных сессий нет", "No active sessions") }) : h("div", { class: "security-list" }, ...sessionRows),
        ]),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Редактор профиля", "Profile editor"), this.l("пути, сеть, D-Bus, seccomp", "paths, network, D-Bus, seccomp"), [
          h("div", { class: "security-form-row" }, profileSelect,
            this.action(this.l("Загрузить", "Load"), () => void this.loadProfile(profileSelect.value)),
            this.action(this.l("Проверить", "Test"), () => void this.testProfile(profileSelect.value))),
          profileText,
          h("div", { class: "security-actions" },
            this.action(this.l("Сохранить", "Save"), () => void this.saveProfile(profileSelect.value, profileText.value), true),
            this.action(this.l("Удалить", "Delete"), () => void this.deleteProfile(profileSelect.value))),
          h("div", { class: "security-form-row" }, newName,
            this.action(this.l("Создать", "Create"), () => void this.createProfile(newName.value))),
        ]),
        this.card(this.l("По умолчанию", "Defaults"), this.l("для новых приложений", "for new applications"), [
          h("div", { class: "security-row" },
            h("div", { class: "security-row-main" }, h("b", { text: this.l("Профиль по умолчанию", "Default profile") })),
            defaultSelect),
          h("p", { class: "security-muted", text: this.l(
            "Песочница ограничивает приложение на уровне namespaces и дополняет антивирус и контроль целостности.",
            "The sandbox restricts applications with namespaces and complements antivirus and integrity checks.",
          ) }),
        ]),
      ),
      h("div", { style: { marginTop: "14px" } }, this.logCard()),
    );
  }

  private renderIntegrity(): void {
    const integrity = asRecord(this.status.integrity);
    const report = asRecord(integrity.report);
    const roots = h("input", { class: "security-input", attrs: { type: "text", value: "~" } }) as HTMLInputElement;
    const excludes = h("input", { class: "security-input", attrs: { type: "text", value: ".cache; node_modules; .git" } }) as HTMLInputElement;
    const algorithm = h("select", { class: "security-select" }) as HTMLSelectElement;
    for (const name of ["sha256", "sha512", "blake2b"]) {
      algorithm.append(h("option", { text: name, attrs: { value: name } }));
    }
    algorithm.value = this.integrityAlgorithm;
    algorithm.addEventListener("change", () => { this.integrityAlgorithm = algorithm.value; });
    const changed = [
      ...asArray(report.added).map((path) => ({ path: asText(path), kind: this.l("добавлен", "added") })),
      ...asArray(report.changed).map((path) => ({ path: asText(path), kind: this.l("изменён", "changed") })),
      ...asArray(report.removed).map((path) => ({ path: asText(path), kind: this.l("удалён", "removed") })),
    ].slice(0, 100);
    replace(this.body,
      h("div", { class: "security-grid three" },
        this.stat(this.l("Эталон", "Baseline"), integrity.baseline === true ? this.l("Есть", "Ready") : this.l("Нет", "Missing"), `${formatSize(asNumber(integrity.size))} · ${asNumber(integrity.entries)} файлов`, integrity.baseline === true ? "good" : "warn"),
        this.stat(this.l("Последняя проверка", "Last check"), asText(asRecord(integrity.last).detail) || "—", formatDate(asNumber(asRecord(integrity.last).time))),
        this.stat(this.l("Изменения", "Changes"), String(asNumber(asRecord(integrity.last).changes)), this.l("с момента эталона", "since baseline"), (!asRecord(integrity.last).time || asNumber(asRecord(integrity.last).changes) > 0) ? "warn" : "good"),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Проверка целостности", "Integrity check"), this.l("хеши и права файлов", "file hashes and permissions"), [
          h("div", { class: "security-form-row" }, roots, algorithm),
          h("div", { class: "security-form-row" }, excludes),
          h("div", { class: "security-actions" },
            this.action(this.l("Создать эталон", "Create baseline"), () => void this.createBaseline(roots.value, excludes.value, algorithm.value)),
            this.action(this.l("Проверить сейчас", "Check now"), () => void this.integrityScan(roots.value, excludes.value), true)),
          changed.length === 0
            ? h("div", { class: "security-empty", text: this.l("Изменений нет", "No changes") })
            : h("div", { class: "security-list" }, ...changed.map((item) =>
                h("div", { class: "security-row" },
                  h("div", { class: "security-row-main" }, h("b", { text: item.path }), h("span", { text: item.kind }))))),
        ]),
        this.logCard(),
      ),
      h("div", { style: { marginTop: "14px" } },
        this.card(this.l("Расписание", "Schedule"), this.l("проверки целостности", "integrity checks"), [this.scheduleList("integrity")])),
    );
  }

  private renderAudit(): void {
    const audit = asRecord(this.status.audit);
    const report = asRecord(audit.report);
    const findings = asArray(report.findings).map((line) => asText(line));
    replace(this.body,
      h("div", { style: { marginBottom: "14px" } }, this.vulnerabilityCard()),
      h("div", { class: "security-grid three" },
        this.stat(this.l("Индекс", "Score"), String(asNumber(report.score)), this.l("hardening", "hardening"), asNumber(report.score) >= 80 ? "good" : "warn"),
        this.stat(this.l("Проверок", "Checks"), String(findings.length), this.l("рекомендаций", "recommendations")),
        this.stat(this.l("Последний запуск", "Last run"), formatDate(asNumber(report.time)), this.l("локальный аудит", "local audit")),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Аудит", "Audit"), this.l("ядро, сеть, сервисы, права", "kernel, network, services, permissions"), [
          h("div", { class: "security-actions" }, this.action(this.l("Запустить аудит", "Run audit"), () => void this.runAudit(), true)),
          findings.length === 0
            ? h("div", { class: "security-empty", text: this.l("Рекомендаций нет", "No recommendations") })
            : h("div", { class: "security-list" }, ...findings.map((line) =>
                h("div", { class: "security-row" }, h("div", { class: "security-row-main" }, h("b", { text: line }))))),
        ]),
        this.logCard(),
      ),
      h("div", { style: { marginTop: "14px" } },
        this.card(this.l("Расписание", "Schedule"), this.l("регулярный аудит", "regular audits"), [this.scheduleList("audit")])),
    );
  }

  private renderRules(): void {
    const rules = this.rules;
    const files = asArray(rules.files).map(asRecord);
    const report = asRecord(rules.last);
    const target = h("input", { class: "security-input", attrs: { type: "text", value: "~" } }) as HTMLInputElement;
    const editor = h("textarea", { class: "security-textarea", attrs: { spellcheck: "false" } }) as HTMLTextAreaElement;
    editor.value = this.ruleContent || 'rule Suspicious_File {\n  strings:\n    $a = "powershell -enc" nocase\n  condition:\n    $a\n}';
    const name = h("input", { class: "security-input", attrs: { type: "text", placeholder: "custom.yar" } }) as HTMLInputElement;
    const matches = asArray(report.matches).map(asRecord);
    replace(this.body,
      h("div", { class: "security-grid three" },
        this.stat(this.l("Наборы", "Rule sets"), String(files.length), `${asNumber(rules.rules)} ${this.l("правил", "rules")}`),
        this.stat(this.l("Совпадения", "Matches"), String(asNumber(report.count)), this.l("последний скан", "last scan")),
        this.stat(this.l("Движок", "Engine"), rules.installed === true ? this.l("Готов", "Ready") : this.l("Нет", "Missing"), asText(rules.version) || "—", rules.installed === true ? "good" : "bad"),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Сканирование", "Scan"), this.l("правила и цели", "rules and targets"), [
          h("div", { class: "security-form-row" }, target,
            this.action(this.l("Сканировать", "Scan"), () => void this.scanRules(target.value), true)),
          files.length === 0 ? h("div", { class: "security-empty", text: this.l("Правил нет", "No rules") })
            : h("div", { class: "security-list" }, ...files.map((file) =>
                h("div", { class: "security-row" },
                  h("div", { class: "security-row-main" }, h("b", { text: asText(file.name) }), h("span", { text: `${asNumber(file.rules)} ${this.l("правил", "rules")}` })),
                  this.action(this.l("Удалить", "Delete"), () => void this.deleteRule(asText(file.name)), false, file.system === true)))),
          matches.length === 0 ? h("div", { class: "security-empty", text: this.l("Совпадений нет", "No matches") }) : h("div", { class: "security-list" }, ...matches.slice(0, 30).map((match) =>
            h("div", { class: "security-row" }, h("div", { class: "security-row-main" }, h("b", { text: asText(match.rule) }), h("span", { text: asText(match.file) }))))),
        ]),
        this.card(this.l("Редактор правила", "Rule editor"), this.l("синтаксис правил", "rule syntax"), [
          editor,
          h("div", { class: "security-form-row" }, name),
          h("div", { class: "security-actions" },
            this.action(this.l("Сохранить", "Save"), () => void this.saveRule(name.value, editor.value), true)),
        ]),
      ),
      h("div", { style: { marginTop: "14px" } },
        this.card(this.l("Расписание", "Schedule"), this.l("проверки правилами", "rule scans"), [this.scheduleList("rules")])),
      h("div", { style: { marginTop: "14px" } }, this.logCard()),
    );
  }

  private renderAccess(): void {
    const access = asRecord(this.status.access);
    const profiles = asArray(access.profiles).map(asRecord);
    replace(this.body,
      h("div", { style: { marginBottom: "14px" } }, this.usbguardCard()),
      h("div", { class: "security-grid three" },
        this.stat(this.l("Основной контроль", "Primary control"), access.apparmor === true ? this.l("Активен", "Active") : this.l("Нет", "Missing"), this.l("профили и режимы", "profiles and modes"), access.apparmor === true ? "good" : "bad"),
        this.stat(this.l("Enforce", "Enforce"), String(asNumber(access.enforce)), this.l("профилей", "profiles")),
        this.stat(this.l("Complain", "Complain"), String(asNumber(access.complain)), this.l("профилей", "profiles")),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Профили доступа", "Access profiles"), this.l("режим можно изменить", "mode can be changed"), [
          profiles.length === 0 ? h("div", { class: "security-empty", text: this.l("Профили не загружены", "No profiles loaded") })
            : h("div", { class: "security-list" }, ...profiles.slice(0, 40).map((profile) => {
                const profileName = asText(profile.name);
                const select = h("select", { class: "security-select" }) as HTMLSelectElement;
                for (const mode of ["enforce", "complain", "disable"]) {
                  select.append(h("option", { text: mode, attrs: { value: mode } }));
                }
                select.value = asText(profile.mode) || "enforce";
                select.addEventListener("change", () => void this.setAccessMode(profileName, select.value));
                return h("div", { class: "security-row" },
                  h("div", { class: "security-row-main" }, h("b", { text: profileName }), h("span", { text: asText(profile.mode) })),
                  select);
              })),
          h("div", { class: "security-actions" }, this.action(this.l("Перезагрузить", "Reload"), () => void this.reloadAccess())),
        ]),
        this.card(this.l("Альтернативный контроль", "Alternative control"), this.l("состояние LSM", "LSM state"), [
          h("div", { class: "security-row" },
            h("div", { class: "security-row-main" }, h("b", { text: asText(access.selinux) || this.l("Не включён", "Not enabled") }), h("span", { text: this.l("требует отдельной политики и ядра", "requires a separate policy and kernel") }))),
          h("p", { class: "security-muted", text: this.l(
            "Основной контроль доступа ограничивает приложение на уровне ядра и дополняет песочницу.",
            "The primary access control restricts applications at kernel level and complements the sandbox.",
          ) }),
        ]),
      ),
      h("div", { style: { marginTop: "14px" } }, this.logCard()),
    );
  }

  private async pollStorage(): Promise<void> {
    if (this.closed || this.storagePolling) return;
    if (!this.root.isConnected) { this.close(); return; }
    if (!this.pollingAllowed(asRecord(this.storage.job).active === true)) return;
    this.storagePolling = true;
    const result = await this.client.storageStatus();
    this.storagePolling = false;
    if (this.closed) return;
    if (!this.root.isConnected) { this.close(); return; }
    if (!result.ok) return;
    const payload = asRecord(result.value);
    const previous = asRecord(this.storage.job).active === true;
    this.storage = payload;
    const active = asRecord(payload.job).active === true;
    if (this.tab !== "storage") return;
    if (active) {
      const job = asRecord(payload.job);
      const bar = this.root.querySelector<HTMLElement>("[data-storage-bar]");
      const phase = this.root.querySelector<HTMLElement>("[data-storage-phase]");
      const percent = this.root.querySelector<HTMLElement>("[data-storage-percent]");
      if (bar !== null) bar.style.width = `${Math.max(3, asNumber(job.percent))}%`;
      if (phase !== null) phase.textContent = asText(job.phase) || this.l("Сжатие…", "Compressing…");
      if (percent !== null) percent.textContent = `${Math.round(asNumber(job.percent))}%`;
      return;
    }
    if (previous) {
      const error = asText(asRecord(payload.job).error);
      if (error !== "") this.options.notify?.(error);
      await this.loadStorageInfo();
      this.render();
    }
  }

  private async loadStorageInfo(): Promise<void> {
    if (this.storagePath.trim() === "") return;
    const result = await this.client.storageInfo(this.storagePath.trim());
    if (result.ok) this.storageInfo = asRecord(result.value);
    else this.options.notify?.(result.error);
    if (this.tab === "storage") this.render();
  }

  private async setStoragePath(path: string): Promise<void> {
    this.storagePath = path;
    await this.loadStorageInfo();
  }

  private async compressEnable(): Promise<void> {
    const result = await this.client.storageCompressEnable(this.storagePath.trim(), this.storageAlgorithm);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.storageInfo = asRecord(result.value);
    this.options.notify?.(this.l(`Сжатие ${this.storageAlgorithm} включено`, `${this.storageAlgorithm} compression enabled`));
    this.render();
  }

  private async compressExisting(): Promise<void> {
    const confirmed = await this.confirm(
      this.l("Сжать существующие файлы?", "Compress existing files?"),
      this.storagePath,
    );
    if (!confirmed) return;
    const result = await this.client.storageCompressExisting(this.storagePath.trim(), this.storageAlgorithm);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.storage = { ...this.storage, job: asRecord(result.value).job };
    this.options.notify?.(this.l("Сжатие запущено", "Compression started"));
    this.render();
  }

  private async btrfsStatus(): Promise<void> {
    const result = await this.client.btrfsStatus(this.storagePath.trim() || "/");
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const payload = asRecord(result.value);
    this.btrfsOutput = asText(payload.output) || asText(payload.error);
    this.render();
  }

  private async scrub(action: "start" | "cancel"): Promise<void> {
    const confirmed = await this.confirm(
      action === "start"
        ? this.l("Запустить Btrfs scrub?", "Start Btrfs scrub?")
        : this.l("Остановить Btrfs scrub?", "Cancel Btrfs scrub?"),
      action === "start"
        ? `${this.storagePath} · ${this.l("проверка всех блоков может занять долгое время", "checking every block can take a long time")}`
        : this.storagePath,
    );
    if (!confirmed) return;
    const result = action === "start"
      ? await this.client.scrubStart(this.storagePath.trim() || "/")
      : await this.client.scrubCancel(this.storagePath.trim() || "/");
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const payload = asRecord(result.value);
    this.btrfsOutput = asText(payload.output) || asText(payload.error);
    this.options.notify?.(this.l("Scrub: команда выполнена", "Scrub command finished"));
    this.render();
  }

  private async balance(action: "start" | "cancel"): Promise<void> {
    const confirmed = await this.confirm(
      action === "start"
        ? this.l("Запустить Btrfs balance?", "Start Btrfs balance?")
        : this.l("Остановить Btrfs balance?", "Cancel Btrfs balance?"),
      `${this.storagePath} · dusage=${this.btrfsUsage}%` +
        (action === "start"
          ? ` · ${this.l("balance перераспределяет блоки и может занять долгое время", "balance rewrites block groups and can take a long time")}`
          : ""),
    );
    if (!confirmed) return;
    const result = action === "start"
      ? await this.client.balanceStart(this.storagePath.trim() || "/", this.btrfsUsage)
      : await this.client.balanceCancel(this.storagePath.trim() || "/");
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const payload = asRecord(result.value);
    this.btrfsOutput = asText(payload.output) || asText(payload.error);
    this.options.notify?.(this.l("Balance: команда выполнена", "Balance command finished"));
    this.render();
  }

  private async createVault(name: string, cipher: string, mount: string, password: string, confirmPassword: string): Promise<void> {
    if (cipher.trim() === "" || mount.trim() === "") {
      this.options.notify?.(this.l("Укажите папки хранилища и монтирования", "Enter the vault and mount folders"));
      return;
    }
    if (password !== confirmPassword) {
      this.options.notify?.(this.l("Пароли не совпадают", "Passwords do not match"));
      return;
    }
    const confirmed = await this.confirm(
      this.l("Создать зашифрованное хранилище?", "Create an encrypted vault?"),
      `${cipher} → ${mount}`,
    );
    if (!confirmed) return;
    const result = await this.client.vaultInit(name.trim(), cipher.trim(), mount.trim(), password);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const status = await this.client.storageStatus();
    if (status.ok) this.storage = asRecord(status.value);
    this.options.notify?.(this.l("Хранилище создано", "Vault created"));
    this.render();
  }

  private async mountVault(cipher: string, mount: string, password: string): Promise<void> {
    if (password === "") { this.options.notify?.(this.l("Введите пароль", "Enter the password")); return; }
    const result = await this.client.vaultMount(cipher, mount, password);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const status = await this.client.storageStatus();
    if (status.ok) this.storage = asRecord(status.value);
    this.options.notify?.(this.l("Хранилище открыто", "Vault mounted"));
    this.render();
  }

  private async unmountVault(mount: string): Promise<void> {
    const result = await this.client.vaultUnmount(mount);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const status = await this.client.storageStatus();
    if (status.ok) this.storage = asRecord(status.value);
    this.options.notify?.(this.l("Хранилище закрыто", "Vault unmounted"));
    this.render();
  }

  private async changeVaultPassword(cipher: string, oldPassword: string, newPassword: string, repeatPassword: string): Promise<void> {
    if (cipher === "") { this.options.notify?.(this.l("Выберите хранилище", "Select a vault")); return; }
    if (newPassword.length < 6) { this.options.notify?.(this.l("Новый пароль должен быть не короче 6 символов", "The new password must be at least 6 characters")); return; }
    if (newPassword !== repeatPassword) { this.options.notify?.(this.l("Пароли не совпадают", "Passwords do not match")); return; }
    const confirmed = await this.confirm(
      this.l("Сменить пароль хранилища?", "Change the vault password?"),
      cipher,
    );
    if (!confirmed) return;
    const result = await this.client.vaultPasswd(cipher, oldPassword, newPassword);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Пароль хранилища изменён", "Vault password changed"));
  }

  private async pickFolder(): Promise<string> {
    try {
      const output = await this.options.run([
        "zenity", "--file-selection", "--directory",
        "--title=InfinityOS: выберите папку",
      ]);
      const path = output.trim().split("\n").pop() || "";
      return path.startsWith("/") ? path : "";
    } catch {
      return "";
    }
  }

  private renderStorage(): void {
    const vaults = asArray(this.storage.vaults).map(asRecord);
    const info = this.storageInfo;
    const stats = asRecord(info.stats);
    const btrfs = info.btrfs === true;
    const disk = asNumber(stats.disk);
    const uncompressed = asNumber(stats.uncompressed);
    const saved = Math.max(0, uncompressed - disk);
    const job = asRecord(this.storage.job);
    const pathInput = h("input", {
      class: "security-input", attrs: { type: "text", value: this.storagePath, spellcheck: "false" },
    }) as HTMLInputElement;
    pathInput.addEventListener("input", () => { this.storagePath = pathInput.value; });
    const algorithm = h("select", { class: "security-select" }) as HTMLSelectElement;
    for (const value of ["zstd", "lzo", "zlib"]) {
      algorithm.append(h("option", { attrs: { value, ...(value === this.storageAlgorithm ? { selected: "selected" } : {}) }, text: value }));
    }
    algorithm.addEventListener("change", () => { this.storageAlgorithm = algorithm.value; });
    const compressionCard = this.card(
      this.l("Прозрачное сжатие", "Transparent compression"),
      this.l("Btrfs + zstd: новые файлы сжимаются автоматически", "Btrfs + zstd: new files are compressed automatically"),
      [
        h("div", { class: "security-form-row" }, pathInput,
          this.action(this.l("Обзор", "Browse"), () => void this.pickFolder().then((path) => { if (path !== "") { this.storagePath = path; pathInput.value = path; void this.loadStorageInfo(); } }))),
        h("div", { class: "security-form-row" },
          this.action(this.l("Проверить", "Check"), () => void this.loadStorageInfo(), true)),
        h("div", { class: "security-chips" },
          h("span", { class: `security-chip ${btrfs ? "good" : ""}`.trim(), text: asText(info.fstype) || this.l("ФС не определена", "Unknown filesystem") }),
          h("span", { class: "security-chip", text: btrfs ? this.l("Btrfs поддерживает сжатие", "Btrfs compression available") : this.l("только Btrfs", "Btrfs only") }),
          info.compression ? h("span", { class: "security-chip good", text: `compression=${asText(info.compression)}` }) : null),
        btrfs
          ? h("div", { class: "security-grid three", style: { marginTop: "10px" } },
              this.stat(this.l("На диске", "On disk"), formatSize(disk), this.l("после сжатия", "after compression")),
              this.stat(this.l("Без сжатия", "Uncompressed"), formatSize(uncompressed), this.l("исходный объём", "original size")),
              this.stat(this.l("Сэкономлено", "Saved"), formatSize(saved), `${asText(stats.percent) || "0%"} · ratio ${disk > 0 ? (uncompressed / disk).toFixed(1) : "—"}`))
          : h("div", { class: "security-warning", text: this.l("Прозрачное сжатие новых файлов работает только на Btrfs. На ext4/XFS используйте архивы.", "Transparent compression only works on Btrfs. Use archives on ext4/XFS.") }),
        h("div", { class: "security-form-row" }, algorithm,
          this.action(this.l("Включить сжатие", "Enable compression"), () => void this.compressEnable(), true, !btrfs),
          this.action(this.l("Сжать существующие", "Compress existing"), () => void this.compressExisting(), false, !btrfs || job.active === true)),
        h("p", { class: "security-muted", text: this.l("Новые файлы внутри папки наследуют compression=zstd. «Сжать существующие» пересжимает уже записанные данные.", "New files inherit compression=zstd. “Compress existing” recompresses already written data.") }),
        h("div", { class: `security-storage-progress ${job.active === true ? "active" : ""}`.trim() },
          h("div", { class: "security-form-row" }, h("b", { text: asText(job.phase) || this.l("Сжатие…", "Compressing…"), attrs: { "data-storage-phase": "true" } }),
            h("span", { text: `${Math.round(asNumber(job.percent))}%`, attrs: { "data-storage-percent": "true" } })),
          h("div", { class: "security-progress" }, h("span", { attrs: { "data-storage-bar": "true", style: `width:${Math.max(3, asNumber(job.percent))}%` } }))),
      ],
    );
    const vaultRows = vaults.map((vault) => {
      const cipher = asText(vault.cipher);
      const mount = asText(vault.mount);
      const mounted = vault.mounted === true;
      const password = h("input", {
        class: "security-input security-vault-password",
        attrs: { type: "password", placeholder: this.l("пароль", "password") },
      }) as HTMLInputElement;
      return h("div", { class: "security-row security-vault-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: asText(vault.name) || cipher }),
          h("span", { text: `${cipher} → ${mount}` })),
        h("span", { class: `security-chip ${mounted ? "good" : ""}`.trim(), text: mounted ? this.l("открыто", "mounted") : this.l("закрыто", "locked") }),
        mounted
          ? this.action(this.l("Закрыть", "Unmount"), () => void this.unmountVault(mount))
          : this.action(this.l("Открыть", "Mount"), () => void this.mountVault(cipher, mount, password.value), true),
        mounted ? null : password,
      );
    });
    const nameInput = h("input", { class: "security-input", attrs: { type: "text", placeholder: this.l("Имя хранилища", "Vault name") } }) as HTMLInputElement;
    const cipherInput = h("input", { class: "security-input", attrs: { type: "text", value: "/home/infinity/Vaults/private", spellcheck: "false" } }) as HTMLInputElement;
    const mountInput = h("input", { class: "security-input", attrs: { type: "text", value: "/home/infinity/Vaults/private-open", spellcheck: "false" } }) as HTMLInputElement;
    const passwordInput = h("input", { class: "security-input", attrs: { type: "password", placeholder: this.l("Пароль", "Password") } }) as HTMLInputElement;
    const confirmInput = h("input", { class: "security-input", attrs: { type: "password", placeholder: this.l("Повторите пароль", "Repeat password") } }) as HTMLInputElement;
    const vaultCard = this.card(
      this.l("Зашифрованные папки", "Encrypted folders"),
      this.l("gocryptfs: файлы на диске зашифрованы, доступ через точку монтирования", "gocryptfs: files are encrypted at rest and readable through a mountpoint"),
      [
        vaults.length === 0
          ? h("div", { class: "security-empty", text: this.l("Зашифрованных папок пока нет", "No encrypted folders yet") })
          : h("div", { class: "security-list" }, ...vaultRows),
        h("details", { class: "security-vault-create" },
          h("summary", { text: this.l("Новое зашифрованное хранилище", "New encrypted vault") }),
          h("div", { class: "security-form-row" }, nameInput),
          h("div", { class: "security-form-row" }, cipherInput,
            this.action(this.l("Обзор", "Browse"), () => void this.pickFolder().then((path) => { if (path !== "") cipherInput.value = path; }))),
          h("div", { class: "security-form-row" }, mountInput,
            this.action(this.l("Обзор", "Browse"), () => void this.pickFolder().then((path) => { if (path !== "") mountInput.value = path; }))),
          h("div", { class: "security-form-row" }, passwordInput, confirmInput),
          h("div", { class: "security-actions" },
            this.action(this.l("Создать хранилище", "Create vault"), () => void this.createVault(nameInput.value, cipherInput.value, mountInput.value, passwordInput.value, confirmInput.value), true)),
          h("p", { class: "security-muted", text: this.l("Пароль не сохраняется на диске. Для доступа к файлам откройте хранилище в этой вкладке.", "The password is not stored on disk. Mount the vault here to access its files.") }),
        ),
        h("details", { class: "security-vault-create" },
          h("summary", { text: this.l("Сменить пароль хранилища", "Change vault password") }),
          (() => {
            const select = h("select", { class: "security-select" }) as HTMLSelectElement;
            select.append(h("option", { attrs: { value: "" }, text: this.l("Выберите хранилище", "Select a vault") }));
            for (const vault of vaults) {
              const cipher = asText(vault.cipher);
              if (cipher === "") continue;
              select.append(h("option", {
                attrs: { value: cipher },
                text: `${asText(vault.name) || cipher} → ${asText(vault.mount)}`,
              }));
            }
            const oldPassword = h("input", { class: "security-input", attrs: { type: "password", placeholder: this.l("Текущий пароль", "Current password") } }) as HTMLInputElement;
            const newPassword = h("input", { class: "security-input", attrs: { type: "password", placeholder: this.l("Новый пароль", "New password") } }) as HTMLInputElement;
            const repeatPassword = h("input", { class: "security-input", attrs: { type: "password", placeholder: this.l("Повторите новый пароль", "Repeat new password") } }) as HTMLInputElement;
            const changeButton = this.action(this.l("Сменить пароль", "Change password"), () => void this.changeVaultPassword(
              select.value, oldPassword.value, newPassword.value, repeatPassword.value,
            ), true, true) as HTMLButtonElement;
            select.addEventListener("change", () => { changeButton.disabled = select.value === ""; });
            return h("div", {},
              h("div", { class: "security-form-row" }, select),
              h("div", { class: "security-form-row" }, oldPassword, newPassword, repeatPassword),
              h("div", { class: "security-actions" }, changeButton),
              h("p", { class: "security-muted", text: this.l("Старый пароль нужен для перешифровки gocryptfs.conf. Новый пароль не сохраняется.", "The old password is required to re-encrypt gocryptfs.conf. The new password is not stored.") }),
            );
          })(),
        ),
      ],
    );
    const usageInput = h("input", {
      class: "security-input",
      attrs: { type: "number", min: "0", max: "100", value: String(this.btrfsUsage) },
    }) as HTMLInputElement;
    usageInput.addEventListener("input", () => {
      const value = Number(usageInput.value);
      if (Number.isFinite(value)) this.btrfsUsage = Math.min(100, Math.max(0, Math.round(value)));
    });
    const btrfsCard = btrfs
      ? this.card(
          this.l("Обслуживание Btrfs", "Btrfs maintenance"),
          this.l(
            "Scrub проверяет контрольные суммы всех блоков, balance перераспределяет группы блоков",
            "Scrub verifies every block checksum, balance rewrites block groups",
          ),
          [
            h("div", { class: "security-form-row" },
              this.action(this.l("Статус scrub", "Scrub status"), () => void this.btrfsStatus()),
              this.action(this.l("Запустить scrub", "Start scrub"), () => void this.scrub("start"), true),
              this.action(this.l("Остановить scrub", "Cancel scrub"), () => void this.scrub("cancel"))),
            h("div", { class: "security-form-row" }, usageInput,
              this.action(this.l("Balance (dusage)", "Balance (dusage)"), () => void this.balance("start"), true),
              this.action(this.l("Остановить balance", "Cancel balance"), () => void this.balance("cancel"))),
            h("p", { class: "security-muted", text: this.l(
              "dusage — минимальная заполненность группы блоков в процентах: balance переписывает только группы ниже порога.",
              "dusage is the minimum block-group usage in percent: balance only rewrites groups below the threshold.",
            ) }),
            ...(this.btrfsOutput === ""
              ? []
              : [h("pre", { class: "security-output", text: this.btrfsOutput })]),
          ],
        )
      : null;
    replace(this.body,
      btrfsCard,
      h("div", { class: "security-grid two" }, compressionCard, vaultCard),
    );
  }

  private renderFirewall(): void {
    const fw = this.firewall;
    const installed = fw.installed === true;
    const active = fw.active === true;
    const preset = asText(fw.preset) || "off";
    const rules = asArray(fw.rules).map(asRecord);
    const presets = asArray(fw.presets).map(asRecord);
    const presetSelect = h("select", { class: "security-select" }) as HTMLSelectElement;
    for (const item of presets) {
      presetSelect.append(h("option", {
        text: asText(item.label) || asText(item.id),
        attrs: { value: asText(item.id) },
      }));
    }
    presetSelect.value = preset;
    const action = h("select", { class: "security-select" }) as HTMLSelectElement;
    action.append(h("option", { text: this.l("Разрешить", "Allow"), attrs: { value: "allow" } }));
    action.append(h("option", { text: this.l("Заблокировать", "Block"), attrs: { value: "block" } }));
    const proto = h("select", { class: "security-select" }) as HTMLSelectElement;
    for (const value of ["tcp", "udp", "both"]) {
      proto.append(h("option", { text: value, attrs: { value } }));
    }
    const port = h("input", { class: "security-input", attrs: { type: "text", placeholder: this.l("порт или диапазон", "port or range") } }) as HTMLInputElement;
    const comment = h("input", { class: "security-input", attrs: { type: "text", placeholder: this.l("комментарий", "comment") } }) as HTMLInputElement;
    const apply = async (nextPreset: string, nextRules: Record<string, unknown>[]): Promise<void> => {
      const result = await this.client.firewallApply(nextPreset, nextRules);
      if (!result.ok) { this.options.notify?.(result.error); return; }
      this.options.notify?.(this.l("Правила firewall применены", "Firewall rules applied"));
      await this.refresh();
    };
    const ruleRows = rules.map((rule) => {
      const id = asText(rule.id);
      return h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: `${asText(rule.action)} ${asText(rule.proto)} ${asText(rule.port)}` }),
          h("span", { text: asText(rule.comment) || "—" })),
        this.action(this.l("Удалить", "Delete"), () => {
          void apply(preset, rules.filter((item) => asText(item.id) !== id));
        }));
    });
    replace(this.body,
      h("div", { class: "security-grid three" },
        this.stat(this.l("Firewall", "Firewall"), installed ? (active ? this.l("Активен", "Active") : this.l("Не применён", "Not applied")) : this.l("Нет", "Missing"), this.l("nftables", "nftables"), installed && active ? "good" : "warn"),
        this.stat(this.l("Профиль", "Profile"), preset, asText(presets.find((item) => asText(item.id) === preset)?.note) || "—"),
        this.stat(this.l("Правил", "Rules"), String(rules.length), this.l("пользовательские", "custom")),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Политика", "Policy"), this.l("входящие соединения", "incoming connections"), [
          h("div", { class: "security-form-row" }, presetSelect,
            this.action(this.l("Применить", "Apply"), () => void apply(presetSelect.value, rules), true),
            this.action(this.l("Выключить", "Disable"), () => {
              void this.client.firewallDisable().then((result) => {
                if (!result.ok) { this.options.notify?.(result.error); return; }
                void this.refresh();
              });
            })),
          h("p", { class: "security-muted", text: this.l(
            "Всегда разрешены loopback, ответы, DHCP и ICMP. Домашний профиль дополнительно разрешает mDNS.",
            "Loopback, replies, DHCP and ICMP are always allowed. The home profile also allows mDNS.",
          ) }),
          h("p", { class: "security-muted", text: this.l(
            "Правила сохраняются в /etc/infinityos/firewall.nft и применяются при загрузке.",
            "Rules are stored in /etc/infinityos/firewall.nft and applied at boot.",
          ) }),
        ]),
        this.card(this.l("Активный ruleset", "Active ruleset"), this.l("только чтение", "read-only"), [
          h("pre", { class: "security-ruleset", text: asText(fw.ruleset) || this.l("Правила ещё не применены", "No rules applied yet") }),
        ]),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Правила", "Rules"), this.l("порты и протоколы", "ports and protocols"), [
          ruleRows.length === 0 ? h("div", { class: "security-empty", text: this.l("Пользовательских правил нет", "No custom rules") }) : h("div", { class: "security-list" }, ...ruleRows),
          h("div", { class: "security-form-row" }, action, proto, port),
          h("div", { class: "security-form-row" }, comment,
            this.action(this.l("Добавить правило", "Add rule"), () => {
              if (port.value.trim() === "") return;
              const next = [...rules, {
                id: `rule-${Date.now()}`, action: action.value, proto: proto.value,
                port: port.value.trim(), comment: comment.value.trim(), enabled: true,
              }];
              void apply(preset, next);
            }, true)),
        ]),
        this.logCard(),
      ),
    );
  }

  private async inspectCrypto(path: string): Promise<void> {
    if (path === "") return;
    const result = await this.client.cryptoInventory(path);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.options.notify?.(asText(payload.error) || this.l("Не удалось прочитать LUKS", "Could not read LUKS"));
      return;
    }
    this.cryptoDetails = payload;
    this.cryptoDetailsPath = path;
    this.render();
  }

  private async cryptoFeedback(result: SecurityResult<unknown>, success: string): Promise<void> {
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.options.notify?.(asText(payload.error) || this.l("Операция не удалась", "The operation failed"));
      return;
    }
    this.options.notify?.(success);
    await this.refresh();
    if (this.cryptoDetailsPath !== "") {
      const details = await this.client.cryptoInventory(this.cryptoDetailsPath);
      if (details.ok) {
        const value = asRecord(details.value);
        if (value.ok !== false) this.cryptoDetails = value;
      }
    }
    this.render();
  }

  private async cryptoFido(action: "enroll" | "wipe"): Promise<void> {
    const path = this.cryptoDetailsPath;
    if (path === "") return;
    const secret = window.prompt(this.l("Пароль LUKS", "LUKS password"), "");
    if (secret === null || secret === "") return;
    const result = await this.client.cryptoFido2(path, secret, action);
    await this.cryptoFeedback(
      result,
      action === "enroll"
        ? this.l("FIDO2-ключ записан", "FIDO2 key enrolled")
        : this.l("FIDO2-ключ удалён", "FIDO2 key removed"),
    );
  }

  private async cryptoRemoveSlot(): Promise<void> {
    const keyslots = asArray(this.cryptoDetails.keyslots).map(asRecord);
    const fallback = keyslots.length > 0 ? asText(keyslots[0]?.id) : "0";
    const value = window.prompt(this.l("Номер слота для удаления", "Slot to remove"), fallback);
    if (value === null) return;
    const slot = Number(value);
    if (!Number.isInteger(slot)) return;
    await this.removeCryptoSlot(slot);
  }

  private async removeCryptoSlot(slot: number): Promise<void> {
    const path = this.cryptoDetailsPath;
    if (path === "") return;
    const secret = window.prompt(this.l("Пароль LUKS", "LUKS password"), "");
    if (secret === null || secret === "") return;
    const confirmed = await this.confirm(
      this.l(`Удалить слот ${slot}?`, `Remove slot ${slot}?`),
      this.l("Слот будет уничтожен. Убедитесь, что останется другой способ разблокировки.",
             "The slot is destroyed. Make sure another unlock method remains."),
    );
    if (!confirmed) return;
    const result = await this.client.cryptoRemoveSlot(path, secret, slot);
    await this.cryptoFeedback(result, this.l(`Слот ${slot} удалён`, `Slot ${slot} removed`));
  }

  private async cryptoConvert(): Promise<void> {
    const path = this.cryptoDetailsPath;
    if (path === "") return;
    const confirmed = await this.confirm(
      this.l("Конвертировать заголовок в LUKS2?", "Convert the header to LUKS2?"),
      this.l("Устройство должно быть отмонтировано. Сначала сделайте резервную копию заголовка.",
             "The device must be unmounted. Back up the header first."),
    );
    if (!confirmed) return;
    const result = await this.client.cryptoConvert(path);
    await this.cryptoFeedback(result, this.l("Заголовок сконвертирован в LUKS2", "Header converted to LUKS2"));
    await this.inspectCrypto(path);
  }

  private async cryptoReencryptStart(): Promise<void> {
    const path = this.cryptoDetailsPath;
    if (path === "") return;
    const keyslots = asArray(this.cryptoDetails.keyslots).map(asRecord);
    const fallback = keyslots.length > 0 ? asText(keyslots[0]?.id) : "0";
    const value = window.prompt(this.l("Слот с паролем для доступа", "Keyslot with the passphrase"), fallback);
    if (value === null) return;
    const slot = Number(value);
    if (!Number.isInteger(slot) || slot < 0) return;
    const secret = window.prompt(this.l("Пароль LUKS", "LUKS password"), "");
    if (secret === null || secret === "") return;
    const confirmed = await this.confirm(
      this.l("Перешифровать устройство?", "Re-encrypt the device?"),
      this.l("Все данные будут перезаписаны. Не выключайте питание и не извлекайте диск. Сделайте резервную копию.",
             "All data will be rewritten. Do not power off or unplug the drive. Make a backup."),
    );
    if (!confirmed) return;
    const result = await this.client.cryptoReencrypt(path, secret, slot);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.options.notify?.(asText(payload.error) || this.l("Перешифрование не запущено", "Re-encryption did not start"));
      return;
    }
    this.options.notify?.(this.l("Перешифрование запущено", "Re-encryption started"));
    this.reencryptStatus = { active: true, percent: 0, phase: this.l("запуск", "starting") };
    this.render();
    this.startReencryptPolling();
  }

  private async cryptoReencryptCancel(): Promise<void> {
    const result = await this.client.cryptoReencryptCancel();
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Останавливаю перешифрование", "Stopping re-encryption"));
  }

  private stopReencryptPolling(): void {
    if (this.reencryptTimer !== undefined) {
      window.clearInterval(this.reencryptTimer);
      this.reencryptTimer = undefined;
    }
  }

  private startReencryptPolling(): void {
    if (this.closed || this.reencryptTimer !== undefined) return;
    this.reencryptTimer = window.setInterval(() => void this.refreshReencrypt(), 2000);
    void this.refreshReencrypt();
  }

  private async refreshReencrypt(): Promise<void> {
    if (this.closed) {
      this.stopReencryptPolling();
      return;
    }
    if (this.reencryptBusy) return;
    this.reencryptBusy = true;
    const result = await this.client.cryptoReencryptStatus();
    this.reencryptBusy = false;
    if (this.closed || !this.root.isConnected) {
      this.stopReencryptPolling();
      return;
    }
    if (!result.ok) {
      this.stopReencryptPolling();
      return;
    }
    const status = asRecord(result.value);
    this.reencryptStatus = status;
    const percent = Math.round(asNumber(status.percent));
    const active = status.active === true;
    for (const node of this.body.querySelectorAll<HTMLElement>("[data-reencrypt-percent]")) {
      node.textContent = `${percent}%`;
    }
    for (const node of this.body.querySelectorAll<HTMLElement>("[data-reencrypt-phase]")) {
      node.textContent = asText(status.phase) || (active ? this.l("перешифрование", "re-encrypting") : "");
    }
    for (const node of this.body.querySelectorAll<HTMLElement>("[data-reencrypt-bar]")) {
      node.style.width = `${Math.max(3, Math.min(100, percent))}%`;
    }
    for (const node of this.body.querySelectorAll<HTMLElement>("[data-reencrypt-output]")) {
      node.textContent = asText(status.output) || asText(status.error);
    }
    if (!active && this.reencryptTimer !== undefined) {
      this.stopReencryptPolling();
      await this.refresh();
      if (this.cryptoDetailsPath !== "") {
        const details = await this.client.cryptoInventory(this.cryptoDetailsPath);
        if (details.ok) {
          const value = asRecord(details.value);
          if (value.ok !== false) this.cryptoDetails = value;
        }
      }
      this.render();
    }
  }

  private renderCrypto(): void {
    const crypto = this.crypto;
    const devices = asArray(crypto.devices).map(asRecord);
    const containers = asArray(crypto.containers).map(asRecord);
    const path = h("input", { class: "security-input", attrs: { type: "text", value: "~/Vaults/infinity-vault.img" } }) as HTMLInputElement;
    const size = h("input", { class: "security-input security-time", attrs: { type: "number", min: "1", value: "10" } }) as HTMLInputElement;
    const password = h("input", { class: "security-input", attrs: { type: "password", placeholder: this.l("пароль контейнера", "container password") } }) as HTMLInputElement;
    const fs = h("select", { class: "security-select" }) as HTMLSelectElement;
    for (const value of ["ext4", "btrfs", "xfs"]) fs.append(h("option", { text: value, attrs: { value } }));
    const ask = (title: string): string | null => window.prompt(title);
    const openVolume = async (device: Record<string, unknown>): Promise<void> => {
      const secret = ask(this.l("Пароль LUKS", "LUKS password"));
      if (!secret) return;
      const result = await this.client.cryptoOpen(asText(device.path), secret);
      if (!result.ok) { this.options.notify?.(result.error); return; }
      this.options.notify?.(this.l("Том открыт", "Volume opened"));
      await this.refresh();
    };
    const deviceRows = devices.filter((item) => asText(item.role) === "luks").map((device) =>
      h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: `${asText(device.path)} · ${asText(device.size)}` }),
          h("span", { text: `${asText(device.fstype)}${asText(device.label) ? ` · ${asText(device.label)}` : ""}` })),
        this.action(this.l("Открыть", "Open"), () => void openVolume(device)),
      ));
    const mapperRows = devices.filter((item) => asText(item.role) === "mapper").map((mapper) =>
      h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: `/dev/mapper/${asText(mapper.name)}` }),
          h("span", { text: asText(mapper.mount) || this.l("не смонтирован", "not mounted") })),
        h("div", { class: "security-row-actions" },
          this.action(this.l("Смонтировать", "Mount"), () => {
            void this.client.cryptoMount(asText(mapper.name)).then((result) => {
              if (!result.ok) this.options.notify?.(result.error);
              else void this.refresh();
            });
          }),
          this.action(this.l("Закрыть", "Close"), () => {
            void this.client.cryptoClose(asText(mapper.name)).then((result) => {
              if (!result.ok) this.options.notify?.(result.error);
              else void this.refresh();
            });
          }))));
    const containerRows = containers.map((container) => {
      const id = asText(container.id);
      const mapper = asText(container.mapper);
      return h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: `${asText(container.path)} · ${asText(container.size_gb)} GB` }),
          h("span", { text: asText(container.mount) || (container.open === true ? this.l("открыт", "open") : this.l("закрыт", "closed")) })),
        h("div", { class: "security-row-actions" },
          container.open === true
            ? this.action(this.l("Закрыть", "Close"), () => {
                void this.client.cryptoClose(mapper).then((result) => {
                  if (!result.ok) this.options.notify?.(result.error);
                  else void this.refresh();
                });
              })
            : this.action(this.l("Открыть", "Open"), () => {
                const secret = ask(this.l("Пароль контейнера", "Container password"));
                if (!secret) return;
                void this.client.cryptoOpen(asText(container.path), secret, mapper).then((result) => {
                  if (!result.ok) this.options.notify?.(result.error);
                  else void this.refresh();
                });
              }),
          container.open === true && asText(container.mount) === ""
            ? this.action(this.l("Смонтировать", "Mount"), () => {
                void this.client.cryptoMount(mapper).then((result) => {
                  if (!result.ok) this.options.notify?.(result.error);
                  else void this.refresh();
                });
              })
            : null,
          this.action(this.l("Удалить", "Delete"), () => {
            void this.confirm(this.l("Удалить контейнер?", "Delete the container?"), asText(container.path))
              .then((confirmed) => {
                if (!confirmed) return;
                void this.client.cryptoDelete(id).then((result) => {
                  if (!result.ok) this.options.notify?.(result.error);
                  else void this.refresh();
                });
              });
          })),
      );
    });
    const luksDevices = devices.filter((item) => asText(item.role) === "luks");
    const keySelect = h("select", { class: "security-input" },
      ...luksDevices.map((item) => h("option", {
        attrs: { value: asText(item.path) },
        text: `${asText(item.path)} · ${asText(item.model) || asText(item.name)}`,
      }))) as HTMLSelectElement;
    const keyPassword = this.textInput(this.l("Текущий пароль", "Current password"), "", () => {});
    keyPassword.type = "password";
    const keyNew = this.textInput(this.l("Новый пароль", "New password"), "", () => {});
    keyNew.type = "password";
    const keyPath = (): string => keySelect.value || luksDevices[0]?.path as string || "";
    const keyCard = this.card(
      this.l("Ключи и заголовок LUKS", "LUKS keys and header"),
      this.l("Резервная копия заголовка, смена пароля и привязка к TPM", "Header backup, passphrase change and TPM sealing"),
      [
        h("div", { class: "security-form-row" }, keySelect),
        h("div", { class: "security-form-row" }, keyPassword, keyNew),
        h("div", { class: "security-actions" },
          this.action(this.l("Копия заголовка", "Backup header"), () => {
            void this.client.cryptoHeader(keyPath()).then((result) => {
              if (!result.ok) { this.options.notify?.(result.error); return; }
              const payload = asRecord(result.value);
              this.options.notify?.(payload.ok === false ? asText(payload.error) : `${this.l("Заголовок сохранён", "Header saved")}: ${asText(payload.path)}`);
            });
          }, true, luksDevices.length === 0),
          this.action(this.l("Сменить пароль", "Change passphrase"), () => {
            if (keyPassword.value === "" || keyNew.value === "") { this.options.notify?.(this.l("Введите пароли", "Enter both passwords")); return; }
            void this.client.cryptoKey(keyPath(), keyPassword.value, keyNew.value, "change").then((result) => {
              if (!result.ok) { this.options.notify?.(result.error); return; }
              this.options.notify?.(this.l("Пароль изменён", "Passphrase changed"));
              keyPassword.value = ""; keyNew.value = "";
            });
          }, true, luksDevices.length === 0),
          this.action(this.l("Добавить ключ", "Add key"), () => {
            if (keyPassword.value === "" || keyNew.value === "") { this.options.notify?.(this.l("Введите пароли", "Enter both passwords")); return; }
            void this.client.cryptoKey(keyPath(), keyPassword.value, keyNew.value, "add").then((result) => {
              if (!result.ok) { this.options.notify?.(result.error); return; }
              this.options.notify?.(this.l("Ключ добавлен", "Key added"));
              keyPassword.value = ""; keyNew.value = "";
            });
          }, true, luksDevices.length === 0),
          this.action(this.l("Привязать TPM", "Enroll TPM"), () => {
            if (keyPassword.value === "") { this.options.notify?.(this.l("Введите текущий пароль", "Enter the current password")); return; }
            void this.client.cryptoTpm(keyPath(), keyPassword.value, "enroll").then((result) => {
              if (!result.ok) { this.options.notify?.(result.error); return; }
              this.options.notify?.(this.l("TPM привязан", "TPM enrolled"));
            });
          }, true, luksDevices.length === 0 || crypto.tpm !== true),
          this.action(this.l("Удалить TPM", "Remove TPM"), () => {
            if (keyPassword.value === "") { this.options.notify?.(this.l("Введите текущий пароль", "Enter the current password")); return; }
            void this.client.cryptoTpm(keyPath(), keyPassword.value, "wipe").then((result) => {
              if (!result.ok) { this.options.notify?.(result.error); return; }
              this.options.notify?.(this.l("TPM-ключ удалён", "TPM key removed"));
            });
          }, true, luksDevices.length === 0 || crypto.tpm !== true)),
        h("p", { class: "security-muted", text: this.l(
          "Заголовок LUKS хранится отдельно от данных: потеря заголовка делает том нечитаемым. Копия сохраняется в ~/Documents с правами 600.",
          "The LUKS header is separate from the data: losing it makes the volume unreadable. The backup is saved in ~/Documents with mode 600.",
        ) }),
      ],
    );
    const fidoSlotSelect = h("select", { class: "security-input" },
      ...luksDevices.map((item) => h("option", {
        attrs: { value: asText(item.path) },
        text: `${asText(item.path)} · ${asText(item.model) || asText(item.name)}`,
      }))) as HTMLSelectElement;
    const fidoPath = (): string => fidoSlotSelect.value
      || (luksDevices[0]?.path as string | undefined) || "";
    const details = this.cryptoDetailsPath !== "" && this.cryptoDetailsPath === fidoPath()
      ? this.cryptoDetails
      : {};
    const detailsVersion = asNumber(details.version);
    const inspected = this.cryptoDetailsPath !== "" && this.cryptoDetailsPath === fidoPath();
    const keyslots = asArray(details.keyslots).map(asRecord);
    const tokens = asArray(details.tokens).map(asRecord);
    const reenc = this.reencryptStatus;
    const reencActive = reenc.active === true;
    const slotRows = [
      ...keyslots.map((slot) => {
        const id = asNumber(slot.id);
        return h("div", { class: "security-row" },
          h("div", { class: "security-row-main" },
            h("b", { text: `keyslot ${id}` }),
            h("span", { text: [asText(slot.type), asText(slot.pbkdf),
              slot.key_size ? `${asNumber(slot.key_size)} bit` : ""]
              .filter((part) => part !== "").join(" · ") })),
          keyslots.length > 1
            ? this.action(this.l("Удалить", "Remove"), () => void this.removeCryptoSlot(id))
            : null);
      }),
      ...tokens.map((token) => h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: `token ${asText(token.id)}` }),
          h("span", { text: [asText(token.type),
            asArray(token.keyslots).map(asText).filter((part) => part !== "").length > 0
              ? `keyslots ${asArray(token.keyslots).map(asText).join(", ")}`
              : ""].filter((part) => part !== "").join(" · ") })),
        h("span", { class: `security-chip ${asText(token.type).startsWith("systemd-fido2") ? "good" : ""}`.trim(),
          text: asText(token.type).startsWith("systemd-fido2") ? "FIDO2" : asText(token.type) }))),
    ];
    const fidoCard = this.card(
      this.l("FIDO2 и слоты LUKS2", "FIDO2 and LUKS2 slots"),
      this.l(
        "Аппаратный ключ, инвентаризация слотов, конвертация и перешифрование",
        "Hardware key, slot inventory, conversion and re-encryption",
      ),
      [
        h("div", { class: "security-form-row" }, fidoSlotSelect,
          this.action(this.l("Проверить слоты", "Inspect slots"), () => void this.inspectCrypto(fidoPath()), true)),
        h("div", { class: "security-chips" },
          h("span", { class: `security-chip ${detailsVersion === 2 ? "good" : "warn"}`.trim(),
            text: inspected ? `LUKS${detailsVersion}` : this.l("не проверено", "not inspected") }),
          h("span", { class: "security-chip", text: `keyslots: ${keyslots.length}` }),
          h("span", { class: `security-chip ${details.fido2 === true ? "good" : ""}`.trim(),
            text: details.fido2 === true ? "FIDO2" : this.l("без FIDO2", "no FIDO2") }),
          h("span", { class: `security-chip ${details.tpm2 === true ? "good" : ""}`.trim(),
            text: details.tpm2 === true ? "TPM2" : this.l("без TPM2", "no TPM2") })),
        inspected
          ? (slotRows.length === 0
              ? h("div", { class: "security-empty", text: this.l("Слоты не найдены", "No slots found") })
              : h("div", { class: "security-list" }, ...slotRows))
          : h("p", { class: "security-muted", text: this.l(
              "Нажмите «Проверить слоты», чтобы увидеть ключи и токены.",
              "Select “Inspect slots” to list keys and tokens.",
            ) }),
        h("div", { class: "security-actions" },
          this.action(this.l("Записать FIDO2", "Enroll FIDO2"), () => void this.cryptoFido("enroll"),
            true, detailsVersion !== 2 || crypto.fido2 !== true),
          this.action(this.l("Удалить FIDO2", "Remove FIDO2"), () => void this.cryptoFido("wipe"),
            false, details.fido2 !== true),
          this.action(this.l("В LUKS2", "Convert to LUKS2"), () => void this.cryptoConvert(),
            false, detailsVersion !== 1),
          this.action(this.l("Перешифровать", "Re-encrypt"), () => void this.cryptoReencryptStart(),
            false, detailsVersion !== 2 || reencActive),
          reencActive
            ? this.action(this.l("Остановить", "Stop"), () => void this.cryptoReencryptCancel())
            : null),
        h("div", { class: `security-storage-progress ${reencActive ? "active" : ""}`.trim() },
          h("div", { class: "security-form-row" },
            h("b", { attrs: { "data-reencrypt-phase": "true" },
              text: asText(reenc.phase) || this.l("Перешифрование", "Re-encryption") }),
            h("span", { attrs: { "data-reencrypt-percent": "true" },
              text: `${Math.round(asNumber(reenc.percent))}%` })),
          h("div", { class: "security-progress" },
            h("span", { attrs: { "data-reencrypt-bar": "true",
              style: `width:${Math.max(3, Math.min(100, asNumber(reenc.percent)))}%` } }))),
        h("pre", { class: "security-output", attrs: { "data-reencrypt-output": "true" },
          text: asText(reenc.output) || asText(reenc.error) }),
        h("p", { class: "security-muted", text: this.l(
          "FIDO2 и перешифрование работают только с LUKS2 и требуют отмонтированного устройства. Системный диск конвертируется из live-среды; для загрузки с FIDO2 нужен initramfs с sd-encrypt.",
          "FIDO2 and re-encryption require LUKS2 and an unmounted device. Convert the system disk from a live environment; booting with FIDO2 requires an sd-encrypt initramfs.",
        ) }),
      ],
    );
    replace(this.body,
      h("div", { class: "security-grid three" },
        this.stat(this.l("Системный диск", "System disk"), crypto.root_encrypted === true ? this.l("Зашифрован", "Encrypted") : this.l("Без LUKS", "No LUKS"), asText(crypto.root_source) || "—", crypto.root_encrypted === true ? "good" : "warn"),
        this.stat(this.l("LUKS-тома", "LUKS volumes"), String(devices.filter((item) => asText(item.role) === "luks").length), this.l("найдено", "found")),
        this.stat(this.l("TPM", "TPM"), crypto.tpm === true ? this.l("Есть", "Present") : this.l("Нет", "Missing"), this.l("для привязки ключа", "for key sealing"), crypto.tpm === true ? "good" : "warn"),
      ),
      h("div", { class: "security-grid two", style: { marginTop: "14px" } },
        this.card(this.l("Зашифрованные тома", "Encrypted volumes"), this.l("LUKS и mapper-устройства", "LUKS and mapper devices"), [
          deviceRows.length === 0 ? h("div", { class: "security-empty", text: this.l("LUKS-томов нет", "No LUKS volumes") }) : h("div", { class: "security-list" }, ...deviceRows),
          mapperRows.length === 0
            ? h("div", { class: "security-empty", text: this.l("Нет открытых mapper-устройств", "No open mapper devices") })
            : h("div", { class: "security-list" }, ...mapperRows),
        ]),
        this.card(this.l("Контейнеры", "Containers"), this.l("файловые LUKS-хранилища", "file-backed LUKS vaults"), [
          containerRows.length === 0 ? h("div", { class: "security-empty", text: this.l("Контейнеров нет", "No containers") }) : h("div", { class: "security-list" }, ...containerRows),
          h("div", { class: "security-form-row" }, path),
          h("div", { class: "security-form-row" }, size, fs),
          h("div", { class: "security-form-row" }, password,
            this.action(this.l("Создать контейнер", "Create container"), () => {
              if (password.value.length < 8) {
                this.options.notify?.(this.l("Пароль должен быть не короче 8 символов", "The password must be at least 8 characters"));
                return;
              }
              void this.client.cryptoCreate(path.value, Number(size.value), password.value, fs.value).then((result) => {
                if (!result.ok) { this.options.notify?.(result.error); return; }
                this.options.notify?.(this.l("Контейнер создан", "Container created"));
                password.value = "";
                void this.refresh();
              });
            }, true)),
        ]),
      ),
      h("div", { style: { marginTop: "14px" } }, keyCard),
      h("div", { style: { marginTop: "14px" } }, fidoCard),
      h("div", { style: { marginTop: "14px" } }, this.card(this.l("Системный диск", "System disk"), this.l("шифрование корня", "root encryption"), [
        h("p", { class: "security-muted", text: this.l(
          "Шифрование системного диска задаётся при установке. Здесь можно открыть, закрыть и смонтировать существующие LUKS-тома, а также создать отдельный зашифрованный контейнер.",
          "System-disk encryption is chosen in the installer. This page opens, closes and mounts existing LUKS volumes and creates a separate encrypted container.",
        ) }),
        h("p", { class: "security-muted", text: `${this.l("Инструменты", "Tools")}: cryptsetup ${crypto.tools ? (asRecord(crypto.tools).cryptsetup ? "✓" : "—") : "—"} · systemd-cryptenroll ${crypto.tools ? (asRecord(crypto.tools).systemd_cryptenroll ? "✓" : "—") : "—"}` }),
      ])),
    );
    if (this.reencryptStatus.active === true) this.startReencryptPolling();
  }

  private scheduleList(type: string): HTMLElement {
    const items = this.schedules.filter((item) => asText(item.type) === type);
    const time = h("input", { class: "security-input security-time", attrs: { type: "time", value: "03:00" } }) as HTMLInputElement;
    const rows = items.map((item) => {
      const id = asText(item.id);
      const enabled = item.enabled !== false;
      return h("div", { class: "security-row" },
        h("div", { class: "security-row-main" },
          h("b", { text: `${asText(item.type)} · ${asText(item.time)}` }),
          h("span", { text: enabled ? this.l("включено", "enabled") : this.l("выключено", "disabled") })),
        h("div", { class: "security-row-actions" },
          this.action(enabled ? this.l("Выключить", "Disable") : this.l("Включить", "Enable"), () => void this.toggleSchedule(item)),
          this.action(this.l("Удалить", "Delete"), () => void this.deleteSchedule(id))),
      );
    });
    return h("div", { class: "security-list" },
      ...rows,
      h("div", { class: "security-form-row" }, time,
        this.action(this.l("Добавить", "Add"), () => void this.addSchedule(type, time.value))),
    );
  }

  private jobCard(): HTMLElement {
    const job = asRecord(this.status.job);
    return this.card(this.l("Задача", "Job"), this.l("сканирование, аудит или целостность", "scan, audit or integrity"), [
      h("div", { class: "security-job-inline" },
        h("b", { text: asText(job.phase) || this.l("Нет активной задачи", "No active job") }),
        h("span", { text: job.active === true ? `${asNumber(job.percent)}%` : "" })),
      h("div", { class: "security-progress" }, h("span", { style: { width: `${Math.max(0, Math.min(100, asNumber(job.percent)))}%` } })),
    ], job.active === true ? [this.action(this.l("Стоп", "Stop"), () => void this.stopJob())] : []);
  }

  private logCard(): HTMLElement {
    return this.card(this.l("Журнал", "Log"), this.l("последние события", "recent events"), [
      h("div", {
        class: "security-log",
        attrs: { id: "security-log" },
        text: this.logLines.length === 0
          ? this.l("Журнал пуст", "The log is empty")
          : this.logLines.join("\n"),
      }),
      h("div", { class: "security-actions" }, this.action(this.l("Очистить", "Clear"), () => void this.clearLog())),
    ]);
  }

  private async scan(targets: string[]): Promise<void> {
    const result = await this.client.scan(targets, {
      quarantine: this.avOptions.quarantine,
      archives: this.avOptions.archives,
      pua: this.avOptions.pua,
      follow_symlinks: this.avOptions.symlinks,
      max_size: this.avOptions.maxSize.trim(),
      exclude: this.splitPaths(this.avOptions.excludes),
    });
    await this.report(result, this.l("Проверка", "Scan"));
  }

  private async updateSignatures(): Promise<void> {
    await this.report(await this.client.update(), this.l("Обновление баз", "Updating signatures"));
  }

  private async runAudit(): Promise<void> {
    await this.report(await this.client.audit(), this.l("Аудит", "Audit"));
  }

  private async integrityScan(roots?: string, excludes?: string): Promise<void> {
    await this.report(await this.client.integrityScan(this.splitPaths(roots), this.splitPaths(excludes)), this.l("Целостность", "Integrity"));
  }

  private async createBaseline(roots?: string, excludes?: string, algorithm = "sha256"): Promise<void> {
    await this.report(await this.client.integrityBaseline(this.splitPaths(roots), this.splitPaths(excludes), algorithm), this.l("Эталон", "Baseline"));
  }

  private async scanRules(target: string): Promise<void> {
    await this.report(await this.client.rulesScan(target || "~"), this.l("Правила", "Rules"));
  }

  private async launchApp(app: string, profile: string): Promise<void> {
    const result = await this.client.launch(app, profile);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Приложение запущено в песочнице", "Application launched in sandbox"));
    await this.refresh();
  }

  private async stopSession(pid: number): Promise<void> {
    const result = await this.client.stopSession(pid);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async loadProfile(name: string): Promise<void> {
    if (name === "") return;
    const result = await this.client.profileGet(name);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    const payload = asRecord(result.value);
    this.selectedProfile = name;
    this.profileContent = asText(payload.content);
    this.render();
  }

  private async saveProfile(name: string, content: string): Promise<void> {
    if (name === "") { this.options.notify?.(this.l("Выберите профиль", "Select a profile")); return; }
    const result = await this.client.profileSave(name, content);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.profileContent = content;
    this.options.notify?.(this.l("Профиль сохранён", "Profile saved"));
    await this.refresh();
  }

  private async createProfile(name: string): Promise<void> {
    const clean = name.trim();
    if (clean === "") return;
    const result = await this.client.profileSave(clean, "# InfinityOS sandbox profile\nprivate-home\nseccomp\n");
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Профиль создан", "Profile created"));
    await this.refresh();
  }

  private async deleteProfile(name: string): Promise<void> {
    if (name === "") return;
    const confirmed = await this.confirm(this.l("Удалить профиль?", "Delete profile?"), name);
    if (!confirmed) return;
    const result = await this.client.profileDelete(name);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.selectedProfile = "";
    this.profileContent = "";
    await this.refresh();
  }

  private async setDefaultProfile(name: string): Promise<void> {
    const result = await this.client.setDefaultProfile(name);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(`${this.l("Профиль по умолчанию", "Default profile")}: ${name || this.l("не задан", "not set")}`);
    await this.refresh();
  }

  private async testProfile(name: string): Promise<void> {
    if (name === "") return;
    const result = await this.client.profileTest(name);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Профиль прошёл проверку", "Profile test passed"));
  }

  private async saveRule(name: string, content: string): Promise<void> {
    const clean = name.trim() || "custom.yar";
    const result = await this.client.rulesSave(clean, content);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.ruleContent = content;
    this.options.notify?.(this.l("Правило сохранено", "Rule saved"));
    await this.refresh();
  }

  private async deleteRule(name: string): Promise<void> {
    const confirmed = await this.confirm(this.l("Удалить правило?", "Delete rule?"), name);
    if (!confirmed) return;
    const result = await this.client.rulesDelete(name);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async setAccessMode(profile: string, mode: string): Promise<void> {
    const result = await this.client.accessMode(profile, mode);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(`${profile}: ${mode}`);
    await this.refresh();
  }

  private async reloadAccess(): Promise<void> {
    const result = await this.client.accessReload();
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Профили перезагружены", "Profiles reloaded"));
  }

  private async restoreQuarantine(id: string): Promise<void> {
    const result = await this.client.restoreQuarantine(id);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async deleteQuarantine(id: string): Promise<void> {
    const result = await this.client.deleteQuarantine(id);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async clearQuarantine(): Promise<void> {
    const confirmed = await this.confirm(this.l("Очистить карантин?", "Clear quarantine?"), this.l("Файлы будут удалены безвозвратно.", "Files will be permanently deleted."));
    if (!confirmed) return;
    const result = await this.client.clearQuarantine();
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async addSchedule(type: string, time: string): Promise<void> {
    const result = await this.client.scheduleSave({ type, time: time || "03:00", days: [0, 1, 2, 3, 4, 5, 6], enabled: true });
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async toggleSchedule(item: Record<string, unknown>): Promise<void> {
    const result = await this.client.scheduleSave({ ...item, enabled: item.enabled === false });
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async deleteSchedule(id: string): Promise<void> {
    const result = await this.client.scheduleDelete(id);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    await this.refresh();
  }

  private async pauseJob(paused: boolean): Promise<void> {
    const result = await this.client.pause(paused);
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.status = { ...this.status, job: result.value };
    this.renderJob();
  }

  private async stopJob(): Promise<void> {
    const result = await this.client.stop();
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.options.notify?.(this.l("Операция остановлена", "Operation stopped"));
  }

  private async report(result: { ok: boolean; value?: unknown; error?: string }, label: string): Promise<void> {
    if (this.closed) return;
    if (!result.ok) { this.statusLine.textContent = result.error ?? label; return; }
    const payload = asRecord(result.value);
    const job = asRecord(payload.job);
    this.jobActive = true;
    this.statusLine.textContent = label;
    this.jobPanel.classList.add("active");
    this.jobPhase.textContent = asText(job.phase) || label;
    this.jobBar.style.width = `${Math.max(2, asNumber(job.percent))}%`;
    if (this.jobKickTimer !== undefined) window.clearTimeout(this.jobKickTimer);
    this.jobKickTimer = window.setTimeout(() => {
      this.jobKickTimer = undefined;
      void this.pollJob();
    }, 350);
  }

  private async pollJob(): Promise<void> {
    if (this.closed) return;
    if (!this.root.isConnected) { this.close(); return; }
    if (this.jobPolling || !this.pollingAllowed(this.jobActive)) return;
    this.jobPolling = true;
    const result = await this.client.job();
    this.jobPolling = false;
    if (this.closed) return;
    if (!this.root.isConnected) { this.close(); return; }
    if (!result.ok) return;
    const job = asRecord(result.value);
    const active = job.active === true;
    const percent = Math.max(0, Math.min(100, asNumber(job.percent)));
    this.jobPhase.textContent = asText(job.phase) || (active ? this.l("Выполняется…", "Running…") : "");
    this.jobBar.style.width = `${percent}%`;
    this.jobPanel.classList.toggle("active", active || this.jobActive);
    if (active) { this.jobActive = true; return; }
    if (this.jobActive) {
      this.jobActive = false;
      const result = asRecord(job.result);
      if (Object.keys(result).length > 0) {
        this.lastScanResult = result;
        this.lastScanLabel = asText(job.action) || this.l("Проверка", "Scan");
      }
      const error = asText(job.error);
      if (error !== "") {
        this.statusLine.textContent = error;
        this.options.notify?.(error);
      } else {
        this.options.notify?.(this.l("Операция завершена", "Operation finished"));
      }
      await this.refresh();
    }
  }

  private renderJob(): void {
    const job = asRecord(this.status.job);
    if (job.active === true || this.jobActive) {
      this.jobPanel.classList.add("active");
      this.jobPhase.textContent = asText(job.phase) || this.l("Выполняется…", "Running…");
      this.jobBar.style.width = `${Math.max(0, Math.min(100, asNumber(job.percent)))}%`;
    } else {
      this.jobPanel.classList.remove("active");
    }
  }

  private async clearLog(): Promise<void> {
    const result = await this.client.logClear();
    if (!result.ok) { this.options.notify?.(result.error); return; }
    this.logLines = [];
    this.options.notify?.(this.l("Журнал очищен", "Log cleared"));
    this.render();
  }

  private splitPaths(value?: string): string[] {
    return String(value ?? "").split(";").map((item) => item.trim()).filter((item) => item !== "");
  }

  private async confirm(title: string, message: string): Promise<boolean> {
    if (this.options.confirm === undefined) return window.confirm(`${title}\n\n${message}`);
    return this.options.confirm({ title, message, confirmText: this.l("Продолжить", "Continue"), cancelText: this.l("Отмена", "Cancel"), danger: true });
  }
}
