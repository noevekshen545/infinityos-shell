import { h, icon, replace } from "./dom";
import type { ModalOptions } from "./modal";
import { ShellApi } from "./shell-api";
import "./service-app.css";
import "./tools-app.css";

export type ToolsTab = "system" | "network" | "security" | "storage" | "files" | "vault";

type Lang = "ru" | "en";

type Options = {
  api: ShellApi;
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify?: (message: string) => void;
  confirm?: (options: ModalOptions) => Promise<boolean>;
  openTranslator?: () => void;
  initialTab?: ToolsTab;
};

type Tone = "info" | "good" | "bad" | "warn";

const rec = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const txt = (value: unknown): string => (typeof value === "string" ? value : "");

const num = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

const bytes = (value: number): string => {
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
};

const seconds = (value: number): string =>
  value >= 1 ? `${value.toFixed(1)} с` : `${Math.round(value * 1000)} мс`;

export class ToolsApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private tab: ToolsTab;
  private status = "";
  private statusTone: Tone = "info";
  private readonly busy = new Set<string>();

  private boot: Record<string, unknown> = {};
  private health: Record<string, unknown> = {};
  private doctor: Record<string, unknown> = {};
  private dns: Record<string, unknown> = {};
  private ports: Record<string, unknown> = {};
  private logins: Record<string, unknown> = {};
  private permissions: Record<string, unknown> = {};
  private startup: Record<string, unknown> = {};
  private cleanup: Record<string, unknown> = {};
  private docker: Record<string, unknown> = {};
  private wifi: Record<string, unknown> | null = null;

  private reportPath = "";
  private smartDevice = "";
  private smartOutput = "";
  private checksumPath = "";
  private checksumAlgo = "sha256";
  private checksumOutput = "";
  private ocrPath = "";
  private ocrLang = "rus+eng";
  private ocrOutput = "";
  private wolMac = "";
  private passwordLength = 20;
  private passwordLower = true;
  private passwordUpper = true;
  private passwordDigits = true;
  private passwordSymbols = true;
  private passwordOutput = "";
  private totpSecret = "";
  private totpOutput = "";
  private totpRemaining = 0;
  private totpFor = "";
  private totpBoundary = 0;
  private totpSeq = 0;
  private totpTimer: number | undefined;
  private visibilityBound = false;
  private readonly onVisibility = (): void => {
    if (document.hidden) {
      this.stopTotpTimer();
      return;
    }
    if (!this.root.isConnected) {
      this.destroy();
      return;
    }
    if (this.tab !== "vault" || this.totpOutput === "") return;
    if (this.totpBoundary > Date.now()) this.startTotpTimer();
    else void this.generateTotp();
  };

  constructor(options: Options) {
    this.options = options;
    this.tab = options.initialTab ?? "system";
    this.root = h("div", { class: "tools-app" });
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    this.render();
    if (this.tab === "vault" && this.totpOutput !== "" && this.totpBoundary > Date.now()) {
      this.startTotpTimer();
    }
    void this.loadTab(this.tab);
  }

  setTab(tab: ToolsTab): void {
    if (tab !== "vault") {
      this.stopTotpTimer();
      this.unbindVisibility();
    }
    this.tab = tab;
    this.status = "";
    this.render();
    if (tab === "vault") {
      if (
        this.totpOutput !== "" &&
        this.totpFor === this.totpSecret.trim() &&
        this.totpBoundary > Date.now()
      ) {
        this.startTotpTimer();
      } else if (this.totpOutput !== "") {
        this.clearTotp();
      }
    }
    void this.loadTab(tab);
  }

  /** Stop timers and listeners; safe to call when the window is closed. */
  destroy(): void {
    this.stopTotpTimer();
    this.unbindVisibility();
  }

  private unbindVisibility(): void {
    if (!this.visibilityBound) return;
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.visibilityBound = false;
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private setStatus(text: string, tone: Tone = "info"): void {
    this.status = text;
    this.statusTone = tone;
    this.render();
  }

  private async request(
    key: string,
    method: "GET" | "POST",
    path: string,
    body?: Record<string, unknown>,
    timeoutSeconds = 30,
  ): Promise<Record<string, unknown> | null> {
    if (this.busy.has(key)) return null;
    this.busy.add(key);
    this.render();
    try {
      const result = method === "POST"
        ? await this.options.api.post<Record<string, unknown>>(path, body ?? {}, { timeoutSeconds })
        : await this.options.api.get<Record<string, unknown>>(path, { timeoutSeconds });
      if (result.ok && result.value !== null) {
        return result.value;
      }
      this.status = result.error || this.l("Ошибка запроса", "Request failed");
      this.statusTone = "bad";
      return null;
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
      this.statusTone = "bad";
      return null;
    } finally {
      this.busy.delete(key);
      this.render();
    }
  }

  private async loadTab(tab: ToolsTab): Promise<void> {
    if (tab === "system") {
      await Promise.all([this.loadBoot(), this.loadHealth(), this.loadStartup()]);
    } else if (tab === "network") {
      await Promise.all([this.loadDoctor(), this.loadDns()]);
    } else if (tab === "security") {
      await Promise.all([this.loadPorts(), this.loadLogins(), this.loadPermissions()]);
    } else if (tab === "storage") {
      await Promise.all([this.loadCleanup(), this.loadDocker()]);
    }
  }

  private async loadBoot(): Promise<void> {
    const data = await this.request("boot", "GET", "/api/tools/boot");
    if (data !== null) this.boot = data;
  }

  private async loadHealth(): Promise<void> {
    const data = await this.request("health", "GET", "/api/tools/health");
    if (data !== null) this.health = data;
  }

  private async loadStartup(): Promise<void> {
    const data = await this.request("startup", "GET", "/api/tools/startup");
    if (data !== null) this.startup = data;
  }

  private async loadDoctor(): Promise<void> {
    const data = await this.request("doctor", "GET", "/api/tools/network-doctor");
    if (data !== null) this.doctor = data;
  }

  private async loadDns(): Promise<void> {
    const data = await this.request("dns", "GET", "/api/tools/dns");
    if (data !== null) this.dns = data;
  }

  private async loadPorts(): Promise<void> {
    const data = await this.request("ports", "GET", "/api/tools/ports");
    if (data !== null) this.ports = data;
  }

  private async loadLogins(): Promise<void> {
    const data = await this.request("logins", "GET", "/api/tools/logins");
    if (data !== null) this.logins = data;
  }

  private async loadPermissions(): Promise<void> {
    const data = await this.request("permissions", "GET", "/api/tools/permissions");
    if (data !== null) this.permissions = data;
  }

  private async loadCleanup(): Promise<void> {
    const data = await this.request("cleanup-scan", "GET", "/api/tools/cleanup-scan", undefined, 60);
    if (data !== null) this.cleanup = data;
  }

  private async loadDocker(): Promise<void> {
    const data = await this.request("docker", "GET", "/api/tools/docker", undefined, 45);
    if (data !== null) this.docker = data;
  }

  private render(): void {
    const tabs: { id: ToolsTab; ru: string; en: string; icon: string }[] = [
      { id: "system", ru: "Система", en: "System", icon: "monitor" },
      { id: "network", ru: "Сеть", en: "Network", icon: "wifi" },
      { id: "security", ru: "Безопасность", en: "Security", icon: "shield" },
      { id: "storage", ru: "Обслуживание", en: "Maintenance", icon: "layers" },
      { id: "files", ru: "Файлы", en: "Files", icon: "file" },
      { id: "vault", ru: "Секреты", en: "Secrets", icon: "lock" },
    ];
    const titles: Record<ToolsTab, [string, string]> = {
      system: ["Система и загрузка", "System and boot"],
      network: ["Сеть и DNS", "Network and DNS"],
      security: ["Порты и доступ", "Ports and access"],
      storage: ["Очистка и диски", "Cleanup and disks"],
      files: ["Контрольные суммы и OCR", "Checksums and OCR"],
      vault: ["Пароли и TOTP", "Passwords and TOTP"],
    };
    const subtitles: Record<ToolsTab, [string, string]> = {
      system: ["Время загрузки, отчёт о системе, батарея и температуры.", "Boot time, a system report, battery and temperatures."],
      network: ["Проверка шлюза, DNS и HTTPS, бенчмарк резолверов, QR Wi-Fi.", "Gateway, DNS and HTTPS checks, resolver benchmark, Wi-Fi QR."],
      security: ["Слушающие порты, история входов и аудит прав.", "Listening ports, login history and permission audit."],
      storage: ["Кэши, журнал, пакеты, Flatpak и контейнеры.", "Caches, journal, packages, Flatpak and containers."],
      files: ["SHA-256/MD5 и распознавание текста через Tesseract.", "SHA-256/MD5 and text recognition through Tesseract."],
      vault: ["Генератор паролей и TOTP. Ничего не сохраняется.", "Password generator and TOTP. Nothing is stored."],
    };

    const nav = h("nav", { class: "svc-nav" });
    for (const item of tabs) {
      nav.append(h("button", {
        class: `svc-nav-item ${this.tab === item.id ? "active" : ""}`,
        attrs: { type: "button" },
        on: { click: () => this.setTab(item.id) },
      }, icon(item.icon, 16), h("span", { class: "svc-nav-label", text: this.l(item.ru, item.en) })));
    }
    const rail = h("aside", { class: "svc-rail" },
      h("div", { class: "svc-brand" },
        h("span", { class: "svc-brand-mark", text: "∞" }),
        h("div", {}, h("b", { text: "InfinityOS" }), h("span", { text: "tools" }))),
      nav,
      h("div", { class: "svc-rail-foot" },
        h("span", { class: "svc-rail-label", text: this.l("Утилиты", "Utilities") }),
        h("div", { class: "svc-mini-device" },
          h("span", { class: "svc-dot on" }),
          h("div", {}, h("b", { text: this.l("без root", "no root") }),
            h("span", { text: this.l("чтение и безопасные действия", "read-only and safe actions") })))),
      h("span", { class: "svc-rail-backend", text: "InfinityOS tools" }));

    const topbar = h("header", { class: "svc-topbar" },
      h("div", { class: "svc-breadcrumb" },
        h("span", { text: "InfinityOS" }), icon("chevronRight", 12),
        h("b", { text: this.l("Инструменты", "Tools") })),
      h("div", { class: "svc-topbar-actions" },
        h("span", { class: `svc-status-pill ${this.statusTone === "good" ? "good" : this.statusTone === "bad" ? "warn" : "info"}` },
          h("span", { class: `svc-dot ${this.busy.size > 0 ? "on" : ""}`.trim() }),
          h("span", { text: this.busy.size > 0 ? this.l("Работаю", "Working") : this.l("Готово", "Ready") }))));

    const head = h("header", { class: "svc-view-head" },
      h("div", {}, h("h1", { text: this.l(...titles[this.tab]) }),
        h("p", { text: this.l(...subtitles[this.tab]) })),
      h("div", { class: "svc-view-actions" }, this.refreshButton()));

    const notice = h("p", { class: `svc-notice ${this.statusTone === "info" ? "" : this.statusTone}`.trim() },
      this.status);
    const content = h("div", { class: "svc-content" });
    replace(this.root, h("div", { class: "svc-dashboard tools-dashboard" },
      rail, h("main", { class: "svc-main" }, topbar, head, notice, content)));

    switch (this.tab) {
      case "system": this.renderSystem(content); break;
      case "network": this.renderNetwork(content); break;
      case "security": this.renderSecurity(content); break;
      case "storage": this.renderStorage(content); break;
      case "files": this.renderFiles(content); break;
      case "vault": this.renderVault(content); break;
    }
  }

  private refreshButton(): HTMLElement {
    return this.button(this.l("Обновить", "Refresh"), () => void this.loadTab(this.tab), "ghost", "refresh");
  }

  private button(
    label: string,
    run: () => void,
    kind: "primary" | "ghost" | "danger" = "ghost",
    iconName = "spark",
    disabled = false,
  ): HTMLButtonElement {
    const button = h("button", {
      class: `svc-${kind}`,
      attrs: { type: "button" },
      on: { click: run },
    }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
    button.disabled = disabled;
    return button;
  }

  private card(title: string, subtitle: string, children: (Node | null)[], actions: Node[] = []): HTMLElement {
    return h("section", { class: "svc-card" },
      h("div", { class: "svc-card-head" },
        h("div", {}, h("h3", { text: title }), h("p", { text: subtitle })),
        actions.length === 0 ? null : h("div", { class: "svc-card-actions" }, ...actions)),
      ...children.filter((child): child is Node => child !== null));
  }

  private row(label: string, value: string | Node): HTMLElement {
    return h("div", { class: "tools-row" },
      h("span", { text: label }),
      typeof value === "string" ? h("b", { text: value }) : value);
  }

  private pre(text: string): HTMLElement {
    return h("pre", { class: "tools-pre", text: text.trim() === "" ? "—" : text.trim() });
  }

  private empty(text: string): HTMLElement {
    return h("div", { class: "svc-empty small", text });
  }

  private badge(text: string, tone: Tone): HTMLElement {
    return h("span", { class: `svc-badge ${tone}`.trim(), text });
  }

  private renderSystem(content: HTMLElement): void {
    const boot = this.boot;
    const blame = arr(boot.blame).map(rec);
    const failed = arr(boot.failed).map(txt).filter(Boolean);
    content.append(
      this.card(
        this.l("Загрузка системы", "Boot"),
        this.l("systemd-analyze, медленные юниты и ошибки", "systemd-analyze, slow units and failures"),
        [
          boot.ok === false ? h("p", { class: "svc-error", text: txt(boot.error) || this.l("systemd-analyze недоступен", "systemd-analyze is unavailable") }) : null,
          this.row(this.l("Общее время", "Total"), txt(boot.total) || "—"),
          this.row(this.l("Failed units", "Failed units"), failed.length === 0 ? this.l("нет", "none") : failed.join(", ")),
          blame.length === 0 ? this.empty(this.l("Нет данных о юнитах", "No unit data")) :
            h("div", { class: "tools-list" }, ...blame.map((item) =>
              this.row(txt(item.unit), seconds(num(item.seconds))))),
        ],
        [this.button(this.l("Пересчитать", "Recalculate"), () => void this.loadBoot(), "ghost", "refresh")],
      ),
      this.card(
        this.l("Отчёт о системе", "System report"),
        this.l("ZIP с железом, журналом и пакетами; секреты вырезаны", "ZIP with hardware, journal and packages; secrets removed"),
        [
          this.reportPath === "" ? h("p", { class: "svc-note", text: this.l("Отчёт ещё не создавался.", "No report has been created yet.") }) :
            h("div", { class: "svc-result success" }, icon("check", 16),
              h("div", {}, h("b", { text: this.l("Отчёт создан", "Report created") }), h("span", { text: this.reportPath }))),
        ],
        [this.button(this.l("Создать отчёт", "Create report"), () => void this.createReport(), "primary", "doc", this.busy.has("report"))],
      ),
      this.card(
        this.l("Батарея и температуры", "Battery and temperatures"),
        this.l("Ёмкость, износ, циклы, датчики и вентиляторы", "Capacity, wear, cycles, sensors and fans"),
        [
          ...arr(this.health.batteries).map(rec).map((battery) => h("div", { class: "tools-health" },
            h("b", { text: txt(battery.name) }),
            this.row(this.l("Заряд", "Charge"), `${num(battery.capacity)}% ${txt(battery.status)}`),
            this.row(this.l("Здоровье", "Health"), battery.health === null ? "—" : `${num(battery.health)}%`),
            this.row(this.l("Циклы", "Cycles"), battery.cycles === null ? "—" : String(num(battery.cycles))),
            this.row(this.l("Температура", "Temperature"), battery.temp_c === null ? "—" : `${num(battery.temp_c)} °C`),
          )),
          arr(this.health.batteries).length === 0 ? this.empty(this.l("Батарея не найдена", "No battery found")) : null,
          h("div", { class: "tools-chips" },
            ...arr(this.health.temperatures).map(rec).map((item) =>
              h("span", { class: "svc-badge", text: `${txt(item.name)} ${num(item.c)} °C` }))),
          arr(this.health.fans).length === 0 ? null :
            this.pre(arr(this.health.fans).map(rec).map((fan) => `${txt(fan.chip)} ${txt(fan.name)}: ${num(fan.rpm)} RPM`).join("\n")),
          this.row(this.l("CPU", "CPU"), this.health.cpu_mhz ? `${num(this.health.cpu_mhz)} MHz ${txt(this.health.governor)}` : "—"),
        ],
        [this.button(this.l("Обновить", "Refresh"), () => void this.loadHealth(), "ghost", "refresh")],
      ),
      this.card(
        this.l("Автозапуск", "Startup"),
        this.l("Включённые юниты и пользовательские autostart-записи", "Enabled units and user autostart entries"),
        [
          this.row(this.l("Включено юнитов", "Enabled units"), String(arr(this.startup.enabled).length)),
          this.row(this.l("Autostart", "Autostart"), String(arr(this.startup.autostart).length)),
          ...arr(this.startup.autostart).slice(0, 12).map(rec).map((item) =>
            h("div", { class: "tools-row" }, h("span", { text: txt(item.name) }), h("b", { text: txt(item.exec) }))),
        ],
        [this.button(this.l("Обновить", "Refresh"), () => void this.loadStartup(), "ghost", "refresh")],
      ),
    );
  }

  private async createReport(): Promise<void> {
    const data = await this.request("report", "POST", "/api/tools/report", {}, 300);
    if (data === null) return;
    if (data.ok === true) {
      this.reportPath = txt(data.path);
      this.setStatus(this.l("Отчёт сохранён", "Report saved"), "good");
    } else {
      this.setStatus(txt(data.error) || this.l("Не удалось создать отчёт", "Could not create the report"), "bad");
    }
  }

  private renderNetwork(content: HTMLElement): void {
    const checks = arr(this.doctor.checks).map(rec);
    const servers = arr(this.dns.servers).map(rec);
    const wifi = this.wifi;
    content.append(
      this.card(
        this.l("Сетевой доктор", "Network doctor"),
        this.l("Шлюз, ICMP, DNS и HTTPS по отдельности", "Gateway, ICMP, DNS and HTTPS separately"),
        [
          this.row(this.l("Шлюз", "Gateway"), txt(this.doctor.gateway) || "—"),
          this.row(this.l("DNS", "DNS"), arr(this.doctor.dns).map(txt).join(", ") || "—"),
          ...checks.map((check) => h("div", { class: "tools-check" },
            icon(check.ok === true ? "check" : "close", 14),
            h("div", {}, h("b", { text: txt(check.label) }), h("span", { text: txt(check.detail) })),
            this.badge(check.ok === true ? this.l("ок", "ok") : this.l("нет", "fail"),
              check.ok === true ? "good" : "bad"))),
          h("details", { class: "tools-details" },
            h("summary", { text: this.l("Интерфейсы", "Interfaces") }),
            this.pre(arr(this.doctor.interfaces).map(txt).join("\n"))),
        ],
        [this.button(this.l("Проверить", "Check"), () => void this.loadDoctor(), "primary", "wifi")],
      ),
      this.card(
        this.l("DNS-бенчмарк", "DNS benchmark"),
        this.l("Два UDP-запроса к каждому резолверу", "Two UDP queries per resolver"),
        [
          servers.length === 0 ? this.empty(this.l("Запустите проверку", "Run the benchmark")) :
            h("div", { class: "tools-list" }, ...servers.map((server) =>
              this.row(txt(server.server), server.ok === true
                ? `${num(server.ms).toFixed(1)} мс`
                : (txt(server.error) || this.l("нет ответа", "no reply"))))),
        ],
        [this.button(this.l("Запустить", "Run"), () => void this.runDns(), "ghost", "refresh", this.busy.has("dns"))],
      ),
      this.card(
        this.l("Wi-Fi QR", "Wi-Fi QR"),
        this.l("QR содержит пароль сети. Показывайте только рядом.", "The QR contains the network password. Show it only nearby."),
        [
          wifi === null ? this.empty(this.l("QR ещё не создан", "No QR yet")) :
            wifi.ok === true
              ? h("div", { class: "tools-qr-box" },
                  h("img", { class: "tools-qr", attrs: { src: txt(wifi.data_url), alt: "Wi-Fi QR" } }),
                  h("div", {}, h("b", { text: txt(wifi.ssid) }),
                    h("span", { text: `${txt(wifi.security)} · ${wifi.has_password ? this.l("с паролем", "with password") : this.l("без пароля", "open")}` })))
              : h("p", { class: "svc-error", text: txt(wifi.error) }),
        ],
        [this.button(this.l("Показать QR", "Show QR"), () => void this.showWifi(), "ghost", "wifi", this.busy.has("wifi"))],
      ),
      this.card(
        this.l("Wake-on-LAN", "Wake-on-LAN"),
        this.l("Magic packet по MAC-адресу", "Magic packet by MAC address"),
        [
          (() => {
            const input = h("input", {
              class: "svc-input",
              attrs: { type: "text", placeholder: "AA:BB:CC:DD:EE:FF", value: this.wolMac, spellcheck: "false" },
            }) as HTMLInputElement;
            input.addEventListener("input", () => { this.wolMac = input.value; });
            return input;
          })(),
        ],
        [this.button(this.l("Разбудить", "Wake"), () => void this.sendWol(), "primary", "power", this.busy.has("wol"))],
      ),
    );
  }

  private async runDns(): Promise<void> {
    const data = await this.request("dns", "GET", "/api/tools/dns");
    if (data !== null) {
      this.dns = data;
      this.setStatus(this.l("DNS-бенчмарк готов", "DNS benchmark is ready"), "good");
    }
  }

  private async showWifi(): Promise<void> {
    const data = await this.request("wifi", "GET", "/api/tools/wifi-qr");
    if (data !== null) {
      this.wifi = data;
      this.render();
    }
  }

  private async sendWol(): Promise<void> {
    const data = await this.request("wol", "POST", "/api/tools/wol", { mac: this.wolMac });
    if (data === null) return;
    this.setStatus(data.ok === true
      ? this.l("Magic packet отправлен", "Magic packet sent")
      : (txt(data.error) || this.l("Не удалось отправить", "Could not send")),
      data.ok === true ? "good" : "bad");
  }

  private renderSecurity(content: HTMLElement): void {
    const ports = arr(this.ports.ports).map(rec);
    const logins = this.logins;
    const permission = this.permissions;
    content.append(
      this.card(
        this.l("Слушающие порты", "Listening ports"),
        this.l("ss -tuln; без root видны только порты", "ss -tuln; without root only ports are visible"),
        [
          ports.length === 0 ? this.empty(this.l("Портов не найдено", "No ports found")) :
            h("div", { class: "tools-table" },
              ...ports.slice(0, 60).map((port) => h("div", { class: "tools-table-row" },
                h("b", { text: `${txt(port.proto)} ${num(port.port)}` }),
                h("span", { text: txt(port.address) }),
                h("span", { text: txt(port.service) || "—" }),
                this.badge(txt(port.scope) === "all" ? this.l("все", "all") : txt(port.scope), txt(port.scope) === "all" ? "warn" : "good")))),
        ],
        [this.button(this.l("Обновить", "Refresh"), () => void this.loadPorts(), "ghost", "refresh")],
      ),
      this.card(
        this.l("История входов", "Login history"),
        this.l("last, lastb, loginctl; lastb может требовать root", "last, lastb, loginctl; lastb may need root"),
        [
          h("div", { class: "tools-subhead", text: this.l("Успешные", "Successful") }),
          this.pre(arr(logins.last).map(txt).join("\n")),
          h("div", { class: "tools-subhead", text: this.l("Неудачные", "Failed") }),
          this.pre(arr(logins.failed).map(txt).join("\n") || txt(logins.failed_error)),
          h("div", { class: "tools-subhead", text: this.l("Сессии", "Sessions") }),
          this.pre(arr(logins.sessions).map(txt).join("\n")),
        ],
        [this.button(this.l("Обновить", "Refresh"), () => void this.loadLogins(), "ghost", "refresh")],
      ),
      this.card(
        this.l("Аудит прав", "Permission audit"),
        this.l("World-writable в $HOME, SUID/SGID, cron и timers", "World-writable in $HOME, SUID/SGID, cron and timers"),
        [
          this.row(this.l("World-writable", "World-writable"), String(num(permission.world_writable_total))),
          this.row("SUID/SGID", String(num(permission.suid_total))),
          arr(permission.world_writable).length === 0 ? null :
            this.pre(arr(permission.world_writable).map(txt).slice(0, 40).join("\n")),
          arr(permission.suid).length === 0 ? null :
            this.pre(arr(permission.suid).map(txt).slice(0, 40).join("\n")),
          arr(permission.crontab).length === 0 ? null :
            this.pre(arr(permission.crontab).map(txt).join("\n")),
        ],
        [this.button(this.l("Проверить", "Audit"), () => void this.loadPermissions(), "ghost", "shield")],
      ),
    );
  }

  private renderStorage(content: HTMLElement): void {
    const items = arr(this.cleanup.items).map(rec);
    content.append(
      this.card(
        this.l("Быстрая очистка", "Quick cleanup"),
        this.l("Сначала показываем размер, удаление — только по кнопке", "Size first; removal only by button"),
        [
          ...items.map((item) => h("div", { class: "tools-row tools-row-action" },
            h("span", {}, h("b", { text: txt(item.label) }), h("small", { text: txt(item.note) || txt(item.path) })),
            h("span", { class: "tools-row-end" },
              h("b", { text: num(item.bytes) > 0 ? bytes(num(item.bytes)) : "—" }),
              ["thumbnails", "trash", "flatpak", "journal", "pacman"].includes(txt(item.id))
                ? this.button(this.l("Очистить", "Clean"), () => void this.cleanItem(txt(item.id), txt(item.label)), "ghost", "trash", this.busy.has("cleanup-" + txt(item.id)))
                : null))),
        ],
        [this.button(this.l("Пересчитать", "Rescan"), () => void this.loadCleanup(), "primary", "refresh", this.busy.has("cleanup-scan"))],
      ),
      this.card(
        this.l("Контейнеры", "Containers"),
        this.l("Docker и Podman: место и очистка", "Docker and Podman: space and cleanup"),
        [
          h("div", { class: "tools-subhead", text: "Docker" }),
          this.pre(txt(this.docker.docker) || this.l("Docker недоступен", "Docker is unavailable")),
          h("div", { class: "tools-subhead", text: "Podman" }),
          this.pre(txt(this.docker.podman) || this.l("Podman недоступен", "Podman is unavailable")),
        ],
        [
          this.button(this.l("Docker prune", "Docker prune"), () => void this.prune("docker"), "danger", "trash", this.busy.has("prune-docker")),
          this.button(this.l("Podman prune", "Podman prune"), () => void this.prune("podman"), "danger", "trash", this.busy.has("prune-podman")),
        ],
      ),
      this.card(
        this.l("SMART короткий тест", "SMART short test"),
        this.l("Запускает smartctl -t short через helper", "Starts smartctl -t short through the helper"),
        [
          (() => {
            const input = h("input", {
              class: "svc-input",
              attrs: { type: "text", placeholder: "/dev/nvme0n1 или /dev/sda", value: this.smartDevice, spellcheck: "false" },
            }) as HTMLInputElement;
            input.addEventListener("input", () => { this.smartDevice = input.value; });
            return input;
          })(),
          this.smartOutput === "" ? null : this.pre(this.smartOutput),
        ],
        [this.button(this.l("Запустить тест", "Start test"), () => void this.startSmart(), "ghost", "monitor", this.busy.has("smart"))],
      ),
    );
  }

  private async cleanItem(id: string, label: string): Promise<void> {
    const confirmed = await this.options.confirm?.({
      title: this.l("Очистить?", "Clean up?"),
      message: this.l(`Удалить: ${label}?`, `Remove: ${label}?`),
      detail: this.l("Действие нельзя отменить.", "This action cannot be undone."),
      confirmText: this.l("Очистить", "Clean"),
      cancelText: this.l("Отмена", "Cancel"),
      danger: true,
    });
    if (confirmed !== true) return;
    const data = await this.request("cleanup-" + id, "POST", "/api/tools/cleanup", { action: id, confirm: true }, 300);
    if (data === null) return;
    this.setStatus(data.ok === true ? this.l("Очищено", "Cleaned") : (txt(data.error) || txt(data.output)), data.ok === true ? "good" : "bad");
    void this.loadCleanup();
  }

  private async prune(kind: "docker" | "podman"): Promise<void> {
    const confirmed = await this.options.confirm?.({
      title: this.l("Удалить неиспользуемое?", "Remove unused data?"),
      message: this.l(`${kind} system prune удалит остановленные контейнеры и неиспользуемые образы.`, `${kind} system prune removes stopped containers and unused images.`),
      confirmText: this.l("Продолжить", "Continue"),
      cancelText: this.l("Отмена", "Cancel"),
      danger: true,
    });
    if (confirmed !== true) return;
    const data = await this.request("prune-" + kind, "POST", "/api/tools/cleanup", { action: kind, confirm: true }, 300);
    if (data === null) return;
    this.setStatus(data.ok === true ? this.l("Очищено", "Cleaned") : (txt(data.error) || txt(data.output)), data.ok === true ? "good" : "bad");
    void this.loadDocker();
  }

  private async startSmart(): Promise<void> {
    const data = await this.request("smart", "POST", "/api/tools/smart-test", { device: this.smartDevice }, 60);
    if (data === null) return;
    this.smartOutput = txt(data.output) || txt(data.error);
    this.setStatus(data.ok === true ? this.l("SMART-тест запущен", "SMART test started") : (txt(data.error) || this.l("Ошибка", "Error")), data.ok === true ? "good" : "bad");
  }

  private renderFiles(content: HTMLElement): void {
    content.append(
      this.card(
        this.l("Переводчик", "Translator"),
        this.l("Tesseract OCR + шаблонный перевод и замена текста на картинке", "Tesseract OCR + template translation and text replacement"),
        [
          h("p", { class: "svc-note", text: this.l(
            "Отдельное приложение: выберите картинку, язык и получите перевод с перерисованным текстом.",
            "A separate app: choose an image and language, then get a translation with repainted text.",
          ) }),
        ],
        [this.button(this.l("Открыть переводчик", "Open translator"),
          () => this.options.openTranslator?.(), "primary", "globe")],
      ),
      this.card(
        this.l("Контрольная сумма", "Checksum"),
        this.l("SHA-256, SHA-512, SHA-1 или MD5; файл читается потоком", "SHA-256, SHA-512, SHA-1 or MD5; the file is streamed"),
        [
          (() => {
            const input = h("input", {
              class: "svc-input",
              attrs: { type: "text", placeholder: "/home/infinity/Downloads/file.iso", value: this.checksumPath, spellcheck: "false" },
            }) as HTMLInputElement;
            input.addEventListener("input", () => { this.checksumPath = input.value; });
            return h("div", { class: "svc-form-row" }, input,
              this.button(this.l("Файл", "File"), () => void this.pickFile("ISO | *.iso *.img|All | *").then((path) => {
                if (path !== "") { this.checksumPath = path; this.render(); }
              }), "ghost", "folder"));
          })(),
          (() => {
            const select = h("select", { class: "svc-input" }) as HTMLSelectElement;
            for (const value of ["sha256", "sha512", "sha1", "md5"]) {
              select.append(h("option", { attrs: { value, ...(value === this.checksumAlgo ? { selected: "selected" } : {}) }, text: value.toUpperCase() }));
            }
            select.addEventListener("change", () => { this.checksumAlgo = select.value; });
            return select;
          })(),
          this.checksumOutput === "" ? null : this.pre(this.checksumOutput),
        ],
        [this.button(this.l("Вычислить", "Compute"), () => void this.computeChecksum(), "primary", "lock", this.busy.has("checksum"))],
      ),
      this.card(
        this.l("OCR изображения", "Image OCR"),
        this.l("Tesseract, русский + английский, офлайн", "Tesseract, Russian + English, offline"),
        [
          (() => {
            const input = h("input", {
              class: "svc-input",
              attrs: { type: "text", placeholder: "/home/infinity/Pictures/screenshot.png", value: this.ocrPath, spellcheck: "false" },
            }) as HTMLInputElement;
            input.addEventListener("input", () => { this.ocrPath = input.value; });
            return h("div", { class: "svc-form-row" }, input,
              this.button(this.l("Файл", "File"), () => void this.pickFile("Images | *.png *.jpg *.jpeg *.webp *.bmp|All | *").then((path) => {
                if (path !== "") { this.ocrPath = path; this.render(); }
              }), "ghost", "folder"));
          })(),
          (() => {
            const select = h("select", { class: "svc-input" }) as HTMLSelectElement;
            for (const [value, label] of [["rus+eng", "Русский + English"], ["rus", "Русский"], ["eng", "English"]] as const) {
              select.append(h("option", { attrs: { value, ...(value === this.ocrLang ? { selected: "selected" } : {}) }, text: label }));
            }
            select.addEventListener("change", () => { this.ocrLang = select.value; });
            return select;
          })(),
          this.ocrOutput === "" ? null : this.pre(this.ocrOutput),
        ],
        [this.button(this.l("Распознать", "Recognize"), () => void this.runOcr(), "primary", "file", this.busy.has("ocr"))],
      ),
    );
  }

  private async pickFile(filter: string): Promise<string> {
    try {
      const output = await this.options.run([
        "zenity", "--file-selection", `--file-filter=${filter}`,
        "--title=InfinityOS: " + this.l("выберите файл", "choose a file"),
      ]);
      return output.trim().split("\n").pop() ?? "";
    } catch {
      return "";
    }
  }

  private async computeChecksum(): Promise<void> {
    const data = await this.request("checksum", "POST", "/api/tools/checksum", {
      path: this.checksumPath, algorithm: this.checksumAlgo,
    }, 900);
    if (data === null) return;
    if (data.ok === true) {
      this.checksumOutput = `${txt(data.algorithm).toUpperCase()}\n${txt(data.hash)}\n${bytes(num(data.bytes))} · ${num(data.seconds)} с`;
      this.setStatus(this.l("Сумма готова", "Checksum ready"), "good");
    } else {
      this.checksumOutput = txt(data.error);
      this.setStatus(this.checksumOutput, "bad");
    }
  }

  private async runOcr(): Promise<void> {
    const data = await this.request("ocr", "POST", "/api/tools/ocr", {
      path: this.ocrPath, lang: this.ocrLang,
    }, 180);
    if (data === null) return;
    if (data.ok === true) {
      this.ocrOutput = txt(data.text) || this.l("Текст не найден", "No text found");
      this.setStatus(this.l("Распознавание готово", "Recognition complete"), "good");
    } else {
      this.ocrOutput = txt(data.error);
      this.setStatus(this.ocrOutput, "bad");
    }
  }

  private renderVault(content: HTMLElement): void {
    content.append(
      this.card(
        this.l("Генератор паролей", "Password generator"),
        this.l("secrets из stdlib; результат не сохраняется", "stdlib secrets; the result is not stored"),
        [
          (() => {
            const input = h("input", { class: "svc-input", attrs: { type: "number", min: "8", max: "128", value: String(this.passwordLength) } }) as HTMLInputElement;
            input.addEventListener("input", () => { this.passwordLength = Number(input.value) || 20; });
            return h("div", { class: "svc-form-row" }, h("span", { text: this.l("Длина", "Length") }), input);
          })(),
          h("div", { class: "tools-checks" },
            this.checkbox("a-z", this.passwordLower, (value) => { this.passwordLower = value; }),
            this.checkbox("A-Z", this.passwordUpper, (value) => { this.passwordUpper = value; }),
            this.checkbox("0-9", this.passwordDigits, (value) => { this.passwordDigits = value; }),
            this.checkbox("!@#", this.passwordSymbols, (value) => { this.passwordSymbols = value; })),
          this.passwordOutput === "" ? null : h("div", { class: "tools-secret" },
            h("code", { text: this.passwordOutput }),
            this.button(this.l("Копировать", "Copy"), () => void this.copy(this.passwordOutput), "ghost", "clipboard")),
        ],
        [this.button(this.l("Сгенерировать", "Generate"), () => void this.generatePassword(), "primary", "lock", this.busy.has("password"))],
      ),
      this.card(
        "TOTP",
        this.l("Base32-секрет, 30 секунд, 6 цифр; ничего не сохраняется", "Base32 secret, 30 seconds, 6 digits; nothing is stored"),
        [
          (() => {
            const input = h("input", {
              class: "svc-input",
              attrs: { type: "text", placeholder: "JBSWY3DPEHPK3PXP", value: this.totpSecret, spellcheck: "false" },
            }) as HTMLInputElement;
            input.addEventListener("input", () => {
              if (this.totpSecret === input.value) return;
              this.totpSecret = input.value;
              this.totpSeq += 1;
              this.clearTotp();
            });
            return input;
          })(),
          this.totpOutput === "" ? null : h("div", { class: "tools-secret", dataset: { toolsTotpSecret: "true" } },
            h("code", { text: this.totpOutput, dataset: { toolsTotpCode: "true" } }),
            h("span", { text: `${this.totpRemaining} с`, dataset: { toolsTotpRemaining: "true" } }),
            this.button(this.l("Копировать", "Copy"), () => void this.copy(this.totpOutput), "ghost", "clipboard")),
        ],
        [this.button(this.l("Получить код", "Get code"), () => void this.generateTotp(), "primary", "lock", this.busy.has("totp"))],
      ),
      h("p", { class: "svc-note", text: this.l(
        "Секреты живут только в памяти окна. Для постоянного хранения используйте Vault.",
        "Secrets live only in this window's memory. Use Vault for permanent storage.",
      ) }),
    );
  }

  private checkbox(label: string, checked: boolean, onChange: (value: boolean) => void): HTMLElement {
    const input = h("input", { class: "checkbox", attrs: { type: "checkbox", ...(checked ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    input.addEventListener("change", () => onChange(input.checked));
    return h("label", { class: "tools-check-label" }, input, h("span", { text: label }));
  }

  private async generatePassword(): Promise<void> {
    const data = await this.request("password", "POST", "/api/tools/password", {
      length: this.passwordLength,
      lower: this.passwordLower,
      upper: this.passwordUpper,
      digits: this.passwordDigits,
      symbols: this.passwordSymbols,
    });
    if (data === null) return;
    if (data.ok === true) {
      this.passwordOutput = txt(data.password);
      this.setStatus(this.l(`Энтропия ~${num(data.entropy)} бит`, `Entropy ~${num(data.entropy)} bits`), "good");
    } else {
      this.setStatus(txt(data.error), "bad");
    }
  }

  private async generateTotp(): Promise<void> {
    const secret = this.totpSecret.trim();
    const seq = ++this.totpSeq;
    if (secret === "") {
      this.clearTotp();
      this.setStatus(this.l("Укажите Base32-секрет", "Enter a Base32 secret"), "bad");
      return;
    }
    this.stopTotpTimer();
    const data = await this.request("totp", "POST", "/api/tools/totp", { secret });
    if (seq !== this.totpSeq || secret !== this.totpSecret.trim()) return;
    if (data === null) {
      this.clearTotp();
      return;
    }
    if (data.ok !== true) {
      this.clearTotp();
      this.setStatus(txt(data.error), "bad");
      return;
    }
    const code = txt(data.code);
    if (code === "") {
      this.clearTotp();
      this.setStatus(this.l("Сервис не вернул код", "The service returned no code"), "bad");
      return;
    }
    // The service reports whole seconds left; snap the deadline to the real
    // period boundary so the countdown neither drifts nor expires early.
    const period = Math.max(1, Math.round(num(data.period)) || 30);
    const reported = Math.max(0, num(data.remaining));
    const now = Date.now();
    const boundary =
      Math.ceil((now + reported * 1000) / (period * 1000)) * period * 1000;
    this.totpOutput = code;
    this.totpBoundary = boundary;
    this.totpRemaining = Math.max(1, Math.ceil((boundary - now) / 1000));
    this.totpFor = secret;
    this.setStatus(this.l("Код готов", "Code ready"), "good");
    this.startTotpTimer();
  }

  private clearTotp(): void {
    this.stopTotpTimer();
    this.unbindVisibility();
    this.totpOutput = "";
    this.totpRemaining = 0;
    this.totpBoundary = 0;
    this.totpFor = "";
    this.paintTotp();
  }

  private startTotpTimer(): void {
    this.stopTotpTimer();
    if (this.totpOutput === "") return;
    if (!this.visibilityBound) {
      this.visibilityBound = true;
      document.addEventListener("visibilitychange", this.onVisibility);
    }
    this.totpTimer = window.setInterval(() => this.tickTotp(), 250);
    this.paintTotp();
  }

  private stopTotpTimer(): void {
    if (this.totpTimer !== undefined) {
      window.clearInterval(this.totpTimer);
      this.totpTimer = undefined;
    }
  }

  private tickTotp(): void {
    if (!this.root.isConnected || this.tab !== "vault" || document.hidden) {
      this.stopTotpTimer();
      if (!this.root.isConnected) this.destroy();
      return;
    }
    const remaining = Math.max(0, Math.ceil((this.totpBoundary - Date.now()) / 1000));
    if (remaining !== this.totpRemaining) {
      this.totpRemaining = remaining;
      this.paintTotp();
    }
    if (remaining <= 0) {
      this.stopTotpTimer();
      this.unbindVisibility();
      this.totpOutput = "";
      this.totpRemaining = 0;
      this.paintTotp();
      void this.generateTotp();
    }
  }

  private paintTotp(): void {
    const block = this.root.querySelector<HTMLElement>("[data-tools-totp-secret]");
    if (block !== null) block.hidden = this.totpOutput === "";
    const code = this.root.querySelector<HTMLElement>("[data-tools-totp-code]");
    if (code !== null) code.textContent = this.totpOutput;
    const remaining = this.root.querySelector<HTMLElement>("[data-tools-totp-remaining]");
    if (remaining !== null) {
      remaining.textContent = this.totpOutput === "" ? "" : `${this.totpRemaining} с`;
    }
  }

  private async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.setStatus(this.l("Скопировано", "Copied"), "good");
    } catch {
      this.setStatus(this.l("Не удалось скопировать", "Could not copy"), "bad");
    }
  }
}
